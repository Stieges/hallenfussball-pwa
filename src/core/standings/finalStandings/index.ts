/**
 * Endstand des Turniers (A-19a, Plan `plan-endstand-abschluss.md` § 3, Schnittstelle für A-21a-C1, B-33, B-23):
 * - `computeFinalStandings`: Endstand, wie er gerade steht – bei Jeder gegen jeden nach dem Gruppenabschluss fest
 *   (`complete`), sonst vorläufig (@ET-042, @TM-058); mit Finalrunde fest, wenn alles entschieden ist (`finalRound.ts`,
 *   B5b); mehrere Gruppen ohne Finalrunde fest, wenn jede Gruppe fest ist (`groupsOnly.ts`, A5-1).
 * - `readFinalStandings`: Ist ein gespeicherter Endstand da (Turnier abgeschlossen), gilt nur er – nie eine Neuberechnung
 *   (R-EA-9, @ET-045); sonst der vorläufige.
 * Rein, ohne React.
 */
import type { Tournament } from '../../../types/tournament';
import type { EngineEventsById } from '../../../utils/calculations';
import { hasFinalRound } from '../../../utils/openPlacements';
import { activeTeams } from '../../models/activeTeams';
import { groupKeyOf, OVERALL_GROUP } from '../../models/standingsGroups';
import { groupIds } from '../../services/GroupCompletionService';
import type { TableTournament } from '../tournamentTable';
import { finalRoundStandings } from './finalRound';
import { groupsOnlyStandings } from './groupsOnly';
import { legacyStandings } from './legacy';
import { roundRobinStandings } from './roundRobin';
import type { ComputedFinalStandings, FinalStandingsSnapshot, ReadFinalStandings } from './types';

export type * from './types';
export { placeNumbers, placeNumbersValid } from './sharedPlaces';

/** Was die Rechnung vom Turnier braucht. */
export type FinalStandingsTournament =
  Pick<Tournament, 'teams' | 'matches' | 'groupCompletions' | 'finalsConfig' | 'groupSystem'> & TableTournament;

/**
 * Endstand, wie er gerade steht. `engineEventsById` (Ereignisse der Spielsteuerung, ohne Zurückgenommenes) braucht erst
 * die Wertung je Spiel der Finalrunde (A-19b); Jeder gegen jeden rechnet mit den Ständen der Spiele.
 */
export function computeFinalStandings(t: FinalStandingsTournament, _engineEventsById?: EngineEventsById): ComputedFinalStandings {
  if (hasFinalRound(t)) {
    return finalRoundStandings(t);
  }
  const played = groupIds(t);
  const teamGroups = activeTeams(t.teams).map((team) => groupKeyOf(team.group));
  // Eine Tabelle: Jeder gegen jeden bzw. eine Gruppe, in der alle Teams stehen.
  if (played.length === 1 && (played[0] === OVERALL_GROUP || teamGroups.every((group) => group === played[0]))) {
    return roundRobinStandings(t, played[0]);
  }
  const groups = [...new Set([...played, ...teamGroups])].sort();
  // Ohne jeden Gruppenbuchstaben und ohne Spiele gibt es nichts zu ordnen: der vorläufige heutige Weg.
  return groups.some((group) => group !== OVERALL_GROUP) ? groupsOnlyStandings(t, groups) : legacyStandings(t);
}

/** Gespeicherter Endstand, wenn vorhanden – sonst der vorläufige (R-EA-9). */
export function readFinalStandings(t: Tournament, stored?: FinalStandingsSnapshot): ReadFinalStandings {
  if (stored !== undefined) {
    return { source: 'stored', snapshot: stored };
  }
  return { source: 'provisional', ranking: computeFinalStandings(t).ranking };
}
