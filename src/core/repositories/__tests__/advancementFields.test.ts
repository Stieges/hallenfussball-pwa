/**
 * Die Felder der Festlegung beim Lesen, Zusammenführen, Kopieren und Sichern (hf-pt8f, @TM-231, @TM-113, @ET-004).
 * Gelesen wird nachsichtig (ungültig oder fehlend → Feld leer, Spiel bleibt), geschrieben nie.
 */
import { describe, expect, it } from 'vitest';
import { createMatchRow } from '../../../../tests/factories/supabase';
import { mapMatchFromSupabase, mapMatchToSupabase, mapMatchUpdateToSupabase } from '../supabaseMappers';
import { mergeServerLedFields } from '../serverLedMatchFields';
import { parsePublicPayload } from '../publicPayload';
import { MatchSchema } from '../../models/schemas/TournamentSchema';
import { copyTeamsAndMatches } from '../../models/tournamentCopy';
import { validateAndParseTournamentImport } from '../../../utils/tournamentImporter';
import { testUuid } from '../../../test/testIds';
import { ADV, advancementTournament, matchById } from '../../../test/advancementKit';
import type { Match, Tournament } from '../../../types/tournament';

const LOCAL = { teamId: ADV.berg, reason: 'Grund-geheim', forfeitEventId: 'ev-1' };

const withFields = (patch: Partial<Match>): Tournament => {
  const t = advancementTournament();
  return { ...t, matches: t.matches.map((m) => (m.id === ADV.hf1 ? { ...m, ...patch } : m)) };
};
const mapped = (row: Record<string, unknown>) =>
  mapMatchFromSupabase(createMatchRow({ team_a_id: ADV.nord, team_b_id: ADV.berg, ...row }), '2026-11-28');

describe('Lesen aus der Cloud-Zeile', () => {
  it('@TM-231 Team und geteilt kommen an', () => {
    expect(mapped({ advance_team_id: ADV.berg }).advanceTeamId).toBe(ADV.berg);
    expect(mapped({ advance_shared: true }).advanceShared).toBe(true);
  });
  it('false, NULL und fehlende Spalte → leer', () => {
    for (const row of [{ advance_shared: false, advance_team_id: null }, { advance_shared: undefined, advance_team_id: undefined }]) {
      const match = mapped(row);
      expect(match.advanceShared).toBeUndefined();
      expect(match.advanceTeamId).toBeUndefined();
    }
  });
});

describe('Kein Schreibweg sendet die Festlegung', () => {
  const spiel: Match = { ...matchById(advancementTournament(), ADV.hf1), advanceTeamId: ADV.berg, advanceShared: true, localAdvance: LOCAL };
  it.each([
    ['Einfügen', mapMatchToSupabase(spiel, 'tournament-1')],
    ['Ändern', mapMatchUpdateToSupabase({ id: spiel.id, advanceTeamId: ADV.berg, advanceShared: true, localAdvance: LOCAL })],
  ])('@TM-113 %s: weder Team noch geteilt noch der Eintrag des Geräts', (_name, row) => {
    const text = JSON.stringify(row);
    expect(row).not.toHaveProperty('advance_team_id');
    expect(row).not.toHaveProperty('advance_shared');
    expect(text).not.toContain('Grund-geheim');
  });
});

describe('Zusammenführen mit dem Server-Stand', () => {
  const merge = (local: Tournament, cloud: Tournament) =>
    matchById(mergeServerLedFields(local, cloud, new Map([[ADV.hf1, 2]]), new Map(), 'stufe2').tournament, ADV.hf1);
  it('@TM-236 der Wert des Servers wird übernommen und auch wieder geleert', () => {
    expect(merge(withFields({}), withFields({ advanceTeamId: ADV.berg })).advanceTeamId).toBe(ADV.berg);
    expect(merge(withFields({ advanceTeamId: ADV.berg, advanceShared: true }), withFields({})))
      .toMatchObject({ advanceTeamId: undefined, advanceShared: undefined });
  });
});

