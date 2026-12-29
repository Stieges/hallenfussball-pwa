/**
 * Endstand bei mehreren Gruppen ohne Finalrunde (A5-1, Record Endstand, @ET-061 bis @ET-064, @ET-067;
 * Befund C-ENDSTAND-GRUPPEN-OHNE-FINALRUNDE):
 * - Reihenfolge und Platzziffern über alle Teams: Gruppenplatz, dann Wertung je Spiel (`rankAcrossGroups.ts`); der
 *   Gruppenplatz bleibt der aus der Tabelle, auch wenn ein Team entfernt wurde;
 * - fest (`complete`) nur, wenn jede Gruppe (aus Teams UND Spielen) für sich fest ist (`roundRobinStandings`) und ihre
 *   Tabelle dem Gruppenabschluss gleicht. Alles, was sich nicht einordnen lässt (Team oder Spiel ohne Gruppe, Gruppe
 *   ohne Spiele), macht den Endstand vorläufig – kein Team verschwindet.
 * Rein, ohne React.
 */
import { OVERALL_GROUP } from '../../models/standingsGroups';
import { rankTournamentGroup } from '../tournamentTable';
import { perGameCriteria, tallyTeams, type Tally } from './koLosers';
import { legacyStandings } from './legacy';
import { orderAcrossGroups, sharesAcrossGroups, type Wertung } from './rankAcrossGroups';
import { roundRobinStandings } from './roundRobin';
import { placeNumbers } from './sharedPlaces';
import type { ComputedFinalStandings, FinalStandingRow } from './types';
import type { FinalStandingsTournament } from './index';

const removedIds = (t: FinalStandingsTournament): ReadonlySet<string> =>
  new Set(t.teams.filter((team) => team.isRemoved === true).map((team) => team.id));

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

/** `groups`: alle Gruppen aus Teams und Spielen (`OVERALL_GROUP` = Team oder Spiel ohne Gruppe). */
export function groupsOnlyStandings(t: FinalStandingsTournament, groups: readonly string[]): ComputedFinalStandings {
  const tallies = tallyTeams(t.teams, t);
  const wertung: Wertung = {
    tallyOf: (row): Tally => tallies.get(row.teamId) ?? { games: 0, points: 0, goalsFor: 0, goalsAgainst: 0, wins: 0 },
    criteria: perGameCriteria(t.placementLogic),
  };
  // Ein offener Gleichstand in einer Gruppe wird auch über Gruppen hinweg nie still zu einem geteilten Platz.
  // Entfernte Teams zählen dabei nicht: bleibt nur ein Team übrig, ist nichts mehr offen.
  const removed = removedIds(t);
  const openTies = new Set(groups.flatMap((groupId) => rankTournamentGroup(t, groupId).openTies
    .map((block) => block.filter((id) => !removed.has(id)))
    .filter((block) => block.length > 1)
    .flat()));
  const sequence = orderAcrossGroups(legacyStandings(t).ranking, wertung);
  const ranking: FinalStandingRow[] = [];
  sequence.forEach((row, i) => {
    const shares = i > 0 && sharesAcrossGroups(sequence[i - 1], row, wertung, openTies);
    ranking.push({ ...row, place: shares ? ranking[i - 1].place : i + 1 });
  });
  const fixed = groups.every((groupId) => groupId !== OVERALL_GROUP && groupIsFixed(t, groupId));
  return { state: fixed ? 'complete' : 'provisional', ranking };
}
