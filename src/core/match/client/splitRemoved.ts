/**
 * Trennt die Ereignisse eines Spiels in die zählenden und die durch Korrektur entfallenen Tore (hf-9ld9, @EK-011). Die
 * entfallenen tragen eine Kennzeichnung und stehen nur in den Protokoll-Listen. Rein, ohne React.
 */
import { removedGoalIds, type MatchState } from '../';
import type { RuntimeMatchEvent } from '../../../types/tournament';

export function splitRemoved<E extends RuntimeMatchEvent>(state: MatchState, all: E[]): { events: E[]; removed: E[] } {
  const ids = removedGoalIds(state);
  if (ids.size === 0) {
    return { events: all, removed: [] };
  }
  return {
    events: all.filter((event) => !ids.has(event.id.toLowerCase())),
    removed: all.filter((event) => ids.has(event.id.toLowerCase())).map((event) => ({ ...event, removedByCorrection: true as const, incomplete: false })),
  };
}
