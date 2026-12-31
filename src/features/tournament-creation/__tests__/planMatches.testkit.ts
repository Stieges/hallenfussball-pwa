/** Spielzahl, wie die Zeit-Empfehlung sie nennt: aus dem Planer (seit B2.3); null = kein Spielplan erzeugbar. */
import type { FinalsPreset, Tournament } from '../../../types/tournament';
import { createRecommendationPlanner } from '../utils/recommendationPlanner';

export interface Structure {
  groupCount?: number;
  finalsPlan?: FinalsPreset;
  finalsPlacements?: number[];
  rounds?: number;
}

export const structureForm = (teams: number, { groupCount, finalsPlan = 'none', finalsPlacements, rounds }: Structure = {}): Partial<Tournament> => (
  groupCount !== undefined && groupCount >= 2
    ? {
        groupSystem: 'groupsAndFinals', numberOfTeams: teams, numberOfGroups: groupCount,
        finalsConfig: { preset: finalsPlan, ...(finalsPlacements === undefined ? {} : { placements: finalsPlacements }) },
      }
    : { groupSystem: 'roundRobin', numberOfTeams: teams, numberOfRounds: rounds }
);

export const planMatches = (teams: number, structure: Structure = {}): number | null =>
  createRecommendationPlanner(structureForm(teams, structure))(teams, 1)
    ?.time({ groupPhaseGameDuration: 10, groupPhaseBreakDuration: 2 }).matches ?? null;
