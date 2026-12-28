import type { Tournament } from '../../../types/tournament';
import { durationFigures, type DurationFigures } from '../utils/durationEstimate';
import { useGroupPlanEstimate } from './useGroupPlanEstimate';

export function useDurationEstimate(formData: Partial<Tournament>, plannedMinutes: number | null): DurationFigures | null {
  return durationFigures(formData, plannedMinutes, useGroupPlanEstimate(formData));
}
