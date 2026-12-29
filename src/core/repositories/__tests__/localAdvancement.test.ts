/**
 * „Weiterkommen festlegen“ ohne Konto: derselbe Ablauf wie `set_advancement` am Server, nur auf diesem Gerät (hf-pt8f).
 * @TM-231, @TM-233, @TM-079, @TM-081, @TM-236, @TM-237, @ET-004, @ET-006. Reihenfolge der Ablehnungen wie in der Migration
 * `20261229_001`.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Tournament } from '../../../types/tournament';
import { ADVANCEMENT_REJECTIONS, type AdvancementChoice, type SetAdvancementRequest } from '../../models/advancement';
import { teamSlot } from '../../models/matchSlot';
import type { EngineOverlayFields } from '../../match/client';
import { ADV, CTX_HF1, CTX_PLATZ5, advancementTournament, engineEvent, fieldsFrom, forfeit, matchById, resultOfHf1 } from '../../../test/advancementKit';
import { applySetAdvancement } from '../localAdvancement';

const log = [forfeit(CTX_HF1, 'both')];
const state = (...extra: [string, EngineOverlayFields][]): Map<string, EngineOverlayFields> =>
  new Map<string, EngineOverlayFields>([[ADV.hf1, fieldsFrom(CTX_HF1, log)], ...extra]);

const BERG: AdvancementChoice = { teamId: ADV.berg };
const NORD: AdvancementChoice = { teamId: ADV.nord };

function request(patch: Partial<SetAdvancementRequest> = {}): SetAdvancementRequest {
  return { matchId: ADV.hf1, choice: BERG, reason: 'Los', localState: state(), ...patch };
}

const run = (t: Tournament, patch: Partial<SetAdvancementRequest> = {}) => applySetAdvancement(t, request(patch));
const written = (t: Tournament, patch: Partial<SetAdvancementRequest> = {}): Tournament => {
  const change = run(t, patch);
  expect(change.result).toEqual({ status: 'ok', alreadyApplied: false });
  if (!change.tournament) { throw new Error('Testlage: nichts geschrieben'); }
  return change.tournament;
};
const removed = (t: Tournament, id: string): Tournament =>
  ({ ...t, teams: t.teams.map((team) => (team.id === id ? { ...team, isRemoved: true } : team)) });
const rejected = (t: Tournament, patch: Partial<SetAdvancementRequest>, result: Record<string, unknown>): void => {
  const change = run(t, patch);
  expect(change.result).toMatchObject({ status: 'rejected', ...result });
  expect(change.tournament).toBeUndefined();
};

describe('Festlegen ohne Konto', () => {
  it('@TM-231 DJK Berg: Eintrag mit Grund und Wertung am Spiel, Berg ins Finale, FC Nord ins Spiel um Platz 3; kein Stand, kein Status, keine Version', () => {
    const before = advancementTournament({ version: 4 });
    const after = written(before);
    expect(matchById(after, ADV.hf1).localAdvance).toEqual({ teamId: ADV.berg, reason: 'Los', forfeitEventId: log[0].id });
    expect(matchById(after, ADV.finale).slotA).toEqual({ kind: 'team', teamId: ADV.berg, resolvedFrom: resultOfHf1('winner') });
    expect(matchById(after, ADV.platz3).slotA).toEqual({ kind: 'team', teamId: ADV.nord, resolvedFrom: resultOfHf1('loser') });
    const hf = matchById(after, ADV.hf1);
    expect(hf.matchStatus).toBe('scheduled');
    expect([hf.scoreA, hf.scoreB, hf.decidedBy, hf.advanceTeamId]).toEqual([undefined, undefined, undefined, undefined]);
    expect(after.version).toBe(4);
  });

  it('@TM-233 ändern auf FC Nord mit neuem Grund: Folgespiele neu besetzt', () => {
    const after = written(written(advancementTournament()), { choice: NORD, expected: BERG, reason: 'Verwechslung' });
    expect(matchById(after, ADV.hf1).localAdvance).toMatchObject({ teamId: ADV.nord, reason: 'Verwechslung' });
    expect(matchById(after, ADV.finale).slotA).toMatchObject({ teamId: ADV.nord });
    expect(matchById(after, ADV.platz3).slotA).toMatchObject({ teamId: ADV.berg });
  });

  it('@ET-004 Spiel um Platz 5: geteilt und zurück zur Reihenfolge', () => {
    const wertung = [forfeit(CTX_PLATZ5, 'both')];
    const platz5 = { matchId: ADV.platz5, localState: new Map([[ADV.platz5, fieldsFrom(CTX_PLATZ5, wertung)]]) };
    const geteilt = written(advancementTournament(), { ...platz5, choice: { shared: true } });
    expect(matchById(geteilt, ADV.platz5).localAdvance).toEqual({ shared: true, reason: 'Los', forfeitEventId: wertung[0].id });
    const reihenfolge = written(geteilt, { ...platz5, choice: { teamId: ADV.ufer }, expected: { shared: true } });
    expect(matchById(reihenfolge, ADV.platz5).localAdvance).toMatchObject({ teamId: ADV.ufer });
    expect(matchById(reihenfolge, ADV.platz5).localAdvance).not.toHaveProperty('shared');
  });

  it('@TM-081 Grund mit Leerzeichen am Rand wird getrimmt gespeichert; 500 Zeichen gehen', () => {
    expect(matchById(written(advancementTournament(), { reason: '  Los  ' }), ADV.hf1).localAdvance?.reason).toBe('Los');
    expect(written(advancementTournament(), { reason: 'x'.repeat(500) })).toBeDefined();
  });

  it('nach neuer Wertung gilt ein alter Eintrag als „nichts festgelegt“', () => {
    const neu = [...log, engineEvent('REOPEN'), forfeit(CTX_HF1, 'both')];
    const after = written(written(advancementTournament()), { choice: NORD, localState: new Map([[ADV.hf1, fieldsFrom(CTX_HF1, neu)]]) });
    expect(matchById(after, ADV.hf1).localAdvance).toMatchObject({ teamId: ADV.nord, forfeitEventId: neu[2].id });
  });

  it('von Hand besetzte Finalseite bleibt stehen', () => {
    const t = advancementTournament();
    const hand = { ...t, matches: t.matches.map((m) => (m.id === ADV.finale ? { ...m, slotA: teamSlot(ADV.ost) } : m)) };
    expect(matchById(written(hand), ADV.finale).slotA).toEqual(teamSlot(ADV.ost));
  });
});

describe('Ablehnungen ohne Konto', () => {
  const nachBerg = (): Tournament => written(advancementTournament());

  it('die Codes und ihre Reihenfolge stimmen mit der Funktion am Server überein', () => {
    const sql = readFileSync(resolve(__dirname, '../../../../supabase/migrations/20261229_001_weiterkommen_festlegen.sql'), 'utf8');
    const fn = sql.slice(sql.indexOf('CREATE OR REPLACE FUNCTION public.set_advancement'), sql.indexOf('COMMENT ON FUNCTION public.set_advancement'));
    const codes = [...fn.matchAll(/'code', '([A-Z_]+)'/g)].map((m) => m[1]).filter((code) => code !== 'ALREADY_APPLIED');
    expect([...ADVANCEMENT_REJECTIONS]).toEqual(codes);
  });

  it('INVALID_INPUT: Team und geteilt zugleich oder keines – vor allem anderen', () => {
    rejected(advancementTournament(), { choice: { teamId: ADV.berg, shared: true } as unknown as AdvancementChoice, reason: '' }, { code: 'INVALID_INPUT' });
    rejected(advancementTournament(), { choice: {} as AdvancementChoice }, { code: 'INVALID_INPUT' });
  });

  it.each([['leer', ''], ['Leerzeichen', '   '], ['Tabulator und Zeilenumbruch', '\t\n '], ['501 Zeichen', 'x'.repeat(501)]])(
    '@TM-081 REASON_REQUIRED: %s', (_name, reason) => {
      rejected(advancementTournament(), { reason }, { code: 'REASON_REQUIRED' });
    });

  it('REASON_REQUIRED vor TOURNAMENT_FINISHED', () => {
    rejected({ ...advancementTournament(), lifecycleStatus: 'finished' }, { reason: ' ' }, { code: 'REASON_REQUIRED' });
  });

  it('TOURNAMENT_FINISHED vor NOT_APPLICABLE', () => {
    const fertig = { ...advancementTournament(), lifecycleStatus: 'finished' as const };
    rejected(fertig, {}, { code: 'TOURNAMENT_FINISHED' });
    rejected(fertig, { matchId: ADV.gruppe, localState: new Map([[ADV.gruppe, fieldsFrom(CTX_HF1, [])]]) }, { code: 'TOURNAMENT_FINISHED' });
  });

  it('NOT_APPLICABLE: Gruppenspiel, einseitige Wertung, zurückgenommene Wertung', () => {
    rejected(advancementTournament(), { matchId: ADV.gruppe, localState: new Map([[ADV.gruppe, fieldsFrom(CTX_HF1, log)]]) }, { code: 'NOT_APPLICABLE' });
    rejected(advancementTournament(), { localState: new Map([[ADV.hf1, fieldsFrom(CTX_HF1, [forfeit(CTX_HF1, 'A', 0, 2)])]]) }, { code: 'NOT_APPLICABLE' });
    rejected(advancementTournament(), { localState: new Map([[ADV.hf1, fieldsFrom(CTX_HF1, [...log, engineEvent('REOPEN')])]]) }, { code: 'NOT_APPLICABLE' });
  });

  it('@ET-006 SHARE_NOT_ALLOWED im Halbfinale (vor TEAM_REMOVED)', () => {
    rejected(removed(advancementTournament(), ADV.nord), { choice: { shared: true } }, { code: 'SHARE_NOT_ALLOWED' });
  });

  it('TEAM_NOT_IN_MATCH vor TEAM_REMOVED', () => {
    rejected(removed(advancementTournament(), ADV.nord), { choice: { teamId: ADV.sued } }, { code: 'TEAM_NOT_IN_MATCH' });
  });

  it('@TM-237 TEAM_REMOVED nennt das entfernte Team, auch wenn das andere gewählt wurde', () => {
    rejected(removed(advancementTournament(), ADV.nord), {}, { code: 'TEAM_REMOVED', teamId: ADV.nord });
  });

  it('ALREADY_APPLIED: gleiche Wahl noch einmal ist ok, nichts wird geschrieben', () => {
    const change = run(nachBerg(), { reason: 'egal', expected: BERG });
    expect(change.result).toEqual({ status: 'ok', alreadyApplied: true });
    expect(change.tournament).toBeUndefined();
  });

  it('@TM-236 DECIDED_ELSEWHERE nennt den geltenden Stand', () => {
    rejected(nachBerg(), { choice: NORD }, { code: 'DECIDED_ELSEWHERE', teamId: ADV.berg, shared: false });
  });

  it('@TM-079 @TM-233 FOLLOW_UP_STARTED nennt das Finale', () => {
    const t = nachBerg();
    const laeuft = { ...t, matches: t.matches.map((m) => (m.id === ADV.finale ? { ...m, matchStatus: 'running' as const } : m)) };
    rejected(laeuft, { choice: NORD, expected: BERG }, { code: 'FOLLOW_UP_STARTED', matchId: ADV.finale });
  });

  it('@TM-079 Finale läuft nur laut Einträgen auf dem Gerät → trotzdem FOLLOW_UP_STARTED, nichts neu besetzt', () => {
    const t = nachBerg();
    const ctx = { matchId: ADV.finale, teamAId: ADV.berg, teamBId: ADV.sued };
    const rules = { sections: 1, sectionSeconds: 600, breakSeconds: 0, knockout: true, tiebreak: null, overtimeSeconds: 0, shootersPerTeam: 0, suddenDeathAfter: 0, penaltySeconds: 0 };
    const laufend = fieldsFrom(ctx, [engineEvent('MATCH_START', { rules }, { section: 1, clockMs: 0 })]);
    rejected(t, { choice: NORD, expected: BERG, localState: state([ADV.finale, laufend]) }, { code: 'FOLLOW_UP_STARTED', matchId: ADV.finale });
  });

  it('Gegenbeispiel: das begonnene Folgespiel hat schon das Team, das die Wahl ergäbe → erlaubt', () => {
    const t = nachBerg();
    const laeuft = { ...t, matches: t.matches.map((m) => (m.id === ADV.finale ? { ...m, matchStatus: 'running' as const } : { ...m, localAdvance: undefined })) };
    expect(run(laeuft, {}).result).toEqual({ status: 'ok', alreadyApplied: false });
  });

  it('nichts lesbar: ohne Stand des Geräts wird geworfen, nichts geschrieben', () => {
    expect(() => run(advancementTournament(), { localState: undefined })).toThrow();
    expect(() => run(advancementTournament(), { localState: new Map() })).toThrow();
  });
});

describe('@TM-234 Wertung zurück und erneut „beide“, das Spiel um Platz 3 läuft schon (ohne Konto)', () => {
  const laeuft = (): Tournament => {
    const decided = written(advancementTournament());
    return { ...decided, matches: decided.matches.map((m) => (m.id === ADV.platz3 ? { ...m, matchStatus: 'running' } : m)) };
  };
  const neu = [forfeit(CTX_HF1, 'both')];
  const nachher = (): Map<string, EngineOverlayFields> => new Map([[ADV.hf1, fieldsFrom(CTX_HF1, neu)]]);

  it('DJK Berg lässt sich festlegen, das Finale wird besetzt', () => {
    const after = written(laeuft(), { localState: nachher() });
    expect(matchById(after, ADV.hf1).localAdvance).toMatchObject({ teamId: ADV.berg, forfeitEventId: neu[0].id });
    expect(matchById(after, ADV.finale).slotA).toMatchObject({ teamId: ADV.berg });
  });

  it('Gegenprobe: FC Nord steht schon im laufenden Spiel um Platz 3 → abgelehnt', () => {
    rejected(laeuft(), { choice: NORD, localState: nachher() }, { code: 'FOLLOW_UP_STARTED', matchId: ADV.platz3 });
  });
});
