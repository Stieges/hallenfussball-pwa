/**
 * @W3-057 Nach dem Entfernen eines Teams darf „SR neu verteilen“ es nicht wieder einteilen, auch wenn es im Spiel davor
 * auf demselben Feld gespielt hat. Ein anderes freies Team pfeift dann (@W3-010: offen bleibt nur, wenn keines frei ist).
 */
import { describe, expect, it } from 'vitest';
import type { Match, Team, Tournament } from '../../../../types/tournament';
import { teamSlot } from '../../../../core/models/matchSlot';
import { testUuid } from '../../../../test/testIds';
import { redistributeOpenReferees } from '../refereeRedistribution';

const teams = (removed: boolean): Team[] => ['FC Nord', 'SV Süd', 'TSV West', 'DJK Ost'].map(
  (name, i) => ({ id: testUuid(i + 1), name, ...(i === 2 && removed ? { isRemoved: true } : {}) }),
);

const at = (minute: number): Date => new Date(Date.UTC(2027, 0, 9, 9, minute));

const matches: Match[] = [
  { id: 'gespielt', round: 1, field: 1, slot: 0, scheduledTime: at(0), slotA: teamSlot(testUuid(3)), slotB: teamSlot(testUuid(4)), matchStatus: 'finished', scoreA: 1, scoreB: 0 },
  { id: 'offen', round: 2, field: 1, slot: 1, scheduledTime: at(15), slotA: teamSlot(testUuid(1)), slotB: teamSlot(testUuid(2)) },
];

const patchesFor = (removed: boolean) => redistributeOpenReferees({
  teams: teams(removed), matches, refereeConfig: { mode: 'teams' }, groupPhaseGameDuration: 10,
} as Partial<Tournament> as Tournament).step?.patches ?? [];

describe('@W3-057 „SR neu verteilen“ im Modus „Teams pfeifen“', () => {
  it('@W3-057 das entfernte Team wird nicht wieder eingeteilt', () => {
    expect(patchesFor(true).map((p) => [p.matchId, p.referee])).toEqual([['offen', 4]]);
  });

  it('Gegenfall: ohne Entfernen pfeift es das nächste Spiel', () => {
    expect(patchesFor(false).map((p) => [p.matchId, p.referee])).toEqual([['offen', 3]]);
  });
});
