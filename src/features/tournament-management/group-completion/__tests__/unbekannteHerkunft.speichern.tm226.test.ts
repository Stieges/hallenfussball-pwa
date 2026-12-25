/**
 * @TM-226 „Eine ältere App-Fassung verändert und verschluckt nichts, was eine neuere geschrieben hat“ – der Weg über das Repository:
 * lokal speichern und laden, dann volles Speichern (`save_tournament`) und Verlauf lesen.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const hoisted = vi.hoisted(() => {
  /** Kette, die jeden Aufruf annimmt und beim Warten das Ergebnis liefert. */
  function kette(ergebnis: unknown): unknown {
    const p: unknown = new Proxy(function () { /* Aufruf */ }, {
      get: (_t, prop) => (prop === 'then' ? (res: (v: unknown) => unknown) => res(ergebnis) : p),
      apply: () => p,
    });
    return p;
  }
  const rpcMock = vi.fn();
  const lesen = { matches: [] as unknown[], teams: [] as unknown[] };
  const supabase = {
    from: (table: string) => kette({ data: table === 'matches' ? lesen.matches : table === 'teams' ? lesen.teams : [], error: null }),
    rpc: rpcMock,
    auth: { getUser: () => Promise.resolve({ data: { user: { id: 'user-1' } } }) },
  };
  return { rpcMock, lesen, supabase, raw: new Map<string, unknown>() };
});

vi.mock('../../../../lib/supabase', () => ({ supabase: hoisted.supabase, isSupabaseConfigured: true }));
vi.mock('../../../../lib/sentry', () => ({ captureFeatureError: vi.fn() }));
vi.mock('../../../../core/storage/StorageFactory', () => ({
  createStorage: () => Promise.resolve({
    get: (key: string) => Promise.resolve(hoisted.raw.get(key)),
    set: (key: string, value: unknown) => { hoisted.raw.set(key, JSON.parse(JSON.stringify(value)) as unknown); return Promise.resolve(); },
  }),
}));

import { LocalStorageRepository } from '../../../../core/repositories/LocalStorageRepository';
import { SupabaseRepository } from '../../../../core/repositories/SupabaseRepository';
import { resetReportedOnceForTest } from '../../../../core/repositories/reportOnce';
import { resetBracketLogReporting } from '../../../../core/repositories/bracketLogCloud';
import { lastGroupLog } from '../completionLog';
import { MATCH_2, TEAM_A, TEAM_B, turnierMitVersion } from '../../../../core/repositories/__tests__/saveEinSchrittHelfer';
import { ZUKUNFT_RAW, zukunftsQuelle } from '../../../../test/unbekannteHerkunftFixtures';
import type { Tournament } from '../../../../core/models/types';
import { pendingSlot } from '../../../../core/models/matchSlot';

const { rpcMock, lesen, raw } = hoisted;

function turnierMitZukunft(): Tournament {
  const t = turnierMitVersion(7);
  return {
    ...t,
    matches: t.matches.map((m) => (m.id === MATCH_2 ? { ...m, slotB: pendingSlot(zukunftsQuelle()), originB: zukunftsQuelle() } : m)),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  raw.clear();
  resetReportedOnceForTest();
  resetBracketLogReporting();
  lesen.teams = [{ id: TEAM_A, name: 'FC Nord' }, { id: TEAM_B, name: 'SV Süd' }];
  lesen.matches = turnierMitVersion(7).matches.map((m, i) => ({ id: m.id, match_status: 'scheduled', match_number: i + 1 }));
});

describe('@TM-226 über das Repository: lokal speichern, laden, voll speichern', () => {
  it('@TM-226 die unbekannte Herkunft bleibt lokal erhalten und geht unverändert auf den Server, die Seite bleibt offen', async () => {
    const lokal = new LocalStorageRepository();
    await lokal.save(turnierMitZukunft());
    const geladen = await lokal.get('tournament-1');
    expect(geladen?.matches.find((m) => m.id === MATCH_2)?.slotB).toEqual(pendingSlot(zukunftsQuelle()));

    rpcMock.mockResolvedValue({ data: { status: 'ok', version: 9 }, error: null });
    await new SupabaseRepository().save(geladen!);

    const args = rpcMock.mock.calls.at(-1)?.[1] as { p_matches_schedule: Array<Record<string, unknown>> };
    const zeile = args.p_matches_schedule.find((r) => r.id === MATCH_2);
    expect(zeile?.slot_b_source).toEqual(ZUKUNFT_RAW);
    expect(zeile, 'die Ursprungs-Spalten schreibt das Speichern bei vorhandenen Spielen nie').not.toHaveProperty('origin_b');
    expect(zeile?.team_b_id ?? null, 'die unbekannte Seite wird nicht besetzt').toBeNull();
    expect(JSON.stringify(args)).not.toContain('"unknown"');
  });

  it('@TM-226 an Gruppe A steht „Maria, 10:03“, auch wenn der Verlauf eine unbekannte Art enthält', async () => {
    const zeile = (id: number, kind: string, name: string, zeit: string) => ({
      id, kind, match_id: null, group_id: 'A', detail: {}, reason: null, actor_name: name, actor_role: 'owner', created_at: zeit,
    });
    rpcMock.mockResolvedValue({
      data: [zeile(1, 'set_finals', 'Maria', '2026-11-21T10:02:00Z'), zeile(2, 'complete_group', 'Maria', '2026-11-21T10:03:00Z')],
      error: null,
    });
    const decisionLog = await new SupabaseRepository().readBracketLog('tournament-1');
    expect(lastGroupLog({ decisionLog }, 'complete_group', 'A')).toEqual({ name: 'Maria', at: '2026-11-21T10:03:00Z' });
  });
});
