/** „Eine Regel für alle, je Runde nur auf Wunsch abweichend“ (@W2A-007, @W2A-039) – reine Ableitungen aus `finalsConfig`. */
import { knockoutRoundsForPreset, presetHasPlacementGames } from '../../../core/match/tiebreakDecision';
import type { FinalsPreset, TiebreakerMode, TiebreakerRoundKey } from '../../../types/tournament';

export type RundenRegeln = Partial<Record<TiebreakerRoundKey, TiebreakerMode>>;

/** Gilt in irgendeiner sichtbaren Runde etwas anderes als in „Alle K.-o.-Spiele“? Platzierungsspiele folgen ohne eigene Wahl dem Finale. */
export function hatAbweichung(preset: FinalsPreset, alle: TiebreakerMode, runden: RundenRegeln = {}): boolean {
  const abweicht = knockoutRoundsForPreset(preset).some((runde) => (runden[runde] ?? alle) !== alle);
  return abweicht || (presetHasPlacementGames(preset) && (runden.placement ?? runden.final ?? alle) !== alle);
}

/**
 * Neue Wahl bei „Alle K.-o.-Spiele“: gespeicherte Runden, die bisher gleich waren, folgen ihr (ihr Eintrag entfällt).
 * Abweichende Runden behalten ihre Regel.
 */
export function ohneMitlaeufer(runden: RundenRegeln | undefined, bisher: TiebreakerMode): RundenRegeln | undefined {
  if (!runden) {
    return undefined;
  }
  const finaleFolgte = (runden.final ?? bisher) === bisher;
  const bleibt = Object.entries(runden).filter(
    ([runde, regel]) => regel !== bisher || (runde === 'placement' && !finaleFolgte),
  );
  return bleibt.length > 0 ? Object.fromEntries(bleibt) : undefined;
}
