/**
 * @FU-153: Kommt das Netz zurück, lädt die App das laufende Spiel zuerst nach, danach die übrigen ohne Pause. Bricht das laufende
 * immer wieder ab, werden die übrigen trotzdem geladen. Echte `MatchEngine` + `LocalMatchStore`; nur die Server-Antworten sind
 * Attrappen. Drei Spiele, das laufende steht an letzter Stelle im Spielplan.
 */
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';

const aktiv = vi.hoisted((): { context: unknown } => ({ context: null }));
vi.mock('../../features/match-engine/useMatchEngineContext', () => ({ useMatchEngineContextOptional: () => aktiv.context }));
vi.mock('../../features/match-engine/fetchEngineMatchIds', () => ({ fetchEngineMatchIds: () => Promise.resolve(new Set(['spiel-7', 'spiel-9', 'halbfinale-1'])) }));
vi.mock('../../lib/supabase', () => ({ isSupabaseConfigured: true, supabase: {} }));

import { withCloudReadTimeout } from '../../core/repositories/cloudAdoption';
import { HALBFINALE_1, SPIEL_7, SPIEL_9, makeScheduleEngine, scheduleTournament, type ScheduleEngine } from '../../test/scheduleEngineHarness';
import { useEngineMatches } from '../useEngineMatches';

type Nachlesen = Awaited<ReturnType<ScheduleEngine['fetchConfirmed']>>;

const antwort = (): Promise<Nachlesen> => Promise.resolve({ events: [], newWatermark: 0 });
const keineAntwort = (): Promise<Nachlesen> => withCloudReadTimeout(new Promise<Nachlesen>(() => undefined));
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

describe('@FU-153 Nachladen: das laufende Spiel zuerst', () => {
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

  /** Die drei ersten Anfragen (beim Öffnen, gleichzeitig) bleiben ohne Antwort; danach antwortet `dann` je Spiel. */
  function serverAntwortetDann(dann: (spiel: string) => Promise<Nachlesen>): { nachgeladen: string[]; gleichzeitig: () => number } {
    const nachgeladen: string[] = [];
    let anfragen = 0;
    let offen = 0;
    let hoechstens = 0;
    h.fetchConfirmed.mockImplementation((spiel: string) => {
      anfragen += 1;
      if (anfragen <= 3) {
        return keineAntwort();
      }
      nachgeladen.push(spiel);
      offen += 1;
      hoechstens = Math.max(hoechstens, offen);
      return dann(spiel).finally(() => { offen -= 1; });
    });
    return { nachgeladen, gleichzeitig: () => hoechstens };
  }
  const turnier = (status: 'running' | 'paused' | 'scheduled') => scheduleTournament({ [HALBFINALE_1]: { matchStatus: status } });
  const oeffne = (status: 'running' | 'paused' | 'scheduled') => {
    const t = turnier(status);
    return renderHook(() => useEngineMatches(t, true, lokal));
  };

  it.each(['running', 'paused'] as const)('@FU-153 das Spiel (%s) an letzter Stelle wird zuerst geladen, die übrigen danach ohne Pause', async (status) => {
    const server = serverAntwortetDann(antwort);
    oeffne(status);
    await vergehen(12_500);
    expect(server.nachgeladen).toEqual([]); // 8 s Anfrage + 5 s Pause
    await vergehen(1000);
    expect(server.nachgeladen).toEqual([HALBFINALE_1, SPIEL_7, SPIEL_9]);
    expect(server.gleichzeitig()).toBe(1);
  });

  it('@FU-153 Gegenbeispiel: läuft kein Spiel, bleibt die Reihenfolge des Spielplans', async () => {
    const server = serverAntwortetDann(antwort);
    oeffne('scheduled');
    await vergehen(13_500);
    expect(server.nachgeladen).toEqual([SPIEL_7, SPIEL_9, HALBFINALE_1]);
  });

  it('@FU-153 bricht das laufende immer wieder ab, werden die übrigen trotzdem geladen; es wird weiter versucht', async () => {
    const server = serverAntwortetDann((spiel) => (spiel === HALBFINALE_1 ? keineAntwort() : antwort()));
    oeffne('running');
    await vergehen(27_000);
    expect(server.nachgeladen.slice(0, 3)).toEqual([HALBFINALE_1, SPIEL_7, SPIEL_9]);
    await vergehen(30_000);
    expect(server.nachgeladen.filter((s) => s === HALBFINALE_1).length).toBeGreaterThan(2);
    expect(server.nachgeladen.filter((s) => s !== HALBFINALE_1)).toEqual([SPIEL_7, SPIEL_9]);
    expect(server.gleichzeitig()).toBe(1);
  });

  it('@FU-153 ein anderer Fehler hebt die Pause nicht auf', async () => {
    const server = serverAntwortetDann((spiel) => (spiel === HALBFINALE_1 ? Promise.reject(new Error('match_events: kaputt')) : antwort()));
    oeffne('running');
    await vergehen(13_500);
    expect(server.nachgeladen).toEqual([HALBFINALE_1]);
    await vergehen(5000);
    expect(server.nachgeladen).toEqual([HALBFINALE_1, SPIEL_7, SPIEL_9]);
    expect(server.gleichzeitig()).toBe(1);
  });
});
