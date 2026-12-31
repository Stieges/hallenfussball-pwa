/**
 * @FU-156 (Nachtrag hf-4146): Die Teamreihenfolge wird seit dem Speichern von `sort_order` auf jedem Gerät dieselbe. Sie
 * entscheidet nie still über Weiterkommen oder Platz: Bei Gleichstand verlangt „Gruppe abschließen“ eine Entscheidung, in
 * jeder Reihenfolge (vgl. Befund C-FINALRUNDE-AUS-STILLEM-GLEICHSTAND).
 */
import { describe, expect, it } from 'vitest';
import type { Match, Team, Tournament } from '../../../types/tournament';
import { teamSlot } from '../../models/matchSlot';
import { testUuid } from '../../../test/testIds';
import { computeFinalStandings } from '../../standings/finalStandings';
import { prepareGroupCompletion } from '../GroupCompletionService';

const teams: Team[] = ['SV Süd', 'FC Nord', 'TSV West'].map((name, i) => ({ id: testUuid(i + 1), name }));
const matches: Match[] = [[0, 1], [1, 2], [2, 0]].map(([a, b], i) => ({
  id: testUuid(20 + i), round: i + 1, field: 1, slotA: teamSlot(teams[a].id), slotB: teamSlot(teams[b].id),
  scoreA: 0, scoreB: 0, matchStatus: 'finished',
}));
const tournament = (order: Team[]): Tournament => ({
  id: 't', teams: order, matches, groupSystem: 'roundRobin', pointSystem: { win: 3, draw: 1, loss: 0 },
  placementLogic: [{ id: 'points', label: 'Punkte', enabled: true }],
}) as unknown as Tournament;

describe('@FU-156 die Reihenfolge der Teams entscheidet keinen Gleichstand', () => {
  it.each([['wie eingetragen', teams], ['umgekehrt', [...teams].reverse()]])(
    '@FU-156 %s: kein Abschluss ohne Entscheidung, kein fester Endstand, alle auf Platz 1', (_name, order) => {
      expect(prepareGroupCompletion(tournament(order), '').code).toBe('DECISION_REQUIRED');
      const standings = computeFinalStandings(tournament(order));
      expect(standings.state).toBe('provisional');
      expect(standings.ranking.map((row) => row.place)).toEqual([1, 1, 1]);
    });
});
