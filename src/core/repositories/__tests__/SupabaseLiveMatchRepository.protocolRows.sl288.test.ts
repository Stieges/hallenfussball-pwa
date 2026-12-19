/**
 * @SL-288 (Befund C-PROTOKOLL-SPIELPLAN-ROH) [Repository]: „Protokoll ansehen“ holt die Ereignis-Zeilen EINES Spiels gezielt (`getProtocolRows`) –
 * auch eines beendeten, dessen `live_state` der Server auf NULL gesetzt hat. Gegenbeispiel: `getAll` (Monitor, Zuschauer, Cockpit, Spielplan-Abo)
 * bleibt unverändert: gleiche Abfrage (nur laufende/pausierte oder mit live_state), beendete Spiele kommen nicht dauerhaft in den Live-Speicher.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const hoisted = vi.hoisted(() => {
  const log: Array<{ table: string; ops: Array<[string, unknown[]]> }> = [];
  let result: { data: unknown; error: unknown } = { data: [], error: null };
  const make = (table: string) => {
    const entry = { table, ops: [] as Array<[string, unknown[]]> };
    log.push(entry);
    const b: Record<string, unknown> = {};
    for (const op of ['select', 'eq', 'in', 'or', 'order']) {
      b[op] = (...args: unknown[]) => { entry.ops.push([op, args]); return b; };
    }
    b.then = (resolve: (v: unknown) => void) => resolve(result);
    return b;
  };
  return { log, setResult: (r: typeof result) => { result = r; }, supabaseMock: { from: vi.fn((t: string) => make(t)), channel: vi.fn(), removeChannel: vi.fn() } };
});
vi.mock('../../../lib/supabase', () => ({ supabase: hoisted.supabaseMock, isSupabaseConfigured: true }));
vi.mock('../../../lib/sentry', () => ({ captureFeatureError: vi.fn() }));

import { SupabaseLiveMatchRepository } from '../SupabaseLiveMatchRepository';

beforeEach(() => { hoisted.log.length = 0; hoisted.setResult({ data: [], error: null }); });

describe('@SL-288 [Repository] getProtocolRows / getAll', () => {
  it('@SL-288 Dann-Zeilen 1–3 (Voraussetzung): ein beendetes Spiel wird gezielt über seine match_id geladen, ohne Filter auf live_state oder Status', async () => {
    hoisted.setResult({ data: [{ id: 'e1' }], error: null });
    const rows = await new SupabaseLiveMatchRepository().getProtocolRows('m1');
    expect(rows).toEqual([{ id: 'e1' }]);
    expect(hoisted.log).toHaveLength(1);
    expect(hoisted.log[0].table).toBe('match_events');
    expect(hoisted.log[0].ops).toEqual(expect.arrayContaining([['eq', ['match_id', 'm1']]]));
  });

  it('@SL-288 ohne Netz: ein Lesefehler wird geworfen, nie als leere Liste gemeldet', async () => {
    hoisted.setResult({ data: null, error: { message: 'Failed to fetch' } });
    await expect(new SupabaseLiveMatchRepository().getProtocolRows('m1')).rejects.toThrow();
  });

  it('@SL-288 Gegenbeispiel getAll (Monitor/Zuschauer/Cockpit): unveränderte Abfrage nur laufender/pausierter oder initialisierter Spiele – kein Abruf beendeter Spiele', async () => {
    hoisted.setResult({ data: [], error: null });
    await new SupabaseLiveMatchRepository().getAll('t1');
    const matchQuery = hoisted.log.find((q) => q.table === 'matches');
    expect(matchQuery?.ops).toEqual(expect.arrayContaining([['or', ['match_status.in.(running,paused),live_state.not.is.null']]]));
    expect(hoisted.log.some((q) => q.table === 'match_events')).toBe(false);
  });
});
