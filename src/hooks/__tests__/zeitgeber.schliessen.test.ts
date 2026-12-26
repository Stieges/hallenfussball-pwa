/**
 * @vitest-environment jsdom
 * C-WIZARD-TIMER-NACH-UNMOUNT: useShake und useLongPress lassen beim Schließen keinen Zeitgeber offen.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type React from 'react';
import { useShake } from '../useShake';
import { useLongPress } from '../useLongPress';

beforeEach(() => {
  vi.useFakeTimers();
  window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });
});
afterEach(() => { vi.useRealTimers(); });

describe('Schließen: kein Zeitgeber mehr offen', () => {
  it('useShake', () => {
    const { result, unmount } = renderHook(() => useShake());
    act(() => { result.current.shake(); });
    expect(vi.getTimerCount()).toBe(1);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('useLongPress (noch gedrückt)', () => {
    const { result, unmount } = renderHook(() => useLongPress({ onLongPress: vi.fn() }));
    act(() => { result.current.handlers.onMouseDown({ clientX: 0, clientY: 0 } as unknown as React.MouseEvent); });
    expect(vi.getTimerCount()).toBe(1);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
