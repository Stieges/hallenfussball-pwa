/**
 * Teamreihenfolge in der Cloud (hf-4146). Szenarien:
 * @FU-156 die Reihenfolge der Teams ist auf jedem Gerät dieselbe; ein abgeschlossenes Turnier bleibt speicherbar.
 * @W3-058 Teams pfeifen: auf jedem Gerät pfeift dasselbe Team (die Nummer ist der Platz in der Teamliste).
 *
 * Echtes `SupabaseRepository` und Mapper, nur der Client ist ein kleiner nachgebauter Server: er sortiert wie `.order(…)`
 * verlangt und lehnt wie `guard_closed_tournament` (20261113_003) jede Änderung an `teams` eines abgeschlossenen oder
 * abgebrochenen Turniers ab.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMatchRow, createTeamRow, createTournamentRow } from '../../../../tests/factories/supabase';
import { testUuid } from '../../../test/testIds';
import { calculateStandings } from '../../../utils/calculations';
import { mapTournamentFromSupabase, mapTournamentToSupabase } from '../supabaseMappers';

type Row = Record<string, unknown>;

const hoisted = vi.hoisted(() => {
  const server = {
    lifecycle: 'fixed',
    rpcMissing: false,
    tables: {} as Record<string, Array<Record<string, unknown>>>,
    teamWrites: [] as Array<Record<string, unknown>>,
  };
  const closed = () => server.lifecycle === 'finished' || server.lifecycle === 'cancelled';
  const rejected = { data: null, error: { code: '55000', message: 'TOURNAMENT_FINISHED: Turnier ist abgeschlossen (teams).' } };
  /** Schreibt Teamzeilen; abgeschlossen geht nur durch, was nichts ändert. */
  const writeTeams = (rows: Array<Record<string, unknown>>) => {
    for (const row of rows) {
      const old = server.tables.teams.find((t) => t.id === row.id);
      if (closed() && (!old || ('sort_order' in row && row.sort_order !== old.sort_order))) { return rejected; }
    }
    for (const row of rows) {
      server.teamWrites.push(row);
      const old = server.tables.teams.find((t) => t.id === row.id);
      if (old) { Object.assign(old, row); } else { server.tables.teams.push({ ...row }); }
    }
    return { data: null, error: null };
  };
  const compare = (a: unknown, b: unknown): number => {
    if (a === b) { return 0; }
    if (a === null || a === undefined) { return 1; }
    if (b === null || b === undefined) { return -1; }
    return a < b ? -1 : 1;
  };
  const builder = (table: string) => {
    const keys: string[] = [];
    let single = false;
    let result: { data: unknown; error: unknown } | undefined;
    const read = () => {
      const rows = [...(server.tables[table] ?? [])].sort((a, b) => keys.reduce((diff, key) => diff || compare(a[key], b[key]), 0));
      return { data: single ? (rows[0] ?? null) : rows.map((row) => ({ ...row })), error: null };
    };
    const api: Record<string, unknown> = {
      select: () => api,
      eq: () => api,
      in: () => Promise.resolve({ data: [], error: null }),
      order: (key: string) => { keys.push(key); return api; },
      single: () => { single = true; return api; },
      maybeSingle: () => { single = true; return api; },
      upsert: (rows: Row | Row[]) => {
        if (table === 'teams') { result = writeTeams(rows as Row[]); }
        return api;
      },
      update: () => { result = { data: [{ id: 'x' }], error: null }; return api; },
      delete: () => api,
      then: (resolve: (value: unknown) => unknown) => Promise.resolve(result ?? read()).then(resolve),
    };
    return api;
  };
  const rpc = vi.fn((name: string, args: { p_teams_new?: Row[]; p_teams_changed?: Row[] }) => {
    if (name !== 'save_tournament') { return Promise.resolve({ data: [], error: null }); }
    if (server.rpcMissing) {
      return Promise.resolve({ data: null, error: { code: 'PGRST202', message: 'Could not find the function public.save_tournament' } });
    }
    const written = writeTeams([...(args.p_teams_new ?? []), ...(args.p_teams_changed ?? [])]);
    return Promise.resolve(written.error ? written : { data: { status: 'ok', version: 8 }, error: null });
  });
  const supabase = { from: vi.fn(builder), rpc, auth: { getUser: () => Promise.resolve({ data: { user: { id: 'user-1' } }, error: null }) } };
  return { server, supabase };
});

vi.mock('../../../lib/supabase', () => ({
  isSupabaseConfigured: true,
  supabase: hoisted.supabase,
  getSupabase: () => hoisted.supabase,
}));

import { SupabaseRepository } from '../SupabaseRepository';

const SUED = testUuid(3);
const NORD = testUuid(2);
const WEST = testUuid(1);
const MATCH = testUuid(21);
const ID = 'tournament-1';

/** Server mit drei Teams; `orders` = Werte in `sort_order` in der Reihenfolge Süd, Nord, West. */
function seed(orders: readonly number[], lifecycle = 'fixed'): void {
  const team = (id: string, name: string, sort_order: number) => createTeamRow({ id, name, tournament_id: ID, sort_order }) as unknown as Row;
  hoisted.server.lifecycle = lifecycle;
  hoisted.server.rpcMissing = false;
  hoisted.server.teamWrites = [];
  hoisted.server.tables = {
    tournaments: [createTournamentRow({ id: ID, version: 7, lifecycle_status: lifecycle })],
    teams: [team(SUED, 'SV Süd', orders[0]), team(NORD, 'FC Nord', orders[1]), team(WEST, 'TSV West', orders[2])],
    matches: [createMatchRow({ id: MATCH, tournament_id: ID, team_a_id: SUED, team_b_id: NORD, match_number: 1 })],
    match_events: [],
  };
}

