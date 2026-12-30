/** „Eine Regel für alle, je Runde nur auf Wunsch abweichend“ (@W2A-007, @W2A-039) – reine Ableitungen aus `finalsConfig`. */
import { knockoutRoundsForPreset, presetHasPlacementGames } from '../../../core/match/tiebreakDecision';
import type { FinalsPreset, TiebreakerMode, TiebreakerRoundKey } from '../../../types/tournament';

export type RundenRegeln = Partial<Record<TiebreakerRoundKey, TiebreakerMode>>;

/** Was in dieser Runde gilt. Platzierungsspiele folgen ohne eigene Wahl dem Finale. */
export function wirksameRegel(runde: TiebreakerRoundKey, alle: TiebreakerMode, runden: RundenRegeln = {}): TiebreakerMode {
  return runden[runde] ?? (runde === 'placement' ? runden.final ?? alle : alle);
}

/** Die Zeilen eines Finalrunden-Typs, wenn es keinen erzeugbaren Plan gibt. */
export function sichtbareRunden(preset: FinalsPreset): TiebreakerRoundKey[] {
  return [...knockoutRoundsForPreset(preset), ...(presetHasPlacementGames(preset) ? ['placement' as const] : [])];
}

/** Gilt in irgendeiner sichtbaren Runde etwas anderes als in „Alle K.-o.-Spiele“? */
export function hatAbweichung(zeilen: readonly TiebreakerRoundKey[], alle: TiebreakerMode, runden: RundenRegeln = {}): boolean {
  return zeilen.some((runde) => wirksameRegel(runde, alle, runden) !== alle);
}

/**
 * Neue Wahl bei „Alle K.-o.-Spiele“ und zugeklapptem Block (nichts weicht ab): alle sichtbaren Runden folgen ihr, ihr
 * Eintrag entfällt. Einträge für Runden, die es bei diesem Typ nicht gibt, bleiben (@W2A-008).
 */
export function ohneRunden(runden: RundenRegeln | undefined, sichtbar: TiebreakerRoundKey[]): RundenRegeln | undefined {
  const bleibt = Object.entries(runden ?? {}).filter(([runde]) => !sichtbar.includes(runde as TiebreakerRoundKey));
  return bleibt.length > 0 ? Object.fromEntries(bleibt) : undefined;
}
