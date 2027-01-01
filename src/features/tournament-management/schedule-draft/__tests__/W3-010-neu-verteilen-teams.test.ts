/** „Schiedsrichter neu verteilen“ bei „Teams pfeifen“: offene Spiele (@W3-010), laufende und abgesetzte (@W3-034, @W3-045). */
import { describe, it, expect } from 'vitest';
import type { Match, Tournament } from '../../../../types/tournament';
import { createMockMatch, createMockTeams, createMockTournament } from '../../../../test/factories';
import { teamSlot } from '../../../../core/models/matchSlot';
import { redistributeOpenReferees } from '../refereeRedistribution';
import { openRefereeCount } from '../openRefereeCount';
import { applyDraftSteps } from '../draftSteps';
import { at } from './draftFixture';

const teams = createMockTeams(6, 1);
const spiel = (n: number, paarung: [number, number], field: number, minute: number, mehr: Partial<Match> = {}): Match =>
  createMockMatch({
    id: `s${String(n)}`, matchNumber: n, round: n, field, scheduledTime: at(minute), referee: undefined, matchStatus: 'scheduled',
    slotA: teamSlot(teams[paarung[0] - 1].id), slotB: teamSlot(teams[paarung[1] - 1].id), ...mehr,
  });
const cup = (matches: Match[], anzahl = 6): Tournament => createMockTournament({
  teams: teams.slice(0, anzahl), matches, numberOfFields: 2, groupPhaseGameDuration: 10, groupPhaseBreakDuration: 2,
  refereeConfig: { mode: 'teams' },
});
const danach = (t: Tournament): Tournament => {
  const { step } = redistributeOpenReferees(t);
  return step ? applyDraftSteps(t, [step]).tournament : t;
};
const sr = (t: Tournament): Array<number | undefined> => t.matches.map((m) => m.referee ?? undefined);

/** 4 Teams, 2 Felder: jedes Team spielt in jedem Zeitfenster. */
const vierTeams = cup([[1, 2], [3, 4], [1, 3], [2, 4], [1, 4], [2, 3]].map((p, i) =>
  spiel(i + 1, p as [number, number], (i % 2) + 1, Math.floor(i / 2) * 12)), 4);

describe('@W3-010 neu verteilen bei „Teams pfeifen“', () => {
  it('4 Teams, 2 Felder: 6 Spiele bleiben offen und werden gezählt', () => {
    expect(openRefereeCount(danach(vierTeams))).toBe(6);
  });

  it('angepfiffene und abgesetzte Spiele zählen nicht als offen', () => {
    const t = { ...vierTeams, matches: vierTeams.matches.map((m, i) => (i === 0 ? { ...m, matchStatus: 'running' as const } : i === 1 ? { ...m, matchStatus: 'skipped' as const } : m)) };
    expect(openRefereeCount(t)).toBe(4);
  });

  it('@W3-052 „Keine“: Finalspiele zählen nicht', () => {
    const final = spiel(1, [1, 2], 1, 0, { isFinal: true, phase: 'final' });
    expect(openRefereeCount({ ...cup([final]), refereeConfig: { mode: 'teams', finalsRefereeMode: 'none' } })).toBe(0);
    expect(openRefereeCount(cup([final]))).toBe(1);
  });

  it('@W3-007 ein laufendes Spiel ohne Schiedsrichter bleibt ohne, seine Teams pfeifen nicht gleichzeitig', () => {
    const t = cup([
      spiel(1, [1, 2], 1, 0, { matchStatus: 'running' }),
      spiel(2, [3, 4], 2, 0),
    ]);
    const neu = danach(t);
    expect(neu.matches[0].referee).toBeUndefined();
    expect([5, 6]).toContain(neu.matches[1].referee);
  });

  it('@W3-045 der Schiedsrichter eines laufenden Spiels zählt als belegt', () => {
    const t = cup([spiel(1, [1, 2], 1, 0, { matchStatus: 'running', referee: 5 }), spiel(2, [3, 4], 2, 0)]);
    expect(sr(danach(t))).toEqual([5, 6]);
  });

  it('@W3-034 ein abgesetztes Spiel behält seinen Schiedsrichter und hält niemanden fest', () => {
    const t = cup([spiel(1, [5, 6], 1, 0, { matchStatus: 'skipped', referee: 1 }), spiel(2, [3, 4], 2, 0)]);
    const neu = danach(t);
    expect(neu.matches[0].referee).toBe(1);
    expect(neu.matches[1].referee).toBe(1);
  });
});
