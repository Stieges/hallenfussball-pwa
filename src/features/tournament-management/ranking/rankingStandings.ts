/**
 * Zahlen der Gesamtplatzierung (@ET-083): Mit Finalrunde je Team die Summe über alle gewerteten Spiele – dieselbe Summe,
 * nach der der Endstand ordnet (`tallyTeams`, @ET-012, @ET-013), keine zweite Zählung. Ohne Finalrunde gilt die
 * Gruppentabelle. Ein Team ohne Summe bekommt keine Zahlen (Anzeige „-“, nie 0). Rein, ohne React.
 */
import { tallyTeams } from '../../../core/standings/finalStandings/koLosers';
import type { Standing, Team, Tournament } from '../../../types/tournament';

export function rankingStandings(
  tournament: Tournament,
  groupStandings: readonly Standing[],
  hasPlayoffs: boolean,
): (team: Team) => Standing | undefined {
  if (!hasPlayoffs) {
    const byKey = new Map(groupStandings.flatMap((s) => [[s.team.id, s], [s.team.name, s]] as const));
    return (team) => byKey.get(team.id) ?? byKey.get(team.name);
  }
  const tallies = tallyTeams(tournament.teams, tournament);
  return (team) => {
    const tally = tallies.get(team.id);
    return tally === undefined ? undefined : {
      team,
      played: tally.games,
      won: tally.wins,
      drawn: tally.draws,
      lost: tally.losses,
      goalsFor: tally.goalsFor,
      goalsAgainst: tally.goalsAgainst,
      goalDifference: tally.goalsFor - tally.goalsAgainst,
      points: tally.points,
    };
  };
}
