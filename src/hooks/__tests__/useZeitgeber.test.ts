/**
 * @vitest-environment jsdom
 * C-WIZARD-TIMER-NACH-UNMOUNT (plattform, Testabdeckung): Zeitgeber, die nach dem Schließen noch Zustand setzen, ließen
 * die CI mit „window is not defined“ scheitern. Der gemeinsame Zeitgeber räumt beim Schließen auf.
 */
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useZeitgeber } from '../useZeitgeber';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe('useZeitgeber', () => {
  it('führt die Aktion nach der Dauer aus', () => {
    const aktion = vi.fn();
    const { result } = renderHook(() => useZeitgeber());
    act(() => { result.current(aktion, 2000); });
    act(() => { vi.advanceTimersByTime(1999); });
    expect(aktion).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(1); });
    expect(aktion).toHaveBeenCalledTimes(1);
  });

  it('Schließen löscht den offenen Zeitgeber', () => {
    const aktion = vi.fn();
    const { result, unmount } = renderHook(() => useZeitgeber());
    act(() => { result.current(aktion, 2000); });
    unmount();
    expect(vi.getTimerCount()).toBe(0);
    expect(aktion).not.toHaveBeenCalled();
  });

  it('erneutes Auslösen ersetzt den alten Zeitgeber und startet neu', () => {
    const erste = vi.fn();
    const zweite = vi.fn();
    const { result } = renderHook(() => useZeitgeber());
    act(() => { result.current(erste, 2000); });
    act(() => { vi.advanceTimersByTime(1500); });
    act(() => { result.current(zweite, 2000); });
    act(() => { vi.advanceTimersByTime(1500); });
    expect(zweite).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(500); });
    expect(erste).not.toHaveBeenCalled();
    expect(zweite).toHaveBeenCalledTimes(1);
  });

  it('nach dem Schließen ausgelöst (Antwort kam später) entsteht kein Zeitgeber', () => {
    const { result, unmount } = renderHook(() => useZeitgeber());
    unmount();
    result.current(vi.fn(), 2000);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('„abbrechen“ löscht den offenen Zeitgeber, danach lässt sich neu auslösen', () => {
    const aktion = vi.fn();
    const { result } = renderHook(() => useZeitgeber());
    act(() => { result.current(aktion, 2000); result.current.abbrechen(); });
    expect(vi.getTimerCount()).toBe(0);
    act(() => { result.current(aktion, 2000); vi.advanceTimersByTime(2000); });
    expect(aktion).toHaveBeenCalledTimes(1);
  });

  it('im StrictMode (doppelt eingehängt) läuft die Aktion', () => {
    const aktion = vi.fn();
    const { result } = renderHook(() => useZeitgeber(), { wrapper: StrictMode });
    act(() => { result.current(aktion, 2000); vi.advanceTimersByTime(2000); });
    expect(aktion).toHaveBeenCalledTimes(1);
  });

  it('zwei Zeitgeber laufen unabhängig', () => {
    const erste = vi.fn();
    const zweite = vi.fn();
    const { result } = renderHook(() => [useZeitgeber(), useZeitgeber()] as const);
    act(() => { result.current[0](erste, 2000); result.current[1](zweite, 2000); });
    act(() => { vi.advanceTimersByTime(2000); });
    expect(erste).toHaveBeenCalledTimes(1);
    expect(zweite).toHaveBeenCalledTimes(1);
  });
});
