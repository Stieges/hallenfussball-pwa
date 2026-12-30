/**
 * Plan-Schätzung bei Gruppen (@W4-051): gerechnet erst nach einer kurzen Ruhe – beim Öffnen des Schritts wie nach jeder
 * planbestimmenden Änderung. Der Planer braucht bei 24 Teams am Handy über eine Sekunde; so erscheint der Schritt sofort
 * und „+“ bleibt flüssig. `undefined` = wird noch gerechnet, `null` = kein Plan (dann rechnet die Formel).
 */
import { useEffect, useMemo, useState } from 'react';
import type { Tournament } from '../../../types/tournament';
import { estimateGroupPlan, needsGroupPlan, type GroupPlanEstimate } from '../utils/groupPlanEstimate';

const SETTLE_MS = 250;

export function useGroupPlanEstimate(formData: Partial<Tournament>): GroupPlanEstimate | null | undefined {
  const [settled, setSettled] = useState<Partial<Tournament> | null>(null);
  useEffect(() => {
    const timer = setTimeout(() => { setSettled(formData); }, SETTLE_MS);
    return () => { clearTimeout(timer); };
  }, [formData]);

  const current = settled ?? formData;
  const {
    groupSystem, numberOfTeams, numberOfGroups, numberOfFields, teams, fields, groups, sportId,
    groupPhaseGameDuration, groupPhaseBreakDuration, finalRoundGameDuration, finalRoundBreakDuration,
    breakBetweenPhases, gamePeriods, halftimeBreak, minRestSlots, hostTeamIds, openingMode, finals, finalsConfig, matches,
  } = current;
  const pending = settled === null;
  const plan = useMemo(
    () => (pending ? null : estimateGroupPlan(current)),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- nur die planbestimmenden Felder
    [pending, groupSystem, numberOfTeams, numberOfGroups, numberOfFields, teams, fields, groups, sportId,
      groupPhaseGameDuration, groupPhaseBreakDuration, finalRoundGameDuration, finalRoundBreakDuration,
      breakBetweenPhases, gamePeriods, halftimeBreak, minRestSlots, hostTeamIds, openingMode, finals, finalsConfig, matches],
  );
  return pending && needsGroupPlan(formData) ? undefined : plan;
}
