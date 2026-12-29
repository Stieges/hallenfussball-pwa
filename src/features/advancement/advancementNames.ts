/** Name eines Finalrunden-Spiels in Titeln und Listen: die übersetzte Bezeichnung, sonst „Spiel 7“. */
import { matchLabelText } from '../../core/view/originText';
import type { Match } from '../../types/tournament';

type Translate = (key: string, options?: Record<string, unknown>) => string;

export function advancementMatchName(match: Pick<Match, 'label' | 'matchNumber'>, t: Translate, locale?: 'de' | 'en'): string {
  if (match.label !== undefined && match.label !== '') {
    return matchLabelText(match.label, locale);
  }
  return t('tournament:advancement.matchNumber', { number: match.matchNumber ?? '?' });
}
