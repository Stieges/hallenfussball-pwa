/**
 * Ohne Konto: Folgeseiten nach einem geänderten Ergebnis (hf-pt8f, PR 1).
 * @TM-238 Rücknahme leert den Platz, @TM-070 anderer Sieger besetzt neu, @TM-159 angepfiffenes Folgespiel behält seine Teams.
 */
import { describe, it, expect } from 'vitest';
import type { Match, Tournament } from '../../../types/tournament';
import { createMockMatch, createMockTournament } from '../../../test/factories';
import { resultOf, slots, testUuid, vs } from '../../../test/matchSlotFixtures';
import { pendingSlot, resolveSlot, teamSlot } from '../../models/matchSlot';
import type { SlotSource } from '../../models/schemas/MatchSlotSchema';
import { followUpUpdatesWithoutServer } from '../koSlotUpdates';

const NORD = testUuid(1);
const BERG = testUuid(2);
const SUED = testUuid(3);
const WEST = testUuid(4);
const HF1 = '00000000-0000-4000-8000-0000000025a1';
const HF2 = '00000000-0000-4000-8000-0000000025a2';
const FINALE = 'finale';
const PLATZ3 = 'platz-3';

const sieger = (matchId: string): SlotSource => ({ kind: 'matchResult', matchId, role: 'winner' });
const verlierer = (matchId: string): SlotSource => ({ kind: 'matchResult', matchId, role: 'loser' });

const offen: Partial<Match> = { scoreA: undefined, scoreB: undefined, matchStatus: 'scheduled' };
const nordGewinnt: Partial<Match> = { scoreA: 2, scoreB: 0, matchStatus: 'finished' };
const bergGewinnt: Partial<Match> = { scoreA: 0, scoreB: 2, matchStatus: 'finished' };

function turnier(hf1: Partial<Match>, finale: Partial<Match> = {}, platz3: Partial<Match> = {}, extra: Partial<Tournament> = {}): Tournament {
  const matches: Match[] = [
    createMockMatch({ id: HF1, matchNumber: 11, group: undefined, phase: 'semifinal', isFinal: true, ...vs(NORD, BERG), matchStatus: 'scheduled', ...hf1 }),
    createMockMatch({ id: PLATZ3, matchNumber: 13, group: undefined, phase: 'final', isFinal: true, finalType: 'thirdPlace', ...slots(resolveSlot(verlierer(HF1), BERG), resultOf(HF2, 'loser')), matchStatus: 'scheduled', ...platz3 }),
    createMockMatch({ id: FINALE, matchNumber: 14, group: undefined, phase: 'final', isFinal: true, finalType: 'final', ...slots(resolveSlot(sieger(HF1), NORD), resultOf(HF2, 'winner')), matchStatus: 'scheduled', ...finale }),
  ];
  return createMockTournament({ id: 'T', teams: [], matches, ...extra });
}

const updatesFor = (t: Tournament, ids: string[] = [HF1]) =>
  Object.fromEntries(followUpUpdatesWithoutServer(t, ids).map(({ id, ...rest }) => [id, rest]));

