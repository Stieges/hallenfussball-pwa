/**
 * Schedule Generator - Generiert druckfertigen Spielplan aus Tournament-Daten
 *
 * Erstellt einen kompletten Zeitplan mit:
 * - Chronologische Spiel-Liste mit Uhrzeit
 * - Live-Tabelle mit Punkten/Toren
 * - Finalrunden-Spiele
 * - Druckfreundliches Format (A4)
 */

import { Team, Match, Tournament } from '../../types/tournament';
import { generateGroupPhaseScheduleWithReport } from './fairScheduler'
import { effectiveRoundCount, repeatRounds } from './repeatRounds'
import { effectiveHostTeamIds } from '../models/hostTeams'
import { generatePlayoffSchedule, type PlayoffMatchDefinition } from './playoffScheduler'
import { legacyFinalsPreset } from './playoffGenerator'
import { legacyFinalsConfig, legacyFinalsDefinitions } from './legacyPlayoffMatches'
import { assertValidFinalsPlan, buildFinalsTemplate, isFinalsPlanError } from './finalsTemplates'
import { getUniqueGroups } from '../../utils/groupHelpers'
import { refereeConfigForPlan, resolveHandReferees } from './handReferees'
import { assignRefereesWithChoices, type RefereeChoiceEntry } from './handOverlay'
import { transitionalTeamRef } from '../models/matchSlot'
import { slotLabel } from '../models/slotLabel'
import { ensureMatchNumbers } from '../models/matchNumbers'
import sportGlossary from '../../i18n/glossary.json'

// Re-export types for backwards compatibility
export type { ScheduledMatch, SchedulePhase, GeneratedSchedule } from './scheduleTypes'

// Import internal helpers
import { SchedulePhase, GeneratedSchedule, ScheduledMatch, ScheduleNotice } from './scheduleTypes'
import {
  parseStartTime,
  addMinutes,
  formatTime,
  scheduleMatches,
  createInitialStandings,
  calculateTotalMatchDuration,
} from './scheduleHelpers'
import { knockoutRestGaps, type RestPause } from './knockoutRestGaps'
import { derivePhasePause, phasePauseMs } from './finalsPhasePause'
import { withEffectiveFinals } from './finalsChoice'

// ============================================================================
// MAIN FUNCTION
// ============================================================================

