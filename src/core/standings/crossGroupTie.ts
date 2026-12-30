/**
 * Freiwillige Entscheidung um Platz 1 zwischen Teams verschiedener Gruppen, ohne Finalrunde (A5-2, Record Endstand
 * „Mehrere Gruppen ohne Finalrunde“, @ET-068, @ET-081, @ET-082). Die Entscheidung steht wie die einer Gruppe in
 * `standingDecisions`, mit der leeren Gruppenkennung (`OVERALL_GROUP`); ihre Grundlage sind alle Gruppenspiele der
 * Beteiligten. Sie ordnet nur den Endstand – die Gruppentabellen bleiben, wie sie sind. Ohne Eintrag bleibt Platz 1
 * geteilt (@ET-067); nichts verlangt eine Entscheidung. Rein, ohne React.
 */
import type { StandingDecision, Tournament } from '../../types/tournament';
import { OVERALL_GROUP } from '../models/standingsGroups';
import { decisionBasis, findValidDecision } from './decisions';
import type { FinalStandingRow } from './finalStandings/types';
import { tableInput, type TableTournament } from './tournamentTable';

export type CrossTieTournament = Pick<Tournament, 'teams' | 'matches'> & TableTournament;

/** Teams, die sich Platz 1 teilen und aus mindestens zwei Gruppen kommen; sonst `null`. */
export function crossGroupTieTeams(ranking: readonly FinalStandingRow[]): string[] | null {
  const first = ranking.filter((row) => row.place === 1);
  const groups = new Set(first.map((row) => (row.origin.kind === 'groupPlace' ? row.origin.group : OVERALL_GROUP)));
  return groups.size > 1 ? first.map((row) => row.teamId) : null;
}

/** Die gültige Entscheidung für genau diese Teams (gleiche Grundlage; die neueste gilt) oder `undefined`. */
export function crossGroupDecision(tournament: CrossTieTournament, teamIds: readonly string[]): StandingDecision | undefined {
  const input = tableInput(tournament.teams, tournament.matches, tournament);
  // „Platz teilen“ ist hier kein Eintrag: geteilt ist der Platz ohnehin.
  const candidates = (tournament.standingDecisions ?? []).filter((d) => d.kind !== 'shared').reverse();
  return findValidDecision(candidates, OVERALL_GROUP, teamIds, decisionBasis(input, teamIds));
}

/** Endstand mit angewandter Entscheidung: die Teams auf Platz 1 in ihrer Reihenfolge auf 1, 2, …; alles Weitere bleibt. */
export function applyCrossGroupDecision(
  tournament: CrossTieTournament, ranking: readonly FinalStandingRow[],
): FinalStandingRow[] {
  const teamIds = crossGroupTieTeams(ranking);
  const decision = teamIds === null ? undefined : crossGroupDecision(tournament, teamIds);
  if (teamIds === null || decision === undefined) {
    return [...ranking];
  }
  const byId = new Map<string, FinalStandingRow>(ranking.map((row) => [row.teamId, row]));
  const ordered = decision.order.flatMap((id, i) => {
    const row = byId.get(id);
    return row === undefined ? [] : [{ ...row, place: i + 1 }];
  });
  return [...ordered, ...ranking.slice(teamIds.length)];
}
