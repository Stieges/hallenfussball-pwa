/**
 * @AP-045 Der Hinweis „Spiel wieder offen – Halle informieren“ steht genau 10 Sekunden nach einem angenommenen „Spiel fortsetzen“ (`ZEIT.hinweisWiederOffen`), am Spiel,
 * nicht am Cockpit. Ebene `[App]` (Hook mit Merker; die Anzeige mit und ohne Lautsprecher steht in LiveCockpit.fortsetzen.handAbpfiff.test.tsx).
 */
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { merkeWiederOffen, vergesseWiederOffen } from '../../model/wiederOffenMerker';
import { useWiederOffenHinweis } from '../useWiederOffenHinweis';

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(1_790_000_000_000); vergesseWiederOffen(); });
afterEach(() => { vi.useRealTimers(); });

describe('@AP-045 Hinweis „Spiel wieder offen“ (10 Sekunden)', () => {
  it('[App] @AP-045 Nach dem angenommenen „Spiel fortsetzen“ steht der Hinweis 10 Sekunden lang und dann nicht mehr', () => {
    const { result } = renderHook(() => useWiederOffenHinweis('spiel-11'));
    expect(result.current).toBe(false);
    act(() => { merkeWiederOffen('spiel-11', Date.now()); });
    expect(result.current).toBe(true);
    act(() => { vi.advanceTimersByTime(9_900); });
    expect(result.current).toBe(true);
    act(() => { vi.advanceTimersByTime(200); });
    expect(result.current).toBe(false);
  });

  it('[App] @AP-045 Zusatz: der Hinweis gehört dem fortgesetzten Spiel, ein anderes Spiel zeigt ihn nicht', () => {
    const { result } = renderHook(() => useWiederOffenHinweis('spiel-12'));
    act(() => { merkeWiederOffen('spiel-11', Date.now()); });
    expect(result.current).toBe(false);
  });
});