export function generateFullSchedule(
  input: Tournament,
  locale: 'de' | 'en' = 'de'
): GeneratedSchedule {
  // @TM-229/@TM-004: wird neu geplant (keine gespeicherten Spiele), gilt die abgeleitete Finalrunde – auch auf den
  // Lesepfaden. Mit gespeicherten Spielen bleibt die Einstellung unberührt (eingefrorener Lesepfad, @TM-180/@TM-181).
  const tournament = input.matches.length > 0 ? input : withEffectiveFinals(input)

  // Validierung
  if (tournament.teams.length === 0) {
    throw new Error('Tournament must have at least one team')
  }

  // Parse Start-Zeit
  const startTime = parseStartTime(tournament.date, tournament.timeSlot)

  let allMatches: ScheduledMatch[]
  let groupStageMatches: Match[]
  let finalMatches: Match[]
  let scheduleNotices: ScheduleNotice[] = []
  let roundsPlan = false

  // Helper interfaces for imported data - separate from strict Match/Tournament interfaces
  // to avoid inheritance conflicts with different property types
  interface ExtendedMatchInput {
    id: string;
    phase?: string;
    isFinal?: boolean;
    scheduledTime?: Date | string;
  }

  // Check if tournament has custom matches that should be preserved
  const hasMatches = tournament.matches.length > 0


  if (hasMatches) {
    // USE ESTABLISHED MATCHES (Truth from Repository)
    // BUG-FIX: Calculate sequential times for imported matches that lack scheduledTime
    // Sort by slot (or round-1 as fallback) to determine time slots
    const sortedBySlot = [...tournament.matches].sort((a, b) => {
      const slotA = a.slot ?? (a.round - 1);
      const slotB = b.slot ?? (b.round - 1);
      if (slotA !== slotB) { return slotA - slotB; }
      return a.field - b.field;
    });

    const gameDuration = tournament.groupPhaseGameDuration;
    const breakDuration = tournament.groupPhaseBreakDuration ?? 0;

    // C-ENDE-GESPEICHERT-OHNE-HALBZEITEN (@W4-051): Dauer je Spiel wie beim Erzeugen (Halbzeitpause, in der
    // Finalrunde die eigene Spielzeit). Gespeicherte Anstöße bleiben.
    const playingMinutes = (m: Match): number => calculateTotalMatchDuration(
      storedPhase(m) === 'groupStage' ? gameDuration : tournament.finalRoundGameDuration ?? gameDuration,
      tournament.gamePeriods ?? 1,
      tournament.halftimeBreak ?? 0
    );

    // Anstöße ohne gespeicherte Zeit: ein Zeitfenster der Gruppenphase, länger nur, wenn ein Spiel darin samt Wechsel
    // nicht hineinpasst – damit sich aufeinanderfolgende Spiele nicht überschneiden.
    const slotOf = (m: Match): number => m.slot ?? (m.round - 1);
    const groupSlotMinutes = calculateTotalMatchDuration(gameDuration, tournament.gamePeriods ?? 1, tournament.halftimeBreak ?? 0) + breakDuration;
    const changeoverOf = (m: Match): number =>
      storedPhase(m) === 'groupStage' ? breakDuration : tournament.finalRoundBreakDuration ?? breakDuration;

    // Build a map from match ID to calculated time
    const matchTimeMap = new Map<string, { startTime: Date; endTime: Date }>();
    let nextSlot = 0;
    let nextStart = startTime;

    for (const slot of [...new Set(sortedBySlot.map(slotOf))]) {
      const inSlot = sortedBySlot.filter((m) => slotOf(m) === slot);
      const slotStart = addMinutes(nextStart, (slot - nextSlot) * groupSlotMinutes);
      for (const m of inSlot) {
        matchTimeMap.set(m.id, { startTime: slotStart, endTime: addMinutes(slotStart, playingMinutes(m)) });
      }
      nextSlot = slot + 1;
      nextStart = addMinutes(slotStart, Math.max(groupSlotMinutes, ...inSlot.map((m) => playingMinutes(m) + changeoverOf(m))));
    }

    // Anzeigetexte der Seiten: eine Funktion (slotLabel), Namen nur über die Team-ID
    const labelContext = { teams: tournament.teams, matches: tournament.matches, groups: tournament.groups, locale }

    // C-SPIELNUMMER-FEHLT (@SL-049, @ZM-007): gespeicherte Nummer, sonst die Rückfallregel (Spielplan-Reihenfolge),
    // nie der Platz in der Liste (die Cloud liefert Spiele ohne Nummer in beliebiger Reihenfolge).
    const numberById = new Map(ensureMatchNumbers(tournament.matches).map((m) => [m.id, m.matchNumber]))

    // First, map all existing matches to ScheduledMatch format
    const mappedMatches = tournament.matches.map((m, index) => {
      const extMatch = m as unknown as ExtendedMatchInput;

      // Use persisted scheduledTime if available, otherwise use calculated time from slot
      const calculatedTime = matchTimeMap.get(m.id);
      const matchStart = m.scheduledTime
        ? new Date(m.scheduledTime)
        : (calculatedTime?.startTime ?? startTime);
      const duration = playingMinutes(m);
      const matchEnd = m.scheduledTime
        ? new Date(new Date(m.scheduledTime).getTime() + duration * 60000)
        : (calculatedTime?.endTime ?? new Date(startTime.getTime() + duration * 60000));
      const phase = storedPhase(m);

      return {
        ...m,
        id: m.id,
        matchNumber: numberById.get(m.id) ?? index + 1,
        startTime: matchStart,
        endTime: matchEnd,
        // Properties required by ScheduledMatch interface
        time: formatTime(matchStart),
        originalTeamA: transitionalTeamRef(m.slotA),
        originalTeamB: transitionalTeamRef(m.slotB),
        duration,

        homeTeam: slotLabel(m.slotA, labelContext),
        awayTeam: slotLabel(m.slotB, labelContext),
        phase: phase as ScheduledMatch['phase'],
        isFinal: !!m.isFinal || !!extMatch.isFinal,
        // Ensure scores are preserved
        scoreA: m.scoreA,
        scoreB: m.scoreB
      };
    })

    // Categorize into group/final for stats
    groupStageMatches = mappedMatches.filter(m => !m.isFinal && m.phase === 'groupStage').map(m => m as unknown as Match)
     
    finalMatches = mappedMatches.filter(m => m.isFinal || m.phase !== 'groupStage').map(m => m as unknown as Match)

    // HYBRID MODE: If we have group matches but NO final matches (or they look incomplete), check if we SHOULD have finals
    // This happens if matches were persisted before finals were configured or generated
    const shouldGeneratePlayoffs =
      tournament.groupSystem === 'groupsAndFinals' &&
      // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing -- Boolean OR: true if either finalsConfig exists OR finals has any truthy values
      ((tournament.finalsConfig && tournament.finalsConfig.preset !== 'none') ||
        Object.values(tournament.finals).some(Boolean))

    // Check if we already have finals in the persisted data
    const hasExistingFinals = finalMatches.length > 0;



    // Also sanity check: If we have NO finals but we SHOULD, we must regenerate.
    // AND: Safety check - don't regenerate if we actually have finals but they are somehow miscategorized (unlikely with our robust filtering above)
    if (shouldGeneratePlayoffs && !hasExistingFinals && groupStageMatches.length > 0) {

      // Generate Finals dynamically even though we are in "Persisted Mode"
      // A-12a: Lesepfad (Public View, Export, Turnier-Manager) – eine nicht erzeugbare Vorlage (ab 3 Gruppen, fehlende
      // Gruppenzahl, fehlerhafte Herkunft) zeigt die gespeicherten Spiele statt abzustürzen. Sichtbar gemeldet wird der
      // Fehler beim Erzeugen bzw. Anlegen (Zweig „GENERATE MATCHES“).
      // @TM-180/@TM-181: die Vorlage ist hier eingefroren (`legacyPlayoffMatches`) – alte Turniere bekommen nie etwas anderes.
      const generatedFinals = finalMatchesOrNone(tournament, groupStageMatches, startTime)


      // Schedule the finals (time slots)
      // Note: We need to convert mappedMatches back to scheduledGroupStage format for timing calc
      // @TM-181: Bei gespeichertem Anstoß beginnt die nachgerechnete Finalrunde wie bisher (Anstoß + Spielzeit, ohne
      // Halbzeitpause); ohne Anstoß erst nach dem wirklichen Ende, sonst überschnitten sich die Spiele.
      const groupEndForFinals = mappedMatches
        .filter(m => !m.isFinal && m.phase === 'groupStage')
        .map(m => (m.scheduledTime ? { ...m, endTime: addMinutes(m.startTime, gameDuration) } : m))
      const scheduledFinalsByGen = scheduleFinalMatches(
        generatedFinals,
        groupEndForFinals,
        startTime,
        tournament,
        locale
      )

      // Merge: Existing Group Matches + Generated Final Matches
      allMatches = [...mappedMatches, ...scheduledFinalsByGen]
    } else {

      // Standard Case: Use what we loaded
      allMatches = mappedMatches
    }

  } else {
    // GENERATE MATCHES (Standard Behavior)
    const generated = generateMatches(tournament, startTime)
    groupStageMatches = generated.groupStageMatches
    finalMatches = generated.finalMatches
    scheduleNotices = generated.notices
    roundsPlan = generated.roundsPlan

    // Scheduliere Gruppenphase
    const scheduledGroupStage = scheduleMatches({
      matches: groupStageMatches,
      startTime,
      numberOfFields: tournament.numberOfFields,
      gameDuration: tournament.groupPhaseGameDuration,
      breakDuration: tournament.groupPhaseBreakDuration ?? 0,
      gamePeriods: tournament.gamePeriods ?? 1,
      halftimeBreak: tournament.halftimeBreak ?? 0,
      phase: 'groupStage',
      teams: tournament.teams,
      locale,
      startMatchNumber: 1,
      groups: tournament.groups,
      keepEmptySlots: true, // @W4-051: leere Zeitfenster der Gruppenphase sind eingeplante Pausen
    })

    // Scheduliere Finalrunde
    const scheduledFinals = scheduleFinalMatches(
      finalMatches,
      scheduledGroupStage,
      startTime,
      tournament,
      locale,
      true // @W4-026: nur beim Erzeugen verlängert die Mindestpause die Pause vor der Finalrunde
    )

    allMatches = [...scheduledGroupStage, ...scheduledFinals]

    const generatedConfig = refereeConfigForPlan(tournament, allMatches)
    if (generatedConfig && generatedConfig.mode !== 'none') {
      // @W3-048, @W3-050: Wahlen von Hand liegen über der automatischen Zuteilung, statt in sie einzugehen
      const hand = resolveHandReferees(tournament, allMatches).choices
      const handIds = new Set(hand.map(([id]) => id))
      const choices: RefereeChoiceEntry[] = [
        ...Object.entries(generatedConfig.manualAssignments ?? {}).filter(([id]) => !handIds.has(id)),
        ...hand,
      ]
      allMatches = assignRefereesWithChoices(allMatches, tournament.teams, generatedConfig, choices)
    }
  }

  // Erstelle Phasen
  const phases = createPhases(allMatches)

  // End-Zeit des Turniers
  const endTime = allMatches.length > 0 ? new Date(Math.max(...allMatches.map((m) => m.endTime.getTime()))) : startTime
  const totalDuration = Math.round((endTime.getTime() - startTime.getTime()) / 60000)

  return {
    tournament: {
      id: tournament.id,
      title: tournament.title,
      date: tournament.date,
      location: tournament.location,
      ageClass: tournament.ageClass,
      organizer: tournament.organizer,
      contactInfo: tournament.contactInfo,
      groups: tournament.groups,
      fields: tournament.fields,
    },
    allMatches,
    phases,
    startTime,
    endTime,
    totalDuration,
    numberOfFields: tournament.numberOfFields,
    teams: tournament.teams.map((t) => ({
      id: t.id,
      name: t.name,
      group: t.group,
    })),
    initialStandings: createInitialStandings(tournament.teams),
    gameDuration: tournament.groupPhaseGameDuration,
    // @W3-036: Hand-Zuteilungen nach Spiel-ID dieses Plans; überholte Wahlen nur zählen, nie woanders anwenden
    refereeConfig: refereeConfigForPlan(tournament, allMatches),
    ...handSummary(tournament, allMatches),
    scheduleNotices,
    roundsPlan,
    restPauses: finalsRestPauses(tournament, allMatches),
    phasePause: derivePhasePause(tournament, allMatches),
  }
}

