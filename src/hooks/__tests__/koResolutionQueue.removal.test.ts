/**
 * Austragen aus der Warteliste hat einen eigenen Kanal (hf-pt8f, PR 4 Teil B): Wer auf „verarbeitet“ wartet (Dialog
 * „Weiterkommen festlegen“, @TM-231), erfährt es; der Kanal fürs Vormerken stößt dadurch keine zusätzlichen Läufe an.
 */
import { describe, expect, it, vi } from 'vitest';
import { enqueueKo, removeFromKoQueue, subscribeKoQueue, subscribeKoQueueRemoved } from '../koResolutionQueue';

const entry = { eventId: 'e-removal-1', matchId: 'hf1' };

describe('koResolutionQueue: Signal beim Austragen', () => {
  it('meldet das Austragen mit dem Turnier – nicht über den Kanal fürs Vormerken', () => {
    const added = vi.fn();
    const removed = vi.fn();
    const stopAdded = subscribeKoQueue(added);
    const stopRemoved = subscribeKoQueueRemoved(removed);
    enqueueKo('guest', 'T-removal', entry);
    expect(added).toHaveBeenCalledTimes(1);
    expect(removed).not.toHaveBeenCalled();

    removeFromKoQueue('guest', 'T-removal', new Set([entry.eventId]));

    expect(removed).toHaveBeenCalledExactlyOnceWith('T-removal');
    expect(added).toHaveBeenCalledTimes(1);
    stopAdded();
    stopRemoved();
  });

  it('nichts auszutragen oder abgemeldet → keine Meldung', () => {
    const removed = vi.fn();
    const stop = subscribeKoQueueRemoved(removed);
    removeFromKoQueue('guest', 'T-removal', new Set());
    expect(removed).not.toHaveBeenCalled();
    stop();
    removeFromKoQueue('guest', 'T-removal', new Set(['e-removal-2']));
    expect(removed).not.toHaveBeenCalled();
  });
});
