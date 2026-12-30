/** Testdaten „Klärung offen“ (@LZ-102): Turnier mit Gruppe B, Halbfinale 2 und ein Server-Ersatz für `clarifications`. */
import { createMockMatch, createMockTeam, createMockTournament } from '../../../test/factories';
import { testUuid } from '../../../test/testIds';
import { teamSlot } from '../../../core/models/matchSlot';
import type { Tournament } from '../../../types/tournament';

export const KLAERUNG_SPIEL = { gruppe7: testUuid(207), hf2: testUuid(202), gruppeA: testUuid(201) } as const;
const TEAMS = { a: testUuid(21), b: testUuid(22), c: testUuid(23), d: testUuid(24) } as const;

export function klaerungTurnier(): Tournament {
  const teams = [
    createMockTeam({ id: TEAMS.a, name: 'FC Nord', group: 'B' }), createMockTeam({ id: TEAMS.b, name: 'SV Süd', group: 'B' }),
    createMockTeam({ id: TEAMS.c, name: 'TSV West', group: 'A' }), createMockTeam({ id: TEAMS.d, name: 'DJK Berg', group: 'A' }),
  ];
  const matches = [
    createMockMatch({ id: KLAERUNG_SPIEL.gruppeA, matchNumber: 1, group: 'A', matchStatus: 'finished', slotA: teamSlot(TEAMS.c), slotB: teamSlot(TEAMS.d) }),
    createMockMatch({ id: KLAERUNG_SPIEL.gruppe7, matchNumber: 7, group: 'B', matchStatus: 'finished', slotA: teamSlot(TEAMS.a), slotB: teamSlot(TEAMS.b) }),
    createMockMatch({ id: KLAERUNG_SPIEL.hf2, label: '2. Halbfinale', matchNumber: 14, isFinal: true, matchStatus: 'finished', slotA: teamSlot(TEAMS.c), slotB: teamSlot(TEAMS.d) }),
  ];
  return { ...createMockTournament({ id: 'klaerung-cup', teams, matches, lifecycleStatus: 'fixed' }), status: 'published' };
}

export interface Zeile {
  id: number;
  kind: string;
  conflict_code: string;
  group_id: string | null;
  match_id: string | null;
  created_at: string;
  resolved_at: string | null;
}

export const zeile = (over: Partial<Zeile> = {}): Zeile => ({
  id: 9, kind: 'complete_group', conflict_code: 'STALE_VERSION', group_id: 'B', match_id: null,
  created_at: '2026-12-30T11:32:00Z', resolved_at: null, ...over,
});

/** Server-Ersatz: Tabelle `clarifications` und `resolve_clarification`, wie in der Migration 20261110_006. */
export function klaerungServer() {
  const stand = {
    zeilen: [] as Zeile[],
    /** `42501` = kein Recht; `netz` = keine Antwort. */
    fehler: null as null | '42501' | 'netz',
    aufrufe: [] as number[],
  };
  const client = {
    from: () => {
      const abfrage = {
        select: () => abfrage,
        eq: () => abfrage,
        is: () => abfrage,
        order: () => Promise.resolve({ data: stand.zeilen.filter((z) => z.resolved_at === null).map((z) => ({ ...z })), error: null }),
      };
      return abfrage;
    },
    rpc: (_name: string, args: { p_id: number }) => {
      stand.aufrufe.push(args.p_id);
      if (stand.fehler === 'netz') {
        return Promise.reject(new TypeError('Failed to fetch'));
      }
      if (stand.fehler === '42501') {
        stand.zeilen = []; // RLS: ohne Recht liefert auch das Lesen nichts mehr
        return Promise.resolve({ data: null, error: { code: '42501', message: 'keine Berechtigung' } });
      }
      const z = stand.zeilen.find((candidate) => candidate.id === args.p_id);
      const schon = z?.resolved_at !== null;
      if (z && !schon) {
        z.resolved_at = '2026-12-30T12:00:00Z';
      }
      return Promise.resolve({ data: schon ? { status: 'ok', code: 'ALREADY_RESOLVED' } : { status: 'ok' }, error: null });
    },
  };
  return { stand, client };
}
