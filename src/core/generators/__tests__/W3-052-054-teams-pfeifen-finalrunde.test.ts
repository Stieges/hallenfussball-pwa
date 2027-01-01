/** „Teams pfeifen“ in der Finalrunde: @W3-052 (Einstellung wirkt), @W3-054 (wer noch spielen könnte, pfeift nicht). */
import { describe, it, expect } from 'vitest';
import type { FinalsRefereeMode, RefereeConfig } from '../../../types/tournament';
import { groupRank, resultOf, slots, testUuid } from '../../../test/matchSlotFixtures';
import { isOpenRefereeGame } from '../refereeMatch';
import { nummer, seite, spiel, teamsAB, zuteilen, type Spiel } from './teamRefereeKit';

const finale = (slot: number, paarung: string, mehr: Partial<Spiel> = {}): Spiel => spiel(slot, paarung, { isFinal: true, phase: 'semifinal', ...mehr });

describe('@W3-052 die Einstellung für die Finalrunde wirkt', () => {
  const spiele = [spiel(0, 'AB', { phase: 'groupStage' }), finale(1, 'CD')];

  it.each<[string, FinalsRefereeMode | undefined]>([
    ['nichts gewählt', undefined],
    ['alter Wert „Ausgeschiedene Teams“', 'neutralTeams'],
    ['Unbeteiligte Teams', 'nonParticipatingTeams'],
  ])('%s: ein unbeteiligtes Team pfeift', (_name, finalsRefereeMode) => {
    const r = zuteilen(spiele, teamsAB(6), { mode: 'teams', finalsRefereeMode });
    expect(r.get('s1f1')).toBeDefined();
    expect([testUuid(3), testUuid(4)]).not.toContain(testUuid(r.get('s1f1')!));
  });

  it('„Keine“: das Finalspiel bleibt ohne und zählt nicht als offen', () => {
    const config: RefereeConfig = { mode: 'teams', finalsRefereeMode: 'none' };
    const r = zuteilen(spiele, teamsAB(6), config);
    expect(r.get('s1f1')).toBeUndefined();
    expect(isOpenRefereeGame(config, { ...spiele[1], referee: undefined })).toBe(false);
  });

  it('Gegenbeispiel: mit „Keine“ wird die Gruppenphase weiter besetzt und gezählt', () => {
    const config: RefereeConfig = { mode: 'teams', finalsRefereeMode: 'none' };
    expect(zuteilen(spiele, teamsAB(6), config).get('s0f1')).toBeDefined();
    expect(isOpenRefereeGame(config, { ...spiele[0], referee: undefined })).toBe(true);
  });

  it('Gegenbeispiel: ohne Wert zählt ein offenes Finalspiel; „Veranstalter“ kennt die Ausnahme nicht', () => {
    expect(isOpenRefereeGame({ mode: 'teams' }, spiele[1])).toBe(true);
    expect(isOpenRefereeGame({ mode: 'organizer', finalsRefereeMode: 'none' }, spiele[1])).toBe(true);
  });
});

describe('@W3-054 wer zur selben Zeit noch spielen könnte, pfeift nicht', () => {
  const offeneSeite = (slot: number, id: string, a: ReturnType<typeof groupRank>, b: ReturnType<typeof groupRank>): Spiel =>
    ({ id, field: 2, slot, phase: 'semifinal', isFinal: true, ...slots(a, b) });

  it('Sieger zweier Viertelfinals: alle vier möglichen Teams sind gesperrt', () => {
    const q3 = { ...finale(0, 'CD'), id: '00000000-0000-4000-9000-000000000003' };
    const q4 = { ...finale(0, 'EF', { field: 2 }), id: '00000000-0000-4000-9000-000000000004' };
    const hf2 = offeneSeite(1, 'hf2', resultOf(q3.id, 'winner'), resultOf(q4.id, 'winner'));
    const r = zuteilen([q3, q4, finale(1, 'AB'), hf2], teamsAB(8));
    expect([7, 8]).toContain(r.get('s1f1'));
    expect(r.get('hf2')).toBeUndefined();
  });

  it('Gruppenplatz: alle Teams der Gruppe sind gesperrt, halb offen auch das bekannte Team', () => {
    // Gruppe A = A, C, E, G · Gruppe B = B, D, F, H
    const hf2: Spiel = { id: 'hf2', field: 2, slot: 0, isFinal: true, slotA: seite('F'), slotB: groupRank('A', 1) };
    const r = zuteilen([finale(0, 'BD'), hf2], teamsAB(8, 2));
    expect(r.get('s0f1')).toBe(nummer('H'));
  });

  it('Vorgängerspiel unbekannt: niemand ist sicher frei', () => {
    const hf2 = offeneSeite(0, 'hf2', resultOf('00000000-0000-4000-9000-00000000000f', 'winner'), groupRank('A', 2));
    expect(zuteilen([finale(0, 'AB'), hf2], teamsAB(8)).get('s0f1')).toBeUndefined();
  });

  it('Gegenbeispiel: das offene Spiel läuft zu anderer Zeit', () => {
    const hf2 = offeneSeite(5, 'hf2', groupRank('A', 1), groupRank('B', 1));
    expect(zuteilen([finale(0, 'AB'), hf2], teamsAB(8, 2)).get('s0f1')).toBeDefined();
  });
});
