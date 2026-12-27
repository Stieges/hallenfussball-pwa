/**
 * Zeilen der Rangliste aus dem Endstand (`computeFinalStandings`), damit beide Reiter dieselben Plätze zeigen
 * (Record Turniermodi, @TM-199). Entfernte Teams fehlen schon im Endstand. Rein, ohne React.
 */
import type { FinalStandingRow } from '../../../core/standings/finalStandings';
import type { Team } from '../../../types/tournament';
import type { FinalPlacement } from '../../../utils/calculations';
import { FINAL_TYPE_RANKS } from '../../../utils/openPlacements';

function placementOf(row: FinalStandingRow, team: Team): FinalPlacement {
  const { origin, place: rank } = row;
  switch (origin.kind) {
    case 'placementGame':
      return { rank, team, decidedBy: 'playoff', finalType: origin.finalType };
    case 'open':
      return origin.finalType === undefined
        ? { rank, team, decidedBy: 'open' }
        : { rank, team, decidedBy: 'open', finalType: origin.finalType, rankTo: FINAL_TYPE_RANKS[origin.finalType]?.[1] };
    case 'koRound':
      return { rank, team, decidedBy: 'koRound', koRound: origin.round };
    case 'groupPlace':
      return { rank, team, decidedBy: 'groupStage' };
  }
}

export function rankingFromStandings(ranking: readonly FinalStandingRow[], teams: readonly Team[]): FinalPlacement[] {
  return ranking.flatMap((row) => teams.filter((team) => team.id === row.teamId).map((team) => placementOf(row, team)));
}
