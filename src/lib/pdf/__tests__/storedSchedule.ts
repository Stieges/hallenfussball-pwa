/**
 * Testhilfe (A-12a): Spielplan eines GESPEICHERTEN Turniers mit 3 und mehr Gruppen (Top 8, Top 16).
 *
 * Nicht jede dieser Größen lässt sich neu anlegen (3 Gruppen und das Achtelfinale folgen); solche Turniere liegen als
 * gespeicherte Daten vor. Gedruckt werden sie über den Lesepfad von `generateFullSchedule` (vorhandene Spiele). Diese
 * Hilfe baut solche Spiele mit dem HEUTIGEN Generator: Gruppenspiele aus `generateFullSchedule`, Finalrunde aus den
 * Bausteinen der Vorlage (`generatePlayoffDefinitions` → `generatePlayoffSchedule` mit den echten Gruppen) – ohne das
 * Angebot des Anlegens. Sie bildet also nicht die alte Bauart ab (die prüft `schedulePdf.bestand.b14.test.ts`).
 * Reine Testdaten.
 */
import { generateFullSchedule, generatePlayoffDefinitions, generatePlayoffSchedule, type GeneratedSchedule } from '../../../core/generators';
import type { Match, Tournament } from '../../../types/tournament';
import { getGroupLabel, getUniqueGroups } from '../../../utils/groupHelpers';

/** Spiele eines gespeicherten Turniers (Gruppenphase + Finalrunde), so wie sie aus der Cloud kommen. */
export function storedMatches(tournament: Tournament): Match[] {
  const groupStage = generateFullSchedule({ ...tournament, matches: [], finalsConfig: { preset: 'none' } }).allMatches;
  const groupMatches: Match[] = groupStage.map((m, index) => ({
    id: m.id, round: index + 1, field: m.field, slot: m.slot, slotA: m.slotA, slotB: m.slotB, group: m.group,
    isFinal: false, phase: 'groupStage', matchNumber: m.matchNumber, scheduledTime: m.startTime,
    ...(m.referee === undefined ? {} : { referee: m.referee }),
  }));
  const groupIds = getUniqueGroups(tournament.teams);
  const sizes = Object.fromEntries(groupIds.map((id, i) => [getGroupLabel(i), tournament.teams.filter((t) => t.group === id).length]));
  const lastSlot = Math.max(...groupMatches.map((m) => m.slot ?? 0));
  const slotMinutes = tournament.groupPhaseGameDuration + (tournament.groupPhaseBreakDuration ?? 0);
  const last = groupStage[groupStage.length - 1];
  const finals = generatePlayoffSchedule({
    playoffDefinitions: generatePlayoffDefinitions(groupIds.length, tournament.finalsConfig ?? { preset: 'none' }, sizes),
    numberOfFields: tournament.numberOfFields,
    slotDurationMinutes: tournament.finalRoundGameDuration ?? tournament.groupPhaseGameDuration,
    breakBetweenSlotsMinutes: tournament.finalRoundBreakDuration ?? tournament.groupPhaseBreakDuration ?? 0,
    minRestSlotsPerTeam: 0,
    startSlot: 0,
    startTime: new Date(last.endTime.getTime() + (tournament.breakBetweenPhases ?? slotMinutes) * 60000),
    groupIds,
  }).map((m, index) => ({ ...m, slot: lastSlot + 2 + (m.slot ?? 0), round: groupMatches.length + index + 1 }));
  return [...groupMatches, ...finals];
}

/** Spielplan über den Lesepfad (vorhandene Spiele) – wie Public View, Export und Turnier-Manager ihn bauen. */
export function storedSchedule(tournament: Tournament, locale: 'de' | 'en' = 'de'): GeneratedSchedule {
  return generateFullSchedule({ ...tournament, matches: storedMatches(tournament) }, locale);
}
