/**
 * @TM-167 (Record `2026-10-01_turniermodi`): Bleibt die Prüfung am Server ohne Erfolg, versucht das Gerät es erneut --
 * mit wachsendem Abstand bis höchstens 60 s, ohne dass ein geplanter Versuch verloren geht oder nach dem Verlassen
 * weiterläuft. Echter Store/Engine/Sender; die Prüfung am Server ist als Funktion gestellt.
 */
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { createElement, type ReactNode } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';

const kv = vi.hoisted(() => new Map<string, string>());
vi.mock('../../core/utils/safeStorage', () => ({
  safeLocalStorage: {
    getItem: (key: string) => kv.get(key) ?? null,
    setItem: (key: string, value: string) => { kv.set(key, value); },
    removeItem: (key: string) => { kv.delete(key); },
    getIsAvailable: () => true,
  },
}));

import { MatchCommands } from '../../core/match/client';
import { MatchEngineContext, type MatchEngineContextValue } from '../../features/match-engine/matchEngineContextInstance';
import { GAST, HALBFINALE_1, HEIM, HF1_ID, finaleAusHalbfinale1, makeScheduleEngine, scheduleTournament, settle, type ScheduleEngine } from '../../test/scheduleEngineHarness';
import type { Tournament } from '../../types/tournament';
import { enqueueKo, readKoQueue } from '../koResolutionQueue';
import { useKoResolutionAfterAck } from '../useKoResolutionAfterAck';

const CTX_HF1 = { matchId: HF1_ID, teamAId: HEIM, teamBId: GAST };
const nichts = (): void => undefined;

describe('useKoResolutionAfterAck: neue Versuche der Prüfung am Server (@TM-167)', () => {
  let h: ScheduleEngine;
  let context: MatchEngineContextValue;
  let turnier: Tournament;
  const fill = vi.fn<() => Promise<void>>();

  beforeEach(async () => {
    kv.clear();
    vi.stubGlobal('indexedDB', new IDBFactory());
    h = await makeScheduleEngine();
    context = h.value;
    turnier = scheduleTournament({ [HALBFINALE_1]: { id: HF1_ID } }, [finaleAusHalbfinale1()]);
    await h.engine.ensureMatch(HF1_ID, CTX_HF1, 'T');
    const commands = new MatchCommands({ engine: h.engine, store: h.store, sender: h.sender, accountId: h.value.accountId });
    const eventId = await commands.enterResult(HF1_ID, CTX_HF1, 'leitung', { [HEIM]: 3, [GAST]: 1 }, undefined, false);
    if (eventId) { enqueueKo(h.value.accountId, 'T', { eventId, matchId: HF1_ID }); }
    await settle();
    fill.mockReset();
    fill.mockRejectedValue(new TypeError('Failed to fetch'));
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  });
  afterEach(() => {
    vi.useRealTimers();
    h.engine.stop();
    vi.unstubAllGlobals();
  });

  /** Lässt IndexedDB und Versprechen zu Ende laufen; die Uhr steht. */
  async function ausfuehren(): Promise<void> {
    for (let i = 0; i < 30; i++) { await new Promise<void>((resolve) => setImmediate(resolve)); }
  }
  async function vorstellen(ms: number): Promise<void> {
    await act(async () => { await vi.advanceTimersByTimeAsync(ms); await ausfuehren(); });
  }

  async function einhaengen() {
    const wrapper = ({ children }: { children: ReactNode }) => createElement(MatchEngineContext.Provider, { value: context }, children);
    const hook = renderHook(({ t }: { t: Tournament }) => useKoResolutionAfterAck(t, nichts, fill), { wrapper, initialProps: { t: turnier } });
    await act(async () => { await ausfuehren(); });
    return hook;
  }

  it('wachsende Abstände 5, 10, 20, 40 s, danach höchstens alle 60 s', async () => {
    await einhaengen();
    expect(fill).toHaveBeenCalledTimes(1);
    for (const [index, abstand] of [5_000, 10_000, 20_000, 40_000, 60_000, 60_000].entries()) {
      await vorstellen(abstand - 1);
      expect(fill).toHaveBeenCalledTimes(index + 1);
      await vorstellen(1);
      expect(fill).toHaveBeenCalledTimes(index + 2);
    }
  });

  it('beim Verlassen läuft kein Versuch weiter, die Vormerkung bleibt', async () => {
    const hook = await einhaengen();
    hook.unmount();

    await vorstellen(300_000);

    expect(fill).toHaveBeenCalledTimes(1);
    expect(readKoQueue(h.value.accountId, 'T')).toHaveLength(1);
  });

  it('Turnierwechsel während eines Fehlers: kein Versuch fürs alte Turnier; zurück wird sofort wieder geprüft', async () => {
    const hook = await einhaengen();

    hook.rerender({ t: { ...turnier, id: 'U' } });
    await vorstellen(300_000);
    expect(fill).toHaveBeenCalledTimes(1);

    fill.mockResolvedValue(undefined);
    hook.rerender({ t: turnier });
    await act(async () => { await ausfuehren(); });
    expect(fill).toHaveBeenCalledTimes(2);
    expect(readKoQueue(h.value.accountId, 'T')).toEqual([]);
  });

  it('startet der Hook neu, ohne danach noch einmal zu rendern, findet der geplante Versuch trotzdem statt', async () => {
    const hook = await einhaengen();

    context = { ...h.value };
    hook.rerender({ t: turnier });
    await act(async () => { await ausfuehren(); });
    expect(fill).toHaveBeenCalledTimes(2);

    await vorstellen(5_000);
    expect(fill).toHaveBeenCalledTimes(3);
  });

  it('wird die Uhr des Geräts zurückgestellt, fällt der geplante Versuch nicht aus', async () => {
    await einhaengen();

    vi.setSystemTime(Date.now() - 3_600_000);
    await vorstellen(5_000);

    expect(fill).toHaveBeenCalledTimes(2);
  });
});