describe('Öffentliche Antwort', () => {
  const reply = (extra: Record<string, unknown>) => {
    const parsed = parsePublicPayload({
      state: 'full', version: 1, server_now: 1, teams: [], tournament: { id: ADV.gruppe, title: 'x', date: '2026-11-21', number_of_fields: 1, config: {} },
      matches: [{ id: ADV.hf1, match_number: 11, round: 1, field: 1, team_a_id: ADV.nord, team_b_id: ADV.berg, match_status: 'finished', ...extra }],
    });
    if (parsed.kind !== 'full') { throw new Error('Testlage'); }
    return parsed.tournament.matches[0];
  };
  it('@TM-113 @ET-004 Team und geteilt werden gelesen; ohne die Schlüssel bleibt beides leer', () => {
    expect(reply({ advance_team_id: ADV.berg }).advanceTeamId).toBe(ADV.berg);
    expect(reply({ advance_shared: true }).advanceShared).toBe(true);
    expect([reply({}).advanceTeamId, reply({}).advanceShared]).toEqual([undefined, undefined]);
  });
});

describe('Turnier-Schema', () => {
  const base = { id: ADV.hf1, round: 1, field: 1, slotA: { kind: 'team', teamId: ADV.nord }, slotB: { kind: 'team', teamId: ADV.berg } };
  it('gültige Werte bleiben erhalten', () => {
    expect(MatchSchema.parse({ ...base, advanceTeamId: ADV.berg })).toMatchObject({ advanceTeamId: ADV.berg });
    expect(MatchSchema.parse({ ...base, advanceShared: true, localAdvance: LOCAL })).toMatchObject({ advanceShared: true, localAdvance: LOCAL });
    const geteilt = { shared: true, reason: 'x', forfeitEventId: 'ev-1' };
    expect(MatchSchema.parse({ ...base, localAdvance: geteilt })).toMatchObject({ localAdvance: geteilt });
  });
  it.each([
    ['advanceTeamId', 7], ['advanceShared', false], ['localAdvance', { teamId: ADV.berg }], ['localAdvance', 'kaputt'],
  ])('ungültiges %s wird weggelassen, das Spiel bleibt gültig', (key, value) => {
    const parsed = MatchSchema.parse({ ...base, [key]: value });
    expect(parsed.id).toBe(ADV.hf1);
    expect((parsed as Record<string, unknown>)[key]).toBeUndefined();
  });
});

describe('Kopie, Import', () => {
  const voll = withFields({ advanceTeamId: ADV.berg, advanceShared: true, localAdvance: LOCAL });

  it('eine Turnier-Kopie trägt keine Festlegung', () => {
    let n = 0;
    const copy = copyTeamsAndMatches(voll, () => testUuid((n += 1)));
    for (const match of copy.matches) {
      expect([match.advanceTeamId, match.advanceShared, match.localAdvance]).toEqual([undefined, undefined, undefined]);
    }
  });

  it('der Datei-Import übernimmt keines der Felder', () => {
    const datei = {
      title: 'Aus der Datei', date: '2026-11-28', startTime: '10:00',
      teams: [{ id: 'n', name: 'FC Nord' }, { id: 'b', name: 'DJK Berg' }],
      matches: [{ round: 1, field: 1, teamA: 'n', teamB: 'b', advanceTeamId: ADV.berg, advanceShared: true, localAdvance: LOCAL }],
    };
    const result = validateAndParseTournamentImport(JSON.stringify(datei), 'json');
    expect(result.errors).toEqual([]);
    expect(result.tournament?.matches).toHaveLength(1);
    const text = JSON.stringify(result.tournament);
    expect(text).not.toContain('Grund-geheim');
    expect(text).not.toContain('advanceTeamId');
    expect(text).not.toContain('advanceShared');
  });
});
