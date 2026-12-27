/**
 * @vitest-environment jsdom
 * C-WIZARD-TIMER-NACH-UNMOUNT (plattform, Testabdeckung): Der 3-Sekunden-Zeitgeber der Online-Erkennung wird beim
 * Schließen und bei „offline“ abgeräumt; ein erneutes „online“ setzt die 3 Sekunden neu.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useOnlineStatus } from '../useOnlineStatus';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

const online = () => act(() => { window.dispatchEvent(new Event('online')); });
const offline = () => act(() => { window.dispatchEvent(new Event('offline')); });
const warte = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });

describe('useOnlineStatus: Zeitgeber', () => {
  it('nach „online“ geschlossen bleibt kein Zeitgeber offen', () => {
    const { unmount } = renderHook(() => useOnlineStatus());
    online();
    expect(vi.getTimerCount()).toBe(1);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('„offline“ bricht den Zeitgeber ab', () => {
    const { result } = renderHook(() => useOnlineStatus());
    online();
    offline();
    expect(vi.getTimerCount()).toBe(0);
    expect(result.current).toEqual({ isOnline: false, wasOffline: false });
  });

  it('nach erneutem „online“ steht der Hinweis volle 3 Sekunden', () => {
    const { result } = renderHook(() => useOnlineStatus());
    online();
    warte(2000);
    offline();
    online();
    warte(2999);
    expect(result.current.wasOffline).toBe(true);
    warte(1);
    expect(result.current.wasOffline).toBe(false);
  });
});
