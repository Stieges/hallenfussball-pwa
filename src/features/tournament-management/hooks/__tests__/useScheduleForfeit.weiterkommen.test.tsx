/**
 * Nach gespeichertem „beide nicht angetreten“ in der Finalrunde fragt die App gleich, wer weiterkommt (hf-pt8f, @TM-062,
 * @TM-240); in der Gruppenphase und bei nur einem fehlenden Team nicht. Der lange Satz „gilt als entschieden“ bleibt der
 * Gruppenphase.
 */
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { createElement, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';

vi.mock('../../../../hooks/useActorRole', () => ({ useActorRole: () => 'leitung' }));

import { MatchAdvancementContext, type MatchAdvancement } from '../../../../components/schedule/matchAdvancementContext';
import { MatchEngineContext } from '../../../match-engine/matchEngineContextInstance';
import { HALBFINALE_1, HF1_ID, SPIEL_7, makeScheduleEngine, scheduleTournament, settle, type ScheduleEngine } from '../../../../test/scheduleEngineHarness';
import { useScheduleForfeit } from '../useScheduleForfeit';

describe('useScheduleForfeit: Sprung zum Weiterkommen', () => {
  let h: ScheduleEngine;
  const open = vi.fn<MatchAdvancement['open']>();
  beforeEach(async () => {
    open.mockReset();
    vi.stubGlobal('indexedDB', new IDBFactory());
    h = await makeScheduleEngine();
  });
  afterEach(() => { h.engine.stop(); vi.unstubAllGlobals(); });

  const wrapper = ({ children }: { children: ReactNode }) => createElement(MatchEngineContext.Provider, { value: h.value },
    createElement(MatchAdvancementContext.Provider, { value: { open, stateOf: () => undefined, leadDecided: () => false } }, children));

  async function werten(matchId: string, answer: string, finalType?: 'final') {
    const tournament = scheduleTournament({ [HALBFINALE_1]: { id: HF1_ID, ...(finalType ? { finalType } : {}) } });
    const view = renderHook(() => useScheduleForfeit({ tournament, showWarning: vi.fn() }), { wrapper });
    let done: Promise<boolean> = Promise.resolve(false);
    await act(async () => {
      done = view.result.current.markForfeit(matchId);
      for (let i = 0; i < 100 && !view.result.current.prompt; i++) { await settle(1); }
    });
    const prompt = view.result.current.prompt;
    await act(async () => { view.result.current.answerPrompt(answer); expect(await done).toBe(true); await settle(); });
    return prompt;
  }

  it('Halbfinale, „beide“ → Dialog für dieses Spiel; die Rückfrage kündigt das Festlegen an', async () => {
    const prompt = await werten(HF1_ID, 'both');
    expect(open).toHaveBeenCalledExactlyOnceWith(HF1_ID);
    expect(prompt).toMatchObject({ finals: 'advance' });
  });

  it('Finale bzw. Platzierungsspiel → Aufgabe „Plätze“', async () => {
    expect(await werten(HF1_ID, 'both', 'final')).toMatchObject({ finals: 'places' });
  });

  it('nur ein Team fehlt → nichts', async () => {
    await werten(HF1_ID, 'A');
    expect(open).not.toHaveBeenCalled();
  });

  it('Gruppenphase, „beide“ → nichts, der bisherige Satz bleibt', async () => {
    const prompt = await werten(SPIEL_7, 'both');
    expect(open).not.toHaveBeenCalled();
    expect(prompt).not.toHaveProperty('finals');
  });
});
