import type { Tournament } from '../../../types/tournament';
import { effectiveRoundCount } from '../../../core/generators/repeatRounds';
import { effectiveHostTeamIds } from '../../../core/models/hostTeams';
import { effectiveFinalsChoice } from '../../../core/generators/finalsChoice';
import { TIEBREAK_FALLBACK_MINUTES } from '../../../core/models/finalsDefaults';
import { tiebreakSource } from '../../../core/match/tiebreakDecision';
import { plannedGroupSizes } from '../model/finalsChoices';
import { appliedPlacements } from '../model/finalsSelection';

const ROUNDS = ['roundOf16', 'quarterfinal', 'semifinal', 'final'] as const;

/**
 * Finalrunde so, wie sie gespielt wird: „nicht gespeichert“ und „Voreinstellung ausdrücklich gespeichert“ ergeben
 * dasselbe (B5). Ohne Finalrunde liest der Generator nichts davon (`placements: []` heißt nur „selbst gewählt“, @TM-248).
 */
function finalsSignature(tournament: Tournament, storedMatches: Tournament['matches']): string {
  const stored = tournament.finalsConfig;
  if (!stored || stored.preset === 'none') { return 'none'; }
  const sizes = plannedGroupSizes(tournament);
  const config = effectiveFinalsChoice(stored, sizes, storedMatches).config; // @TM-229: alte Einstellungen wie gespielt
  return JSON.stringify([
    config.preset,
    [...(config.placements ?? appliedPlacements(config, sizes))].sort(),
    [config.parallelSemifinals, config.parallelQuarterfinals, config.parallelRoundOf16].map((parallel) => parallel !== false),
    ROUNDS.map((round) => tiebreakSource(config, round)?.mode),
    tiebreakSource(config, null, 'thirdPlace')?.mode, // alle Platzierungsspiele
    config.tiebreakerDuration ?? TIEBREAK_FALLBACK_MINUTES,
  ]);
}

/** E2 + Controller-Ruling Fixrunde 2: Struktur = alles, was die Generatoren
 *  außer Metadaten lesen — Teams, Felder, Modus, Gruppen, Finalrunde,
 *  Startzeit und Datum. Übrige Metadaten (Name, Ort, Texte) zählen nicht. */
export function hasStructuralChanges(current: Tournament, next: Tournament): boolean {
  const teamSignature = (t: Tournament): string =>
    [...t.teams]
      .map((team) => `${team.id}:${team.isRemoved ? 1 : 0}:${team.group ?? ''}`)
      .sort()
      .join('|');
  // Namen ändern den Plan nicht (@GB-027): von den Gruppen zählt nur die Feldzuordnung, von den Schiedsrichtern alles
  // außer den Namen. Eine Liste ohne Feldzuordnung (so legt der Schritt „Gruppen & Felder“ sie an) gleicht keiner Liste.
  const groupSignature = (t: Tournament): string =>
    JSON.stringify(t.groups?.some((group) => group.allowedFieldIds) ? t.groups.map((group) => [group.id, group.allowedFieldIds]) : undefined);
  const refereeSignature = (t: Tournament): string => {
    const { refereeNames: _names, ...structure } = t.refereeConfig ?? {};
    return JSON.stringify(structure);
  };
  // ein alter Stand wird für beide Seiten an denselben gespeicherten Spielen gelesen
  const playedMatches = current.matches.length > 0 ? current.matches : next.matches;
  return (
    teamSignature(current) !== teamSignature(next) ||
    current.numberOfFields !== next.numberOfFields ||
    current.mode !== next.mode ||
    current.tournamentType !== next.tournamentType ||
    current.groupSystem !== next.groupSystem ||
    current.groupPhaseGameDuration !== next.groupPhaseGameDuration ||
    current.groupPhaseBreakDuration !== next.groupPhaseBreakDuration ||
    current.finalRoundGameDuration !== next.finalRoundGameDuration ||
    current.finalRoundBreakDuration !== next.finalRoundBreakDuration ||
    current.breakBetweenPhases !== next.breakBetweenPhases ||
    current.numberOfGroups !== next.numberOfGroups ||
    current.date !== next.date ||
    current.timeSlot !== next.timeSlot ||
    current.startTime !== next.startTime ||
    current.gamePeriods !== next.gamePeriods ||
    current.halftimeBreak !== next.halftimeBreak ||
    current.minRestSlots !== next.minRestSlots ||
    effectiveRoundCount(current) !== effectiveRoundCount(next) || // @TM-152: Rundenzahl legt die Spielzahl fest
    // @W4-049: Markierung und Eröffnung legen den Plan fest, auch im veröffentlichten Turnier
    JSON.stringify(effectiveHostTeamIds(current.hostTeamIds, current.teams)) !== JSON.stringify(effectiveHostTeamIds(next.hostTeamIds, next.teams)) ||
    (current.openingMode ?? '') !== (next.openingMode ?? '') ||
    current.useDFBKeys !== next.useDFBKeys ||
    current.dfbKeyPattern !== next.dfbKeyPattern ||
    groupSignature(current) !== groupSignature(next) ||
    finalsSignature(current, playedMatches) !== finalsSignature(next, playedMatches) ||
    JSON.stringify(current.finals) !== JSON.stringify(next.finals) ||
    refereeSignature(current) !== refereeSignature(next)
  );
}