/** Das Turnier, wie es das Gerät der Turnierleitung hält: Teams in Eingabe-Reihenfolge Süd, Nord, West. */
function localTournament(version: number | undefined) {
  const rows = hoisted.server.tables;
  const loaded = mapTournamentFromSupabase(rows.tournaments[0] as never, rows.teams as never, rows.matches as never);
  return { ...loaded, id: ID, version };
}

const names = (teams: ReadonlyArray<{ name: string }>) => teams.map((t) => t.name);
const serverOrders = () => [SUED, NORD, WEST].map((id) => hoisted.server.tables.teams.find((t) => t.id === id)?.sort_order);
const PATHS = [
  { name: 'save_tournament', version: 7, rpcMissing: false },
  { name: 'alter Weg', version: undefined, rpcMissing: false },
  { name: 'alter Weg nach PGRST202', version: 7, rpcMissing: true },
];

beforeEach(() => { seed([0, 0, 0]); });

describe('@FU-156 @W3-058 Speichern: sort_order ist der Listenplatz', () => {
  it('@W3-058 die Zeilen für die Cloud tragen 0, 1, 2 in Listenreihenfolge, auch nach dem Löschen', () => {
    const tournament = localTournament(7);
    expect(mapTournamentToSupabase(tournament, 'user-1').teamRows.map((t) => [t.name, t.sort_order]))
      .toEqual([['SV Süd', 0], ['FC Nord', 1], ['TSV West', 2]]);
    const smaller = { ...tournament, teams: tournament.teams.slice(1) };
    expect(mapTournamentToSupabase(smaller, 'user-1').teamRows.map((t) => [t.name, t.sort_order]))
      .toEqual([['FC Nord', 0], ['TSV West', 1]]);
  });

  it.each(PATHS)('@FU-156 $name: speichern und auf einem anderen Gerät laden ergibt dieselbe Reihenfolge', async (path) => {
    const tournament = localTournament(path.version);
    hoisted.server.rpcMissing = path.rpcMissing;
    await new SupabaseRepository().save(tournament);
    // ein anderes Gerät liest, die Datenbank liefert die Zeilen in beliebiger Folge
    hoisted.server.tables.teams.reverse();
    const loaded = await new SupabaseRepository().get(ID);
    expect(names(loaded?.teams ?? [])).toEqual(['SV Süd', 'FC Nord', 'TSV West']);
    // @FU-156: vor dem ersten Ergebnis stehen alle gleichauf, die Tabelle folgt dieser Reihenfolge
    expect(names(calculateStandings(loaded?.teams ?? [], [], loaded as never).map((s) => s.team)))
      .toEqual(['SV Süd', 'FC Nord', 'TSV West']);
  });
});

describe('@FU-156 Laden ohne eindeutige Werte: sort_order, Name, id', () => {
  it('@FU-156 Bestand (überall 0): zwei Geräte sehen dieselbe Reihenfolge, wie die öffentliche Schnittstelle', async () => {
    const first = await new SupabaseRepository().get(ID);
    hoisted.server.tables.teams.reverse();
    const second = await new SupabaseRepository().get(ID);
    expect(names(first?.teams ?? [])).toEqual(['FC Nord', 'SV Süd', 'TSV West']);
    expect(names(second?.teams ?? [])).toEqual(names(first?.teams ?? []));
  });

  it('@FU-156 ein am Server behaltenes (geschütztes) Team, das lokal fehlt, doppelt einen Wert: kein Fehler, Reihenfolge eindeutig', async () => {
    seed([0, 1, 2]);
    const tournament = localTournament(7);
    // TSV West (Wert 2) hat ein angepfiffenes Spiel am Server und fehlt lokal samt Spiel; SV Süd rückt nicht, ein neues Team bekommt 2.
    hoisted.server.tables.matches.push(createMatchRow({ id: testUuid(22), tournament_id: ID, team_a_id: WEST, team_b_id: WEST, match_status: 'finished', match_number: 2 }));
    const local = {
      ...tournament,
      teams: [tournament.teams[0], tournament.teams[1], { id: testUuid(4), name: 'DJK Ost' }],
      matches: tournament.matches.filter((m) => m.id === MATCH),
    };
    await expect(new SupabaseRepository().save(local)).resolves.toBe(8);
    const loaded = await new SupabaseRepository().get(ID);
    hoisted.server.tables.teams.reverse();
    const again = await new SupabaseRepository().get(ID);
    expect(names(loaded?.teams ?? [])).toEqual(['SV Süd', 'FC Nord', 'DJK Ost', 'TSV West']);
    expect(names(again?.teams ?? [])).toEqual(names(loaded?.teams ?? []));
  });
});

describe('@FU-156 ein abgeschlossenes oder abgebrochenes Turnier bleibt unverändert und speicherbar', () => {
  it.each(PATHS.flatMap((path) => ['finished', 'cancelled'].map((lifecycle) => ({ ...path, lifecycle }))))(
    '@FU-156 $name, $lifecycle: die Serverwerte bleiben, das Speichern gelingt', async (path) => {
      seed([0, 0, 0], path.lifecycle);
      const tournament = localTournament(path.version);
      hoisted.server.rpcMissing = path.rpcMissing;
      await expect(new SupabaseRepository().save(tournament)).resolves.toBeDefined();
      expect(serverOrders()).toEqual([0, 0, 0]);
    });

  it('Gegenbeispiel: ein laufendes Turnier bekommt die Listenplätze', async () => {
    await new SupabaseRepository().save(localTournament(7));
    expect(serverOrders()).toEqual([0, 1, 2]);
  });
});
