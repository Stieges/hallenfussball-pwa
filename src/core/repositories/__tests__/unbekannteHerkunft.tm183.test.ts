/**
 * @TM-183 „Eine App-Fassung, die eine Herkunft nicht kennt, lädt das Turnier trotzdem“ – Cloud-Lesen und -Schreiben.
 * Gelesen wird nachsichtig, geschrieben wird die Herkunft unverändert. Kaputte BEKANNTE Arten werfen weiter.
 */
import { describe, expect, it } from 'vitest';
import {
  mapMatchFromSupabase,
  mapMatchToScheduleUpdate,
  mapMatchToSupabase,
  mapMatchUpdateToSupabase,
  mapTournamentFromSupabase,
  mapTournamentToSupabase,
} from '../supabaseMappers';
import { buildSaveTournamentArgs } from '../saveTournamentRpc';
import { parsePublicPayload } from '../publicPayload';
import { RepositoryError } from '../../errors';
import { slotLabel } from '../../view/originText';
import { createMatchRow, createTeamRow, createTournamentRow } from '../../../../tests/factories/supabase';
import { testUuid } from '../../../test/testIds';
import { ZUKUNFT_RAW } from '../../../test/unbekannteHerkunftFixtures';

const NORD = testUuid(1);
const SUED = testUuid(2);
const GRUPPE = testUuid(201);
const FINALE = testUuid(202);

const teams = [createTeamRow({ id: NORD, name: 'FC Nord' }), createTeamRow({ id: SUED, name: 'SV Süd' })];

type Row = ReturnType<typeof createMatchRow>;
const gruppenspiel = (): Row => createMatchRow({ id: GRUPPE, team_a_id: NORD, team_b_id: SUED, slot_a_source: null, slot_b_source: null });
const finale = (extra: Record<string, unknown> = {}): Row => Object.assign(
  createMatchRow({ id: FINALE, team_a_id: NORD, team_b_id: null, slot_a_source: null, slot_b_source: { ...ZUKUNFT_RAW }, is_final: true }),
  extra,
);

const lade = (rows: Row[]) => mapTournamentFromSupabase(createTournamentRow(), teams, rows);

describe('@TM-183 Cloud-Lesen', () => {
  it('@TM-183 Zeile mit unbekannter Art: das Turnier lädt mit allen Spielen, die Gastseite zeigt „noch offen“', () => {
    const tournament = lade([gruppenspiel(), finale()]);
    expect(tournament.matches.map((m) => m.id)).toEqual([GRUPPE, FINALE]);
    const ctx = { teams: tournament.teams, matches: tournament.matches };
    expect(slotLabel(tournament.matches[1].slotB, ctx)).toBe('tournament:slot.undecided');
  });

  it('@TM-183 unbekannte Art auf einer besetzten Seite: das Team bleibt', () => {
    const match = mapMatchFromSupabase(finale({ slot_a_source: { ...ZUKUNFT_RAW } }), '2026-11-21');
    expect(match.slotA).toMatchObject({ kind: 'team', teamId: NORD });
  });

  it('@TM-183 unbekannte Art in origin_a/origin_b bleibt erhalten, das Spiel bleibt stehen', () => {
    const match = mapMatchFromSupabase(finale({ origin_a: { ...ZUKUNFT_RAW }, origin_b: { ...ZUKUNFT_RAW } }), '2026-11-21');
    const row = mapMatchToSupabase(match, 't1') as unknown as Record<string, unknown>;
    expect(row.origin_a).toEqual(ZUKUNFT_RAW);
    expect(row.origin_b).toEqual(ZUKUNFT_RAW);
  });

  it.each([
    ['groupRank ohne group', { kind: 'groupRank', rank: 1 }],
    ['matchResult ohne matchId', { kind: 'matchResult', role: 'winner' }],
    ['Objekt ohne kind', { x: 1 }],
    ['kind kein Text', { kind: 7 }],
    ['eingepackt, aber die bekannte Art ist kaputt', { kind: 'unknown', raw: { kind: 'groupRank', rank: 1 } }],
  ])('@TM-183 Gegenbeispiel kaputte Herkunft (%s) wirft wie bisher', (_name, source) => {
    expect(() => mapMatchFromSupabase(finale({ slot_b_source: source }), '2026-11-21')).toThrow(RepositoryError);
  });
});

describe('@TM-183 Schreiben: die Herkunft geht unverändert hinaus', () => {
  const geladen = () => lade([gruppenspiel(), finale()]);

  const pruefe = (sent: unknown) => {
    expect((sent as { slot_b_source?: unknown }).slot_b_source).toEqual(ZUKUNFT_RAW);
    expect(JSON.stringify(sent)).not.toContain('"unknown"');
  };

  it('@TM-183 Anlegen', () => {
    pruefe(mapMatchToSupabase(geladen().matches[1], 't1'));
  });

  it('@TM-183 Zeitplan-Änderung', () => {
    pruefe(mapMatchToScheduleUpdate(mapMatchToSupabase(geladen().matches[1], 't1')));
  });

  it('@TM-183 Einzel-Änderung', () => {
    const match = geladen().matches[1];
    pruefe(mapMatchUpdateToSupabase({ id: match.id, slotB: match.slotB }));
  });

  it('@TM-183 volles Speichern (save_tournament, neue und vorhandene Spiele)', () => {
    const tournament = geladen();
    const { tournamentRow, teamRows, matchRows } = mapTournamentToSupabase(tournament, 'user-1');
    const args = buildSaveTournamentArgs(
      {
        tournament, mustExist: true, tournamentRow, teamRows, matchRows,
        plan: {
          teamRows, existingTeams: [], collidingTeams: [], teamsToDelete: [], matchesToDelete: [],
          newMatchRows: [matchRows[1]], existingMatchRows: [matchRows[1]], matchTeamsById: new Map(),
        } as unknown as Parameters<typeof buildSaveTournamentArgs>[0]['plan'],
      },
      1,
      'fingerabdruck',
    );
    const sent = args as unknown as { p_matches_new: unknown[]; p_matches_schedule: unknown[] };
    pruefe(sent.p_matches_new[0]);
    pruefe(sent.p_matches_schedule[0]);
    expect(JSON.stringify(args)).not.toContain('"unknown"');
  });
});

describe('@TM-183 Zuschauer-Lesepfad', () => {
  it('@TM-183 alle Spiele sind da, die unbekannte Seite zeigt „noch offen“', () => {
    const spiel = (id: string, extra: Record<string, unknown>) => ({
      id, round: 1, field: 1, team_a_id: NORD, team_b_id: SUED, match_status: 'scheduled', events: [], ...extra,
    });
    const reply = parsePublicPayload({
      state: 'full', version: 1, server_now: 1_792_699_034_588,
      tournament: { id: testUuid(9), title: 'Hallencup Nord', date: '2026-11-21', number_of_fields: 1, config: {} },
      teams: [{ id: NORD, name: 'FC Nord' }, { id: SUED, name: 'SV Süd' }],
      matches: [spiel(GRUPPE, {}), spiel(FINALE, { team_b_id: null, slot_b_source: { ...ZUKUNFT_RAW }, origin_b: { ...ZUKUNFT_RAW }, is_final: true })],
    });
    if (reply.kind !== 'full') { throw new Error(`erwartet full, erhalten ${reply.kind}`); }
    expect(reply.tournament.matches).toHaveLength(2);
    const { matches, teams: t } = reply.tournament;
    expect(slotLabel(matches[1].slotB, { teams: t, matches })).toBe('tournament:slot.undecided');
  });
});