/** Was die Ansichten über Wahlen von Hand sagen: überholte (Zahl, Spiele) und bewusst leere Spiele. */
function handSummary(tournament: Tournament, plan: ScheduledMatch[]) {
  const { stale, choices } = resolveHandReferees(tournament, plan)
  return {
    staleHandReferees: stale.length,
    staleHandGames: stale.map((hand) => hand.game),
    noRefereeByHand: choices.filter(([, referee]) => referee === null).map(([id]) => id),
  }
}

/** Phase eines gespeicherten Spiels; alte Daten ohne `phase` werden über `isFinal` eingeordnet. */
function storedPhase(m: Match): string {
  return m.phase ?? (m.isFinal ? 'final' : 'groupStage')
}

/** @W4-010: die Pausen der Finalrunde; das Zeitfenster ist die Gesamtdauer eines Finalspiels plus Wechsel. */
function finalsRestPauses(tournament: Tournament, allMatches: ScheduledMatch[]): RestPause[] {
  const playing = calculateTotalMatchDuration(
    tournament.finalRoundGameDuration ?? tournament.groupPhaseGameDuration,
    tournament.gamePeriods ?? 1,
    tournament.halftimeBreak ?? 0
  )
  const changeover = tournament.finalRoundBreakDuration ?? tournament.groupPhaseBreakDuration ?? 0
  const untimed = new Set(tournament.matches.filter((m) => !m.scheduledTime).map((m) => m.id))
  return knockoutRestGaps(allMatches.filter((m) => m.phase !== 'groupStage'), playing + changeover, tournament.minRestSlots ?? 1, untimed)
}

