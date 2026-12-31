/** i18n-Schlüssel der angezeigten Finalrunde in der Überschrift des Abschnitts (Schritt „Modus“). */
import type { FinalsPreset, Tournament } from '../../../types/tournament';
import { shownFinals } from '../model/finalsChoices';

const KEYS = {
  none: 'step2.summaries.finalsNone',
  'final-only': 'step2.summaries.finalsFinalOnly',
  'top-4': 'step2.summaries.finalsTop4',
  'top-8': 'step2.summaries.finalsTop8',
  'top-16': 'step2.summaries.finalsTop16',
  'all-places': 'step2.summaries.finalsAllPlaces',
} as const satisfies Record<FinalsPreset, string>;

export function finalsSummaryKey(formData: Partial<Tournament>): (typeof KEYS)[FinalsPreset] {
  return KEYS[shownFinals(formData)?.config.preset ?? 'none'];
}
