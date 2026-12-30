/**
 * Endstand bei mehreren Gruppen ohne Finalrunde (A5-1, Record Endstand, @ET-061 bis @ET-064, @ET-067;
 * Befund C-ENDSTAND-GRUPPEN-OHNE-FINALRUNDE):
 * - Reihenfolge und Platzziffern über alle Teams: Gruppenplatz, dann Wertung je Spiel (`rankAcrossGroups.ts`); der
 *   Gruppenplatz bleibt der aus der Tabelle, auch wenn ein Team entfernt wurde;
 * - fest (`complete`) nur, wenn jede Gruppe (aus Teams UND Spielen) für sich fest ist (`roundRobinStandings`) und ihre
 *   Tabelle dem Gruppenabschluss gleicht. Alles, was sich nicht einordnen lässt (Team oder Spiel ohne Gruppe, Gruppe
 *   ohne Spiele), macht den Endstand vorläufig – kein Team verschwindet.
 * - eine gültige freiwillige Entscheidung um Platz 1 ordnet die Teams dort (A5-2, `crossGroupTie.ts`).
 * Rein, ohne React.
 */
import type { StandingDecision } from '../../../types/tournament';
import { hasFinalRound } from '../../../utils/openPlacements';
import { activeTeams, isRemovedTeam } from '../../models/activeTeams';
import { groupKeyOf, OVERALL_GROUP } from '../../models/standingsGroups';
import { groupIds } from '../../services/GroupCompletionService';
import { applyCrossGroupDecision, crossGroupDecision, crossGroupTieTeams } from '../crossGroupTie';
import { rankTournamentGroup } from '../tournamentTable';
import { emptyTally, perGameCriteria, tallyTeams, type Tally } from './koLosers';
import { legacyStandings } from './legacy';
import { rankAcrossGroups, type Wertung } from './rankAcrossGroups';
import { roundRobinStandings } from './roundRobin';
import { placeNumbers } from './sharedPlaces';
import type { ComputedFinalStandings, FinalStandingRow } from './types';
import type { FinalStandingsTournament } from './index';

const removedIds = (t: FinalStandingsTournament): ReadonlySet<string> =>
  new Set(t.teams.filter(isRemovedTeam).map((team) => team.id));

/** Die Plätze des festen Gruppen-Endstands sind die Plätze der heutigen Tabelle (geteilte Blöcke wie dort). */
function groupIsFixed(t: FinalStandingsTournament, groupId: string): boolean {
  const fixed = roundRobinStandings(t, groupId);
  if (fixed.state !== 'complete') {
    return false;
  }
  const removed = removedIds(t);
  const rows = rankTournamentGroup(t, groupId).rows.filter((row) => !removed.has(row.team.id));
  const shared = rows.flatMap((row) => (row.decision?.kind === 'shared' && row.tieBlock !== undefined
    ? [row.tieBlock.filter((id) => !removed.has(id))] : []));
  const places = placeNumbers(rows.map((row) => row.team.id), shared);
  const placeOf = new Map(fixed.ranking.map((row) => [row.teamId as string, row.place]));
  return places !== undefined && rows.every((row, i) => placeOf.get(row.team.id) === places[i]);
}

/**
 * Alle Gruppen aus Teams und Spielen (`OVERALL_GROUP` = Team oder Spiel ohne Gruppe); `null` bei einer einzigen Tabelle
 * (Jeder gegen jeden bzw. eine Gruppe, in der alle Teams stehen).
 */
export function groupsAcross(t: FinalStandingsTournament): { played: string[]; groups: string[] | null } {
  const played = groupIds(t);
  const teamGroups = activeTeams(t.teams).map((team) => groupKeyOf(team.group));
  const single = played.length === 1 && (played[0] === OVERALL_GROUP || teamGroups.every((group) => group === played[0]));
  return { played, groups: single ? null : [...new Set([...played, ...teamGroups])].sort() };
}

/** Reihenfolge und Zustand ohne die freiwillige Entscheidung um Platz 1. */
function orderedByGroupPlace(t: FinalStandingsTournament, groups: readonly string[]): ComputedFinalStandings {
  const tallies = tallyTeams(t.teams, t);
  const wertung: Wertung = {
    tallyOf: (row): Tally => tallies.get(row.teamId) ?? emptyTally(),
    criteria: perGameCriteria(t.placementLogic),
  };
  // Ein offener Gleichstand in einer Gruppe wird auch über Gruppen hinweg nie still zu einem geteilten Platz.
  // Entfernte Teams zählen dabei nicht: bleibt nur ein Team übrig, ist nichts mehr offen.
  const removed = removedIds(t);
  const openTies = new Set(groups.flatMap((groupId) => rankTournamentGroup(t, groupId).openTies
    .map((block) => block.filter((id) => !removed.has(id)))
    .filter((block) => block.length > 1)
    .flat()));
  const ranking: FinalStandingRow[] = [];
  rankAcrossGroups(legacyStandings(t).ranking, wertung, openTies).forEach(({ row, shares }, i) => {
    ranking.push({ ...row, place: shares ? ranking[i - 1].place : i + 1 });
  });
  const fixed = groups.every((groupId) => groupId !== OVERALL_GROUP && groupIsFixed(t, groupId));
  return { state: fixed ? 'complete' : 'provisional', ranking };
}

export function groupsOnlyStandings(t: FinalStandingsTournament, groups: readonly string[]): ComputedFinalStandings {
  const { state, ranking } = orderedByGroupPlace(t, groups);
  return { state, ranking: applyCrossGroupDecision(t, ranking) };
}

export interface CrossGroupTie {
  /** Teams, die sich ohne Entscheidung Platz 1 teilen (in der Reihenfolge des Endstands). */
  teamIds: string[];
  decision?: StandingDecision;
  /** Alle Gruppen sind fest abgeschlossen; erst dann wird eine Entscheidung angeboten. */
  fixed: boolean;
}

/** Gleichstand auf Platz 1 zwischen Gruppen bei Turnieren ohne Finalrunde, sonst `null`. */
export function crossGroupTie(t: FinalStandingsTournament): CrossGroupTie | null {
  const groups = hasFinalRound(t) ? null : groupsAcross(t).groups;
  if (!groups?.some((group) => group !== OVERALL_GROUP)) {
    return null;
  }
  const { state, ranking } = orderedByGroupPlace(t, groups);
  const teamIds = crossGroupTieTeams(ranking);
  if (teamIds === null) {
    return null;
  }
  const decision = crossGroupDecision(t, teamIds);
  return { teamIds, ...(decision === undefined ? {} : { decision }), fixed: state === 'complete' };
}