// ============================================================================
// MATCH GENERATION
// ============================================================================

function generateMatches(
  tournament: Tournament,
  startTime: Date
): { groupStageMatches: Match[]; finalMatches: Match[]; notices: ScheduleNotice[]; roundsPlan: boolean } {
  let groupStageMatches: Match[] = []
  let finalMatches: Match[] = []
  let notices: ScheduleNotice[] = []
  let roundsPlan = false

  // 1. Generiere Gruppenphase
  if (tournament.groupSystem === 'roundRobin' || tournament.groupSystem === 'groupsAndFinals') {
    const groupPhase = generateGroupStageMatches(tournament, startTime)
    groupStageMatches = groupPhase.matches
    notices = groupPhase.notices
    roundsPlan = groupPhase.roundsPlan
  }

  // 2. Generiere Playoffs
  const shouldGeneratePlayoffs =
    tournament.groupSystem === 'groupsAndFinals' &&
    // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing -- Boolean OR: generate if finalsConfig exists OR legacy finals are set
    ((tournament.finalsConfig && tournament.finalsConfig.preset !== 'none') ||
      Object.values(tournament.finals).some(Boolean))

  if (shouldGeneratePlayoffs) {
    finalMatches = generateFinalMatches(tournament, groupStageMatches, startTime, currentFinalsDefinitions, true)
  }

  return { groupStageMatches, finalMatches, notices, roundsPlan }
}

