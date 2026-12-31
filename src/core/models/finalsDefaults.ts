/**
 * Die EINE Stelle, die eine Finalrunden-Einstellung anlegt oder auf eine andere Größe stellt (@W2A-007, @W2A-008).
 * - Gab es noch keine Finalrunde (keine Einstellung oder „none“, keine K.-o.-Spiele): fehlende Regel und Dauer kommen
 *   aus der Sportart.
 * - Gab es eine: nichts nachtragen. Ohne gespeicherte Regel wird „Verlängerung, dann Strafstoßschießen“ gespielt, und
 *   daran darf sich nichts still ändern. Nur beim Abwählen (`none`) werden genau diese wirksamen Werte festgehalten,
 *   sonst bekäme die wieder eingeschaltete Finalrunde die Vorgabe der Sportart.
 */
import { DEFAULT_SPORT_ID, getSportConfig } from '../../config/sports';
import { TIEBREAK_FALLBACK_MODE } from '../match/tiebreakDecision';
import type { FinalsConfig, FinalsPreset, Tournament } from '../../types/tournament';

/** Dauer, mit der ohne gespeicherten Wert gespielt wird (`serverRules`). */
export const TIEBREAK_FALLBACK_MINUTES = 5;

export function finalsConfigWithPreset(
  bisher: FinalsConfig | undefined,
  preset: FinalsPreset,
  turnier: Partial<Pick<Tournament, 'sportId' | 'matches'>>,
): FinalsConfig {
  const gabFinalrunde = (bisher !== undefined && bisher.preset !== 'none')
    || (turnier.matches ?? []).some((match) => match.isFinal);
  if (!gabFinalrunde) {
    const { rules } = getSportConfig(turnier.sportId ?? DEFAULT_SPORT_ID);
    return {
      ...bisher,
      preset,
      tiebreaker: bisher?.tiebreaker ?? rules.defaultTiebreaker,
      tiebreakerDuration: bisher?.tiebreakerDuration ?? rules.defaultTiebreakerDuration,
    };
  }
  if (preset === 'none' && bisher !== undefined && bisher.preset !== 'none') {
    return {
      ...bisher,
      preset,
      tiebreaker: bisher?.tiebreaker ?? TIEBREAK_FALLBACK_MODE,
      tiebreakerDuration: bisher?.tiebreakerDuration ?? TIEBREAK_FALLBACK_MINUTES,
    };
  }
  return { ...bisher, preset };
}
