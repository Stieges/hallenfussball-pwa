/**
 * Plan und Argumente des einen Aufrufs `save_tournament` (Weg 3 PR 4, Plan 3.2 und PR 4). Ebene [Plan] und [Args].
 * Szenarien: @FU-140 (ganzes Turnier in einem Schritt), @FU-012 (Spiel mit Einträgen bleibt), @FU-086 (Namenskollision),
 * @TM-027 (Besetzung am Server entscheidet), @ZM-180 (nie Spielstand-Spalten).
 */
import { describe, it, expect } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../../../types/supabase';
import { buildSaveTournamentPlan } from '../saveTournamentPlan';
import { buildSaveTournamentArgs } from '../saveTournamentRpc';
import { mapTournamentToSupabase } from '../supabaseMappers';
import { MATCH_1, MATCH_2, TEAM_A, TEAM_B, turnierMitVersion } from './saveEinSchrittHelfer';
import { testUuid } from '../../../test/testIds';

type Zeilen = { matches: unknown[]; teams: unknown[]; events: unknown[] };

/** Client, der nur liest (matches, teams, match_events), sonst nichts kann: ein Schreibzugriff wäre ein TypeError. */
function leseClient(z: Zeilen): SupabaseClient<Database> {
  const lesen = (daten: unknown[]) => ({ eq: async () => ({ data: daten, error: null }), in: async () => ({ data: daten, error: null }) });
  return {
    from: (tabelle: string) => ({ select: () => lesen(tabelle === 'matches' ? z.matches : tabelle === 'teams' ? z.teams : z.events) }),
  } as unknown as SupabaseClient<Database>;
}

const SCHEDULE = ['team_a_id', 'team_b_id', 'slot_a_source', 'slot_b_source', 'team_a_placeholder', 'team_b_placeholder', 'round', 'field', 'slot', 'group_letter', 'is_final', 'final_type', 'label', 'scheduled_start', 'original_start', 'match_number', 'phase', 'referee_number'];
const spielAmServer = (id: string, extra: Record<string, unknown> = {}) => ({ id, match_status: 'scheduled', match_number: 1, team_a_id: TEAM_A, team_b_id: TEAM_B, ...extra });

async function planUndArgs(z: Zeilen, mustExist = false) {
  const tournament = turnierMitVersion(7);
  const rows = mapTournamentToSupabase(tournament, 'user-1');
  const plan = await buildSaveTournamentPlan(leseClient(z), tournament.id, { ...rows, matches: tournament.matches });
  const call = { tournament, mustExist, tournamentRow: rows.tournamentRow, teamRows: rows.teamRows, matchRows: rows.matchRows, plan };
  return { plan, args: buildSaveTournamentArgs(call, 7, 'kennung') };
}

describe('@FU-140 [Plan] was angelegt, geändert und gelöscht wird', () => {
  it('@FU-140 [Plan] Teams und Spiele, die es am Server schon gibt, gehen als „geändert“; fehlende als „neu“', async () => {
    const { args } = await planUndArgs({ matches: [spielAmServer(MATCH_1)], teams: [{ id: TEAM_A, name: 'FC Nord' }], events: [] });
    expect((args.p_teams_changed as Array<{ id: string }>).map((t) => t.id)).toEqual([TEAM_A]);
    expect((args.p_teams_new as Array<{ id: string }>).map((t) => t.id)).toEqual([TEAM_B]);
    expect((args.p_matches_schedule as Array<{ id: string }>).map((m) => m.id)).toEqual([MATCH_1]);
    expect((args.p_matches_new as Array<{ id: string }>).map((m) => m.id)).toEqual([MATCH_2]);
  });

  it('@ZM-180 [Args] jede Zeitplan-Zeile trägt alle 18 Zeitplan-Spalten (auch NULL) und keine Spielstand-Spalte', async () => {
    const { args } = await planUndArgs({ matches: [spielAmServer(MATCH_1), spielAmServer(MATCH_2)], teams: [{ id: TEAM_A, name: 'FC Nord' }, { id: TEAM_B, name: 'SV Süd' }], events: [] });
    for (const zeile of args.p_matches_schedule as Array<Record<string, unknown>>) {
      expect(Object.keys(zeile).sort()).toEqual(['id', ...SCHEDULE].sort());
    }
  });

  it('@FU-140 [Args] die Turnierzeile trägt keine Version (die zählt der Server) und die Basis steht als erwartete Version', async () => {
    const { args } = await planUndArgs({ matches: [], teams: [], events: [] });
    expect(args.p_tournament).not.toHaveProperty('version');
    expect(args.p_expected_version).toBe(7);
    expect(args.p_fingerprint).toBe('kennung');
  });

  it('@FU-012 [Plan] ein lokal fehlendes Spiel mit Einträgen bleibt (nicht in den Löschkennungen), ein leeres wird gelöscht', async () => {
    const mitEintraegen = testUuid(31);
    const leer = testUuid(32);
    const { plan, args } = await planUndArgs({
      matches: [spielAmServer(MATCH_1), spielAmServer(mitEintraegen), spielAmServer(leer)],
      teams: [{ id: TEAM_A, name: 'FC Nord' }, { id: TEAM_B, name: 'SV Süd' }],
      events: [{ match_id: mitEintraegen }],
    });
    expect(plan.blockedMatchIds).toEqual([mitEintraegen]);
    expect(args.p_match_delete_ids).toEqual([leer]);
  });

  it('@FU-086 [Args] ein zu löschendes Team mit dem Namen eines neuen Teams wird vorher umbenannt (Name + „ ~“ + Kennungsanfang)', async () => {
    const alt = testUuid(41);
    const { args } = await planUndArgs({ matches: [], teams: [{ id: alt, name: 'FC Nord' }, { id: TEAM_B, name: 'SV Süd' }], events: [] });
    expect(args.p_team_renames).toEqual([{ id: alt, name: `FC Nord ~${alt.slice(0, 8)}` }]);
    expect(args.p_team_delete_ids).toEqual([alt]);
  });

  it('@FU-123 [Args] mustExist wird als Pflichtangabe mitgegeben', async () => {
    expect((await planUndArgs({ matches: [], teams: [], events: [] }, true)).args.p_must_exist).toBe(true);
    expect((await planUndArgs({ matches: [], teams: [], events: [] }, false)).args.p_must_exist).toBe(false);
  });
});