function generateGroupStageMatches(tournament: Tournament, startTime: Date): ReturnType<typeof generateGroupPhaseScheduleWithReport> {
  const groupsMap = new Map<string, Team[]>()

  if (tournament.groupSystem === 'roundRobin') {
    groupsMap.set('all', tournament.teams)
  } else {
    const groupLabels = getUniqueGroups(tournament.teams)
    for (const label of groupLabels) {
      const teamsInGroup = tournament.teams.filter((t) => t.group === label)
      if (teamsInGroup.length > 0) {
        groupsMap.set(label, teamsInGroup)
      }
    }
  }

  const firstRound = generateGroupPhaseScheduleWithReport({
    groups: groupsMap,
    numberOfFields: tournament.numberOfFields,
    slotDurationMinutes: tournament.groupPhaseGameDuration,
    breakBetweenSlotsMinutes: tournament.groupPhaseBreakDuration ?? 0,
    minRestSlotsPerTeam: tournament.minRestSlots ?? 1,
    startTime,
    // @W4-028: DFB-Schlüssel im MVP aus (Tabelle fehlerhaft, C-DFB-SCHLUESSEL-LUECKEN)
    dfbPatternCode: undefined,
    hostTeamIds: effectiveHostTeamIds(tournament.hostTeamIds, tournament.teams), // @W4-027, Reihenfolge = Teamliste
    openingMode: tournament.openingMode,
    roundCount: effectiveRoundCount(tournament),
  })
  // @TM-152: weitere Runden bei „Jeder gegen jeden“ (Heim/Gast getauscht, Mindestpause über die Rundengrenze)
  const matches = repeatRounds(firstRound.matches, effectiveRoundCount(tournament), {
    minRestSlots: tournament.minRestSlots ?? 1,
    slotDurationMinutes: tournament.groupPhaseGameDuration,
    breakBetweenSlotsMinutes: tournament.groupPhaseBreakDuration ?? 0,
    startTime,
  })
  return { ...firstRound, matches }
}

/** Herkunfts-Plan der Finalrunde: Erzeugen-Pfad oder die eingefrorene Fassung des Lesepfads. */
type FinalsDefinitions = (tournament: Tournament, teamsPerGroup: number[]) => PlayoffMatchDefinition[]

