/**
 * Voraussichtliche Dauer im Schritt „Modus“ – eine Rechnung für die Schätzung und die Dauerwarnung (@W4-051). Rein.
 * Bei Gruppen aus dem erzeugten Plan (`groupPlan`), bei „Jeder gegen jeden“ aus `plannedMinutes`, sonst die Formel.
 */
import type { Tournament, FinalsPreset } from '../../../types/tournament';
import { DEFAULT_VALUES } from '../../../constants/tournamentOptions';
import { effectiveRoundCount } from '../../../core/generators/repeatRounds';
import type { GroupPlanEstimate } from './groupPlanEstimate';

export interface DurationFigures {
  fields: number;
  groupGameDuration: number;
  groupMatches: number;
  groupMinutes: number;
  finalsMatches: number;
  finalsMinutes: number;
  /** null, solange der Plan noch gerechnet wird. */
  totalMinutes: number | null;
}

/**
 * Calculate estimated number of finals matches based on preset and groups
 */
const calculateFinalsMatches = (preset: FinalsPreset, numberOfGroups: number): number => {
  switch (preset) {
    case 'none':
      return 0;
    case 'final-only':
      return 1; // Just the final
    case 'top-4':
      return 4; // 2 semifinals + final + 3rd place
    case 'top-8':
      if (numberOfGroups >= 4) {
        return 8; // 4 quarterfinals + 2 semifinals + final + 3rd place
      }
      return 4; // Falls back to top-4
    case 'top-16':
      if (numberOfGroups >= 8) {
        return 15; // 8 round-of-16 + 4 QF + 2 SF + final
      }
      return 8;
    case 'all-places':
      // Approximate: depends on group count
      if (numberOfGroups >= 4) {
        return 12; // All placement matches for 4+ groups
      }
      return 6; // All placement matches for 2 groups
    default:
      return 0;
  }
};

/** null bei unbrauchbaren Eingaben. `groupPlan`: undefined = wird noch gerechnet, null = kein Plan. */
export function durationFigures(
  formData: Partial<Tournament>,
  plannedMinutes: number | null,
  groupPlan: GroupPlanEstimate | null | undefined,
): DurationFigures | null {
  const teams = formData.numberOfTeams ?? 4;
  const fields = formData.numberOfFields ?? 1;
  const numberOfGroups = formData.numberOfGroups ?? 2;
  const groupSystem = formData.groupSystem ?? 'roundRobin';

  // F-112: guard against division-by-zero / invalid state.
  // Steppers enforce min ≥ 1, but imported or partial form data may be invalid.
  if (
    !Number.isFinite(teams) || teams < 1 ||
    !Number.isFinite(fields) || fields < 1 ||
    (groupSystem === 'groupsAndFinals' && (!Number.isFinite(numberOfGroups) || numberOfGroups < 1))
  ) {
    return null;
  }

  // Group phase timing
  const groupGameDuration = formData.groupPhaseGameDuration ?? DEFAULT_VALUES.groupPhaseGameDuration;
  const groupBreakDuration = formData.groupPhaseBreakDuration ?? DEFAULT_VALUES.groupPhaseBreakDuration;
  const groupSlotDuration = groupGameDuration + groupBreakDuration;

  // Finals timing
  const finalsGameDuration = formData.finalRoundGameDuration ?? DEFAULT_VALUES.finalRoundGameDuration;
  const finalsBreakDuration = formData.finalRoundBreakDuration ?? DEFAULT_VALUES.finalRoundBreakDuration;
  const finalsSlotDuration = finalsGameDuration + finalsBreakDuration;
  const breakBetweenPhases = formData.breakBetweenPhases ?? DEFAULT_VALUES.breakBetweenPhases;

  // Calculate group phase matches (Round Robin: n*(n-1)/2)
  let groupPhaseMatches: number;
  if (groupSystem === 'roundRobin') {
    // @TM-152: jede Paarung so oft, wie Runden eingestellt sind
    groupPhaseMatches = ((teams * (teams - 1)) / 2) * effectiveRoundCount(formData);
  } else {
    // Groups and Finals: each group plays round robin
    const teamsPerGroup = Math.ceil(teams / numberOfGroups);
    const matchesPerGroup = (teamsPerGroup * (teamsPerGroup - 1)) / 2;
    groupPhaseMatches = matchesPerGroup * numberOfGroups;
  }

  // Calculate finals matches
  const finalsPreset = formData.finalsConfig?.preset ?? 'none';
  const formulaFinalsMatches = groupSystem === 'groupsAndFinals'
    ? calculateFinalsMatches(finalsPreset, numberOfGroups)
    : 0;
  const finalsMatches = groupPlan?.finals.matches ?? formulaFinalsMatches;

  // Calculate durations
  const groupPhaseSlotsNeeded = Math.ceil(groupPhaseMatches / fields);
  const groupPhaseMinutes = groupPlan?.group.minutes ?? groupPhaseSlotsNeeded * groupSlotDuration;

  const finalsSlotsNeeded = Math.ceil(finalsMatches / Math.min(fields, 2)); // Finals usually max 2 parallel
  const finalsMinutes = groupPlan?.finals.minutes ?? finalsSlotsNeeded * finalsSlotDuration;

  const totalMinutes = groupPlan === undefined ? null : groupPlan?.durationMinutes ?? plannedMinutes ?? groupPhaseMinutes +
    (finalsMatches > 0 ? breakBetweenPhases : 0) +
    finalsMinutes;

  return {
    fields,
    groupGameDuration,
    groupMatches: groupPlan?.group.matches ?? groupPhaseMatches,
    groupMinutes: groupPhaseMinutes,
    finalsMatches,
    finalsMinutes,
    totalMinutes,
  };
}

