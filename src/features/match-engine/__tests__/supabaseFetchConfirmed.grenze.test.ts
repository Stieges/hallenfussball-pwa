/**
 * @FU-152 / Review PR #768: eine hängende Anfrage darf das Nachladen eines Spiels nicht dauerhaft blockieren
 * (`MatchEngine.catchUp` teilt die laufende Anfrage). Grenze je Seite: `CLOUD_READ_TIMEOUT_MS`.
 * Echter Weg: `makeFetchConfirmed` + `MatchEngine` + `LocalMatchStore`, nur die Abfragekette ist eine Attrappe.
 */
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ClockSync, LocalMatchStore, MatchEngine } from '../../../core/match/client';
import { CLOUD_READ_TIMEOUT_MESSAGE, CLOUD_READ_TIMEOUT_MS } from '../../../core/repositories/cloudAdoption';
import { makeFetchConfirmed, type MatchEventsQueryClient } from '../supabaseFetchConfirmed';

type Seite = Awaited<ReturnType<ReturnType<ReturnType<ReturnType<ReturnType<ReturnType<ReturnType<ReturnType<MatchEventsQueryClient['from']>['select']>['eq']>['not']>['is']>['gt']>['order']>['limit']>>;

const HAENGT = (): PromiseLike<Seite> => new Promise<Seite>(() => undefined);
const LEER = (): PromiseLike<Seite> => Promise.resolve({ data: [], error: null });

function clientMit(antwort: () => PromiseLike<Seite>): MatchEventsQueryClient {
  return { from: () => ({ select: () => ({ eq: () => ({ not: () => ({ is: () => ({ gt: () => ({ order: () => ({ limit: () => antwort() }) }) }) }) }) }) }) };
}

async function ruhe(): Promise<void> {
  for (let runde = 0; runde < 40; runde += 1) {
    await new Promise<void>((resolve) => setImmediate(resolve));
    await vi.advanceTimersByTimeAsync(0);
  }
}

describe('@FU-152 Nachladen mit Grenze je Anfrage', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    vi.stubGlobal('indexedDB', new IDBFactory());
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('@FU-152 hängende Anfrage: nach 8 s ist der nächste Abgleich möglich und gelingt', async () => {
    let antwort = HAENGT;
    const fetchConfirmed = vi.fn(makeFetchConfirmed(clientMit(() => antwort())));
    const engine = new MatchEngine({
      store: new LocalMatchStore(),
      clock: new ClockSync(() => Promise.resolve(0), () => 0, { get: () => null, set: () => undefined }),
      sender: { start: () => Promise.resolve(), stop: () => undefined },
      fetchConfirmed,
      now: () => 0,
    });
    await engine.start('olli');
    await engine.ensureMatch('spiel-9', { matchId: 'spiel-9', teamAId: 'a', teamBId: 'b' });

    let fertig = false;
    void engine.catchUp('spiel-9').then(() => { fertig = true; });
    await ruhe();
    await vi.advanceTimersByTimeAsync(CLOUD_READ_TIMEOUT_MS - 1);
    await ruhe();
    expect(fertig).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await ruhe();
    expect(fertig).toBe(true);
    expect(engine.status('spiel-9').lastError).toBe(CLOUD_READ_TIMEOUT_MESSAGE);

    antwort = LEER;
    const zweiter = engine.catchUp('spiel-9');
    await ruhe();
    await zweiter;
    expect(fetchConfirmed).toHaveBeenCalledTimes(2);
    expect(engine.status('spiel-9').lastError).toBeNull();
    engine.stop();
  });

  it('@FU-152 Gegenbeispiel: die Grenze gilt je Seite, ein langer Verlauf in mehreren langsamen Seiten kommt ganz an', async () => {
    const zeile = (seq: number) => ({
      id: `e${seq}`, type: 'FOUL', seq, client_time: '2026-01-01T00:00:00Z', recorded_at: '2026-01-01T00:00:00Z', clock_ms: null,
      section: null, team_id: null, target_event_id: null, payload: {}, event_format: 1, review_state: null,
    });
    const seiten = [Array.from({ length: 500 }, (_, i) => zeile(i + 1)), [zeile(501)]];
    const client = clientMit(() => new Promise<Seite>((resolve) => {
      setTimeout(() => resolve({ data: (seiten.shift() ?? []) as Seite['data'], error: null }), 6000);
    }));
    const geladen = makeFetchConfirmed(client)('spiel-9', 0);
    await ruhe();
    await vi.advanceTimersByTimeAsync(6000);
    await ruhe();
    await vi.advanceTimersByTimeAsync(6000);
    await expect(geladen).resolves.toMatchObject({ newWatermark: 501 });
  });
});
