/**
 * @FU-152 / Review PR #768 (V7): bricht das erste Laden an der Lese-Grenze ab, wiederholt es sich selbst, bis es gelingt
 * oder die Ansicht verlassen wird -- sonst bliebe ein laufendes Spiel bei stehendem Realtime-Kanal ohne seine Einträge.
 * Echte `MatchEngine` + `LocalMatchStore`; nur die Server-Antworten sind Attrappen, mit der Grenze aus `makeFetchConfirmed`.
 */
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';

const aktiv = vi.hoisted((): { context: unknown } => ({ context: null }));
vi.mock('../../features/match-engine/useMatchEngineContext', () => ({ useMatchEngineContextOptional: () => aktiv.context }));
vi.mock('../../features/match-engine/fetchEngineMatchIds', () => ({ fetchEngineMatchIds: () => Promise.resolve(new Set(['spiel-9'])) }));
vi.mock('../../lib/supabase', () => ({ isSupabaseConfigured: true, supabase: {} }));

import type { EngineEvent } from '../../core/match';
import { RULES } from '../../core/match/client/__tests__/fixtures';
import { withCloudReadTimeout } from '../../core/repositories/cloudAdoption';
import { NOW, SPIEL_9, SV_SUED, makeScheduleEngine, scheduleTournament, type ScheduleEngine } from '../../test/scheduleEngineHarness';
import { useEngineMatches } from '../useEngineMatches';

type Nachlesen = Awaited<ReturnType<ScheduleEngine['fetchConfirmed']>>;

const eintraege: EngineEvent[] = [
  { id: 'start', type: 'MATCH_START', actor: 'helper', at: NOW - 120_000, section: 1, clockMs: 0, teamId: null, payload: { rules: RULES } },
  { id: 'tor', type: 'GOAL', actor: 'helper', at: NOW - 60_000, section: 1, clockMs: 60_000, teamId: SV_SUED, payload: {} },
];
const antwort = (): Nachlesen => ({ events: eintraege.map((event, i) => ({ ...event, seq: i + 1 })), newWatermark: eintraege.length });
const nach = (ms: number): Promise<Nachlesen> => new Promise((resolve) => { setTimeout(() => resolve(antwort()), ms); });
const keineAntwort = (): Promise<Nachlesen> => withCloudReadTimeout(new Promise<Nachlesen>(() => undefined));
const turnier = scheduleTournament({});
const lokal = new Map();

async function vergehen(ms: number): Promise<void> {
  await act(async () => {
    const ruhe = async () => {
      for (let runde = 0; runde < 40; runde += 1) {
        await new Promise<void>((resolve) => setImmediate(resolve));
        await vi.advanceTimersByTimeAsync(0);
      }
    };
    await ruhe();
    for (let rest = ms; rest > 0; rest -= 500) {
      await vi.advanceTimersByTimeAsync(Math.min(500, rest));
      await ruhe();
    }
  });
}

describe('@FU-152 erstes Laden nach einem Zeitabbruch', () => {
  let h: ScheduleEngine;

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    vi.stubGlobal('indexedDB', new IDBFactory());
    h = await makeScheduleEngine();
    aktiv.context = h.value;
  });
  afterEach(() => {
    h.engine.stop();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const tore = (matches: ReturnType<typeof useEngineMatches>['liveMatches']) => matches.get(SPIEL_9)?.homeScore ?? 0;

  it('@FU-152 erste Antwort erst nach 9 s, die zweite schnell: das laufende Spiel zeigt seine Einträge ohne Zutun', async () => {
    h.fetchConfirmed.mockImplementation(() => Promise.resolve(antwort()));
    h.fetchConfirmed.mockImplementationOnce(() => withCloudReadTimeout(nach(9000)));
    const { result } = renderHook(() => useEngineMatches(turnier, true, lokal));
    await vergehen(8500);
    expect(result.current.engineBereit).toBe(true); // die Ansicht wartet nicht auf die Wiederholung
    expect(tore(result.current.liveMatches)).toBe(0);
    await vergehen(6000);
    expect(tore(result.current.liveMatches)).toBe(1);
    expect(h.fetchConfirmed).toHaveBeenCalledTimes(2);
    await vergehen(30_000);
    expect(h.fetchConfirmed).toHaveBeenCalledTimes(2);
  });

  it('@FU-152 bleibt die Antwort aus: eine Anfrage zur Zeit mit Pause, nach Verlassen der Ansicht keine mehr', async () => {
    h.fetchConfirmed.mockImplementation(keineAntwort);
    const { unmount } = renderHook(() => useEngineMatches(turnier, true, lokal));
    await vergehen(12_000);
    expect(h.fetchConfirmed).toHaveBeenCalledTimes(1); // 8 s Anfrage + 5 s Pause
    await vergehen(2000);
    expect(h.fetchConfirmed).toHaveBeenCalledTimes(2);
    await vergehen(13_000);
    expect(h.fetchConfirmed).toHaveBeenCalledTimes(3);
    unmount();
    await vergehen(60_000);
    expect(h.fetchConfirmed).toHaveBeenCalledTimes(3);
  });

  it('@FU-152 Gegenbeispiel: ein anderer Fehler wird nicht wiederholt', async () => {
    h.fetchConfirmed.mockImplementation(() => Promise.reject(new Error('match_events: kaputt')));
    renderHook(() => useEngineMatches(turnier, true, lokal));
    await vergehen(60_000);
    expect(h.fetchConfirmed).toHaveBeenCalledTimes(1);
  });
});
