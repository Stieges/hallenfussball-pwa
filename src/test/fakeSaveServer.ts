/**
 * hf-xos.21: Server-Seite des Voll-Speicherns für Tests mit echtem `SupabaseRepository.save()` (Mapper, Plan und Aufruf wie
 * in der App). Nachgebaut wird nur, was die Datenbank tut: `save_tournament` mit der Besetzungsregel aus
 * `20261207_001` (lokal offene Seite + am Server besetzt → Server-Wert; sonst gilt der gesendete Wert) und die Anfragen des
 * alten Wegs. Gleichlauf der Regel mit dem SQL: `scripts/speichern-eins-check.sh` (A7 Zwilling).
 */
import { pendingSlot, slotSource, slotTeamId, teamSlot } from '../core/models/matchSlot';
import type { SlotSource } from '../core/models/schemas/MatchSlotSchema';
import type { Match, Tournament } from '../types/tournament';

type Row = Record<string, unknown>;

export interface FakeSaveServerStore {
  /** Stand am Server (`null` = Turnier noch nie gespeichert). */
  read(): Tournament | null;
  write(next: Tournament): void;
}

const matchRow = (match: Match): Row => ({
  id: match.id,
  match_status: match.matchStatus ?? 'scheduled',
  match_number: match.matchNumber ?? null,
  team_a_id: slotTeamId(match.slotA) ?? null,
  team_b_id: slotTeamId(match.slotB) ?? null,
  slot_a_source: slotSource(match.slotA) ?? null,
  slot_b_source: slotSource(match.slotB) ?? null,
});

const slotOf = (team: unknown, source: unknown): Match['slotA'] => (typeof team === 'string'
  ? teamSlot(team, (source as SlotSource | null) ?? undefined)
  : pendingSlot(source as SlotSource));

function kickoff(date: string, time: unknown): Date | undefined {
  return typeof time === 'string' ? new Date(`${date.slice(0, 10)}T${time}`) : undefined;
}

/** Zeitplan-Zeile auf das gespeicherte Spiel anwenden. `keepOccupied` = Besetzungsregel des Servers. */
function applyRow(date: string, match: Match, row: Row, keepOccupied: boolean): Match {
  const stored = matchRow(match);
  const side = (x: 'a' | 'b', current: Match['slotA']): Match['slotA'] => {
    if (!(`team_${x}_id` in row)) { return current; }
    if (keepOccupied && row[`team_${x}_id`] === null && stored[`team_${x}_id`] !== null) { return current; }
    return slotOf(row[`team_${x}_id`], row[`slot_${x}_source`]);
  };
  return {
    ...match,
    slotA: side('a', match.slotA),
    slotB: side('b', match.slotB),
    scheduledTime: kickoff(date, row.scheduled_start) ?? match.scheduledTime,
  };
}

function newMatch(date: string, row: Row): Match {
  return {
    id: row.id as string,
    round: row.round as number,
    field: row.field as number,
    slotA: slotOf(row.team_a_id, row.slot_a_source),
    slotB: slotOf(row.team_b_id, row.slot_b_source),
    scheduledTime: kickoff(date, row.scheduled_start),
    matchNumber: row.match_number as number,
    phase: row.phase as Match['phase'],
    isFinal: row.is_final as boolean,
    matchStatus: 'scheduled',
  };
}

interface Query { table: string; op: 'select' | 'update' | 'upsert' | 'delete'; payload?: unknown; filters: Row }

export function createFakeSaveClient(store: FakeSaveServerStore, initial: Tournament, options: { rpcMissing?: boolean } = {}) {
  let applied: { fingerprint: unknown; version: number } | undefined;
  const ok = (data: unknown) => ({ data, error: null });

  function run({ table, op, payload, filters }: Query) {
    const current = store.read();
    if (table === 'match_events') { return ok([]); }
    if (op === 'select') {
      if (table === 'matches') { return ok((current?.matches ?? []).map(matchRow)); }
      if (table === 'teams') { return ok((current?.teams ?? []).map(({ id, name }) => ({ id, name }))); }
    }
    if (table === 'tournaments' && op === 'update' && current) {
      if (filters.version !== current.version) { return ok([]); }
      store.write({ ...current, version: (current.version ?? 0) + 1 });
      return ok([{ id: current.id }]);
    }
    if (table === 'matches' && op === 'update' && current) {
      store.write({
        ...current,
        // alter Weg: eine gewöhnliche UPDATE-Anweisung, ohne Regel am Server
        matches: current.matches.map((m) => (m.id === filters.id ? applyRow(current.date, m, payload as Row, false) : m)),
      });
      return ok([{ id: filters.id }]);
    }
    if (table === 'teams' && op === 'upsert') { return ok(null); }
    throw new Error(`Fake-Server: ${op} auf ${table} nicht nachgebaut`);
  }

  function from(table: string) {
    const query: Query = { table, op: 'select', filters: {} };
    const builder = {
      select: () => builder,
      update: (payload: unknown) => { query.op = 'update'; query.payload = payload; return builder; },
      upsert: (payload: unknown) => { query.op = 'upsert'; query.payload = payload; return builder; },
      eq: (column: string, value: unknown) => { query.filters[column] = value; return builder; },
      in: () => builder,
      then: <T>(resolve: (value: ReturnType<typeof run>) => T, reject?: (reason: unknown) => T) =>
        Promise.resolve().then(() => run(query)).then(resolve, reject),
    };
    return builder;
  }

  async function rpc(_name: string, args: Row) {
    if (options.rpcMissing) { return { data: null, error: { code: 'PGRST202', message: 'Could not find the function' } }; }
    const current = store.read();
    const fresh = args.p_matches_new as Row[];
    if (!current) {
      store.write({ ...initial, version: 1, matches: fresh.map((row) => newMatch(initial.date, row)) });
      return ok({ status: 'ok', version: 1 });
    }
    // wie der Server: dieselbe Kennung eines schon übernommenen Aufrufs ändert nichts (Antwort ging verloren)
    if (applied?.fingerprint === args.p_fingerprint && applied?.version === current.version) { return ok({ status: 'already_applied', version: current.version }); }
    if (args.p_expected_version !== current.version) { return ok({ status: 'conflict', version: current.version }); }
    const schedule = new Map((args.p_matches_schedule as Row[]).map((row) => [row.id, row]));
    const version = (current.version ?? 0) + 1;
    store.write({
      ...current,
      version,
      matches: [
        ...current.matches.map((m) => {
          const row = schedule.get(m.id);
          return row ? applyRow(current.date, m, row, true) : m;
        }),
        ...fresh.map((row) => newMatch(current.date, row)),
      ],
    });
    applied = { fingerprint: args.p_fingerprint, version };
    return ok({ status: 'ok', version });
  }

  return {
    auth: { getUser: async () => ({ data: { user: { id: 'olli' } }, error: null }), getSession: async () => ({ data: { session: { user: { id: 'olli' } } }, error: null }) },
    from,
    rpc,
  };
}