describe('followUpUpdatesWithoutServer', () => {
  it('@TM-238: Halbfinale nicht mehr beendet → Finale zeigt „Sieger Halbfinale 1“, Platz 3 „Verlierer Halbfinale 1“', () => {
    expect(updatesFor(turnier(offen))).toEqual({
      [FINALE]: { slotA: pendingSlot(sieger(HF1)) },
      [PLATZ3]: { slotA: pendingSlot(verlierer(HF1)) },
    });
  });

  it('@TM-070: beendet mit anderem Sieger → beide Folgespiele getauscht', () => {
    expect(updatesFor(turnier(bergGewinnt))).toEqual({
      [FINALE]: { slotA: resolveSlot(sieger(HF1), BERG) },
      [PLATZ3]: { slotA: resolveSlot(verlierer(HF1), NORD) },
    });
  });

  it('„beide nicht angetreten“ nach einseitiger Wertung → beide Folgeseiten offen', () => {
    expect(updatesFor(turnier({ scoreA: 0, scoreB: 0, matchStatus: 'finished', forfeitAbsent: 'both' }))).toEqual({
      [FINALE]: { slotA: pendingSlot(sieger(HF1)) },
      [PLATZ3]: { slotA: pendingSlot(verlierer(HF1)) },
    });
  });

  it('Spielstand ohne Ende (fortgesetzt, 2:0) zählt nicht als Ergebnis → Platz wird geleert, nicht neu gefüllt', () => {
    expect(updatesFor(turnier({ scoreA: 2, scoreB: 0, matchStatus: 'running' }))[FINALE]).toEqual({ slotA: pendingSlot(sieger(HF1)) });
  });

  it.each([
    ['läuft', { matchStatus: 'running' }],
    ['beendet', { scoreA: 1, scoreB: 0, matchStatus: 'finished' }],
    ['gewertet', { scoreA: 2, scoreB: 0, matchStatus: 'finished', forfeitAbsent: 'B' }],
  ] as const)('@TM-159 Gegenbeispiel: Folgespiel %s → behält seine Teams', (_name, stand) => {
    const updates = updatesFor(turnier(offen, stand, stand));
    expect(updates).toEqual({});
  });

  it('Gegenbeispiel: von Hand besetzte Seite bleibt', () => {
    const hand = slots(teamSlot(SUED), resultOf(HF2, 'winner'));
    const assigned = slots({ kind: 'team', teamId: SUED, resolvedFrom: sieger(HF1), assignedBy: testUuid(9) }, resultOf(HF2, 'loser'));
    expect(updatesFor(turnier(offen, hand, assigned))).toEqual({});
  });

  it('Gegenbeispiel: Herkunft aus einem anderen Spiel bleibt', () => {
    const other = slots(resolveSlot(sieger(HF2), SUED), resultOf(HF1, 'winner'));
    expect(updatesFor(turnier(offen, other, other))).toEqual({});
  });

  it('Gegenbeispiel: aus einem Gruppenplatz besetzte Seite bleibt', () => {
    const gruppe = slots(resolveSlot({ kind: 'groupRank', group: 'A', rank: 1 }, SUED), resultOf(HF2, 'winner'));
    expect(updatesFor(turnier(offen, gruppe, gruppe))).toEqual({});
  });

  it('Gegenbeispiel: gleiches Team wie bisher → nichts zu schreiben', () => {
    expect(followUpUpdatesWithoutServer(turnier(nordGewinnt), [HF1])).toEqual([]);
  });

  it('Gegenbeispiel: abgeschlossenes Turnier → nichts', () => {
    expect(followUpUpdatesWithoutServer(turnier(offen, {}, {}, { lifecycleStatus: 'finished' }), [HF1])).toEqual([]);
    expect(followUpUpdatesWithoutServer(turnier(offen, {}, {}, { lifecycleStatus: 'cancelled' }), [HF1])).toEqual([]);
  });

  it('führt je Spiel und Seite zusammen: Seite A wird geleert, Seite B im selben Lauf besetzt', () => {
    const t = turnier(offen, { ...slots(resolveSlot(sieger(HF1), NORD), resultOf(HF2, 'winner')) });
    const hf2 = createMockMatch({ id: HF2, matchNumber: 12, group: undefined, phase: 'semifinal', isFinal: true, ...vs(SUED, WEST), scoreA: 3, scoreB: 1, matchStatus: 'finished' });
    const updates = updatesFor({ ...t, matches: [hf2, ...t.matches] });
    expect(updates[FINALE]).toEqual({ slotA: pendingSlot(sieger(HF1)), slotB: resolveSlot(sieger(HF2), SUED) });
    expect(updates[PLATZ3]).toEqual({ slotA: pendingSlot(verlierer(HF1)), slotB: resolveSlot(verlierer(HF2), WEST) });
  });
});
