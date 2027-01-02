/** Name eines Spiels wie im Spielplan: Rundenname, sonst „Spiel N“ (Konfliktsätze und Marken im Konfliktfenster). */
import i18next from 'i18next';
import { ensureMatchNumbers } from '../../../core/models/matchNumbers';
import { matchLabelText } from '../../../core/view/originText';
import type { Match } from '../../../types/tournament';

export function matchNamesOf(matches: readonly Match[]): (match: Match) => string {
  const numbers = new Map(ensureMatchNumbers(matches).map((m) => [m.id, m.matchNumber]));
  return (match) => match.label
    ? matchLabelText(match.label)
    : i18next.t('tournament:slot.matchNumber', { number: numbers.get(match.id) });
}
