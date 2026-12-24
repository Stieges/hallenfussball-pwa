/**
 * Weg 3, PR 2 (@TM-027, @FU-140): EINE Besetzungsregel als Gleichlauf-Fixture. `__fixtures__/save-besetzung-regel.json` hält je Fall
 * die lokale und die am Server stehende Seite und die erwartete Wirkung (Server-Wert bleibt oder lokaler Wert gilt). Hier läuft jede
 * Zeile über `mapMatchToScheduleUpdate` (heutiger Weg, `keepsRemoteSide`); dieselbe Datei läuft in scripts/speichern-eins-check.sh
 * (Prüfung A7 Zwilling) über `save_tournament`. Die Erwartung steht in der Fixture (aus dem Gherkin), sie wird nicht aus dem Code
 * abgelesen. Weicht eine Seite ab, ist die Fixture zu prüfen, nicht eine Seite anzupassen.
 */
import { describe, expect, it } from 'vitest';
import fixtureJson from '../__fixtures__/save-besetzung-regel.json';
import { mapMatchToScheduleUpdate, openAutoResolvedSides } from '../supabaseMappers';
import { teamSlot } from '../../models/matchSlot';
import { assignTeamToSide } from '../../models/matchAssignment';
import type { Match } from '../../../types/tournament';
import type { Database } from '../../../types/supabase';

type MatchInsert = Parameters<typeof mapMatchToScheduleUpdate>[0];
type Side = 'A' | 'B';
interface SideState {
  team: 'A' | 'B' | null;
  source: 'matchResult' | null;
}
interface FixtureRow {
  name: string;
  local: SideState;
  server: SideState;
  expect: 'server' | 'local';
}
const fx = fixtureJson as unknown as { rows: FixtureRow[]; automaticRows: Array<Omit<FixtureRow, 'expect'> & { expect: 'server' | 'offen' }> };

const TEAM_ID = { A: '11111111-1111-4111-8111-111111111111', B: '22222222-2222-4222-8222-222222222222' } as const;
const SOURCE = { kind: 'matchResult', matchId: '33333333-3333-4333-8333-333333333333', role: 'winner' } as const;
const teamOf = (s: SideState): string | null => (s.team === null ? null : TEAM_ID[s.team]);
const sourceOf = (s: SideState): Database['public']['Tables']['matches']['Insert']['slot_a_source'] => (s.source === null ? null : { ...SOURCE });

describe('Besetzungsregel beim Speichern (@TM-027), TypeScript-Seite', () => {
  for (const side of ['A', 'B'] as Side[]) {
    for (const row of fx.rows) {
      it(`Seite ${side}: ${row.name}`, () => {
        const x = side === 'A' ? 'a' : 'b';
        const insert = {
          id: '44444444-4444-4444-8444-444444444444',
          tournament_id: '55555555-5555-4555-8555-555555555555',
          [`team_${x}_id`]: teamOf(row.local),
          [`slot_${x}_source`]: sourceOf(row.local),
        } as unknown as MatchInsert;
        const remote = { team_a_id: null, team_b_id: null, [`team_${x}_id`]: teamOf(row.server) } as { team_a_id: string | null; team_b_id: string | null };
        const update = mapMatchToScheduleUpdate(insert, remote) as Record<string, unknown>;
        // "server" = die Seite wird nicht gesendet (der Wert am Server bleibt), "local" = sie wird gesendet
        expect(`team_${x}_id` in update ? 'local' : 'server').toBe(row.expect);
        expect(`slot_${x}_source` in update ? 'local' : 'server').toBe(row.expect);
        if (row.expect === 'local') {
          expect(update[`team_${x}_id`]).toBe(teamOf(row.local));
        }
      });
    }
  }
});

describe('Automatisch besetzte Seite beim Voll-Speichern (@TM-168, @TM-169)', () => {
  const automatisch = { slotA: teamSlot(TEAM_ID.A, SOURCE), slotB: teamSlot(TEAM_ID.A, SOURCE) };
  const zeile = { team_a_id: TEAM_ID.A, team_b_id: TEAM_ID.A, slot_a_source: SOURCE, slot_b_source: SOURCE };

  for (const side of ['A', 'B'] as Side[]) {
    const x = side === 'A' ? 'a' : 'b';
    for (const row of fx.automaticRows) {
      it(`Seite ${side}: ${row.name}`, () => {
        const sent = openAutoResolvedSides(zeile, automatisch);
        const remote = { team_a_id: null, team_b_id: null, [`team_${x}_id`]: teamOf(row.server) } as { team_a_id: string | null; team_b_id: string | null };
        const update = mapMatchToScheduleUpdate(sent as unknown as MatchInsert, remote) as Record<string, unknown>;
        if (row.expect === 'server') {
          expect(`team_${x}_id` in update).toBe(false);
          expect(`slot_${x}_source` in update).toBe(false);
        } else {
          expect(update[`team_${x}_id`]).toBeNull();
          expect(update[`slot_${x}_source`]).toEqual(SOURCE);
        }
      });
    }
  }

  it('Gegenbeispiel @TM-169: eine von Hand gesetzte Seite bleibt in der Zeile', () => {
    const vonHand = assignTeamToSide({ ...automatisch } as unknown as Match, 'A', TEAM_ID.B);
    const row = { team_a_id: TEAM_ID.B, team_b_id: TEAM_ID.A };
    expect(openAutoResolvedSides(row, vonHand)).toEqual({ team_a_id: TEAM_ID.B, team_b_id: null });
  });
});