// Strenger Eingang beim Erzeugen: fehlende Gruppenzahl, ab 3 Gruppen, unbekannte Plätze → sichtbarer Fehler
const currentFinalsDefinitions: FinalsDefinitions = (tournament, teamsPerGroup) =>
  buildFinalsTemplate(
    tournament.numberOfGroups,
    teamsPerGroup,
    tournament.finalsConfig ?? { preset: legacyFinalsPreset(tournament.finals) }
  )

const storedFinalsDefinitions: FinalsDefinitions = (tournament, teamsPerGroup) =>
  legacyFinalsDefinitions(
    tournament.numberOfGroups,
    teamsPerGroup,
    tournament.finalsConfig ?? legacyFinalsConfig(tournament.finals)
  )

function generateFinalMatches(
  tournament: Tournament,
  groupStageMatches: Match[],
  startTime: Date,
  finalsDefinitions: FinalsDefinitions,
  // Neu erzeugte Pläne prüft `validateFinalsPlan` strenger; gespeicherte Turniere (Lesepfad) nie
  generated: boolean
): Match[] {
  // A-12a: echte Gruppen des Turniers (wie die Gruppenphase, `generateGroupStageMatches`) – die Vorlage nennt sie über
  // ihren Platz („erste Gruppe“), die Herkunft trägt die echte Gruppe (C-GENERATOR-HERKUNFT-GRUPPENNAMEN).
  const groupIds = getUniqueGroups(tournament.teams)
  const teamsPerGroup = groupIds.map((id) => tournament.teams.filter((t) => t.group === id).length)
  const playoffDefinitions = finalsDefinitions(tournament, teamsPerGroup)

  // Calculate start slot
  const lastGroupSlot =
    groupStageMatches.length > 0
      ? Math.max(...groupStageMatches.map((m) => m.slot ?? m.round - 1))
      : -1

  const slotDuration =
    tournament.groupPhaseGameDuration + (tournament.groupPhaseBreakDuration ?? 0)
  const configuredSlots = tournament.breakBetweenPhases
    ? Math.ceil(tournament.breakBetweenPhases / slotDuration)
    : 1
  // @W4-026: neu erzeugte Pläne halten die Mindestpause auch in den Zeitfenstern (wirkt beim Import ohne Anstöße)
  const breakSlots = generated ? Math.max(configuredSlots, tournament.minRestSlots ?? 1) : configuredSlots

  const playoffStartSlot = lastGroupSlot + 1 + breakSlots
  const playoffStartTime = new Date(startTime.getTime() + playoffStartSlot * slotDuration * 60000)

  const finalMatches = generatePlayoffSchedule({
    playoffDefinitions,
    numberOfFields: tournament.numberOfFields,
    slotDurationMinutes: tournament.finalRoundGameDuration ?? tournament.groupPhaseGameDuration,
    breakBetweenSlotsMinutes:
      tournament.finalRoundBreakDuration ?? tournament.groupPhaseBreakDuration ?? 0,
    // @TM-181: die Mindestpause wirkt nur beim Erzeugen – beim Öffnen entsteht derselbe Plan wie vorher
    minRestSlotsPerTeam: generated ? tournament.minRestSlots ?? 1 : 0,
    startSlot: playoffStartSlot,
    startTime: playoffStartTime,
    breakBetweenPhases: tournament.breakBetweenPhases,
    groupIds,
  })

  // A-12b-Prüfung auf dem fertigen Plan (@TM-013, @TM-002): jede Herkunft zeigt auf eine echte Gruppe mit genug Teams
  assertValidFinalsPlan(finalMatches, groupIds.map((id, index) => ({ id, teamCount: teamsPerGroup[index] })), { generated })
  return finalMatches
}

/**
 * Lesepfad: Finalrunde nachträglich erzeugen, bei einer nicht erzeugbaren Vorlage keine (gespeicherte Spiele bleiben).
 * Nur Vorlagen- und Prüffehler werden abgefangen; ein Programmfehler bleibt sichtbar.
 */
function finalMatchesOrNone(tournament: Tournament, groupStageMatches: Match[], startTime: Date): Match[] {
  try {
    return generateFinalMatches(tournament, groupStageMatches, startTime, storedFinalsDefinitions, false)
  } catch (error) {
    if (isFinalsPlanError(error)) {
      return []
    }
    throw error
  }
}

