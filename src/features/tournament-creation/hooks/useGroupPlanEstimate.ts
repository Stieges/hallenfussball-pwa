/**
 * Plan-Schätzung bei Gruppen (@W4-051): neu gerechnet nur, wenn sich etwas ändert, das den Plan bestimmt.
 * Erst nach einer kurzen Ruhe: der Planer rechnet bei 24 Teams einige Hundert Millisekunden und blockierte sonst
 * jeden Klick auf „+“. Der erste Aufruf rechnet sofort.
 */
import { useMemo } from 'react';
import { useDebounce } from '../../../hooks/useDebounce';
import type { Tournament } from '../../../types/tournament';
import { estimateGroupPlan, type GroupPlanEstimate } from '../utils/groupPlanEstimate';

const SETTLE_MS = 250;

export function useGroupPlanEstimate(formData: Partial<Tournament>): GroupPlanEstimate | null {
  const current = useDebounce(formData, SETTLE_MS);
  const {
    groupSystem, numberOfTeams, numberOfGroups, numberOfFields, teams, fields, groups, sportId,
    groupPhaseGameDuration, groupPhaseBreakDuration, finalRoundGameDuration, finalRoundBreakDuration,
    breakBetweenPhases, gamePeriods, halftimeBreak, minRestSlots, hostTeamIds, openingMode, finals, finalsConfig,
  } = current;
  return useMemo(
    () => estimateGroupPlan(current),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- nur die planbestimmenden Felder
    [groupSystem, numberOfTeams, numberOfGroups, numberOfFields, teams, fields, groups, sportId,
      groupPhaseGameDuration, groupPhaseBreakDuration, finalRoundGameDuration, finalRoundBreakDuration,
      breakBetweenPhases, gamePeriods, halftimeBreak, minRestSlots, hostTeamIds, openingMode, finals, finalsConfig],
  );
}