// ============================================================================
// FINALS SCHEDULING
// ============================================================================

function scheduleFinalMatches(
  finalMatches: Match[],
  scheduledGroupStage: ScheduledMatch[],
  startTime: Date,
  tournament: Tournament,
  locale: 'de' | 'en',
  extendForMinRest = false
): ScheduledMatch[] {
  if (finalMatches.length === 0) {
    return []
  }

  const groupStageEnd = scheduledGroupStage[scheduledGroupStage.length - 1]?.endTime ?? startTime
  const breakBetweenPhases = tournament.breakBetweenPhases ?? 0
  const finalStartTime = addMinutes(groupStageEnd, breakBetweenPhases)

  // höchste Nummer der Gruppenphase, nicht die des letzten Listeneintrags (gespeicherte Spiele in beliebiger Reihenfolge)
  const startMatchNumber = Math.max(0, ...scheduledGroupStage.map((m) => m.matchNumber)) + 1

  const scheduleFrom = (kickoff: Date): ScheduledMatch[] => scheduleMatches({
    matches: finalMatches,
    startTime: kickoff,
    numberOfFields: tournament.numberOfFields,
    gameDuration: tournament.finalRoundGameDuration ?? tournament.groupPhaseGameDuration,
    breakDuration: tournament.finalRoundBreakDuration ?? tournament.groupPhaseBreakDuration ?? 0,
    gamePeriods: tournament.gamePeriods ?? 1,
    halftimeBreak: tournament.halftimeBreak ?? 0,
    phase: 'final',
    teams: tournament.teams,
    locale,
    startMatchNumber,
    groups: tournament.groups,
    keepEmptySlots: true, // @W4-010: leere Zeitfenster der Finalrunde sind die eingeschobene Pause
  })

  const planned = scheduleFrom(finalStartTime)
  if (!extendForMinRest) {
    return planned
  }
  const pause = phasePauseMs(tournament, scheduledGroupStage, planned)
  return pause > breakBetweenPhases * 60000 ? scheduleFrom(new Date(groupStageEnd.getTime() + pause)) : planned
}

// ============================================================================
// PHASE CREATION
// ============================================================================

function createPhases(allMatches: ScheduledMatch[]): SchedulePhase[] {
  const phases: SchedulePhase[] = []
  // @TM-164: nach der Phase des Spiels trennen, nicht nach der Stelle in der Liste – gespeicherte Spiele kommen in beliebiger
  // Reihenfolge (Cloud), ein Schnitt per Anzahl legte Finalspiele unter „Gruppenphase“ ab und ließ Gruppenspiele aus (C-FINALRUNDE-TABELLE-NUR-LETZTES).
  const groupStageMatches = allMatches.filter((m) => m.phase === 'groupStage')
  // A-12a: die Finalrunde ist EIN Abschnitt in der Reihenfolge ihres Anstoßes (dann Spielnummer), auch wenn Halbfinale/Viertelfinale ihre eigene
  // Phase tragen (Spielplan, PDF und Public View reißen sie sonst auseinander; Auflage 15 Review GA4 v2).
  const finalMatches = allMatches
    .filter((m) => m.phase !== 'groupStage')
    .sort((a, b) => a.startTime.getTime() - b.startTime.getTime() || a.matchNumber - b.matchNumber)

  if (groupStageMatches.length > 0) {
    phases.push({
      name: 'groupStage',
      label: sportGlossary.terms.groupStage.de,
      matches: groupStageMatches,
      startTime: new Date(Math.min(...groupStageMatches.map((m) => m.startTime.getTime()))),
      endTime: new Date(Math.max(...groupStageMatches.map((m) => m.endTime.getTime()))),
    })
  }

  if (finalMatches.length > 0) {
    phases.push({
      name: 'final',
      label: 'Finalspiele',
      matches: finalMatches,
      startTime: finalMatches[0].startTime,
      endTime: finalMatches[finalMatches.length - 1].endTime,
    })
  }

  return phases
}
