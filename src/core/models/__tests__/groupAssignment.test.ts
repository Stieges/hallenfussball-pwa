/** @GB-024 (Gründe), @GB-016 (Verfall), @GB-025: reine Prüfung der Gruppeneinteilung. */
import { describe, it, expect } from 'vitest';
import { assertGroupAssignment, distributeEvenly, GroupAssignmentError, groupAssignmentProblem, withGroupCount } from '../groupAssignment';
import type { Team, Tournament } from '../../../types/tournament';

/** „AAB-“ = vier Teams: A, A, B, ohne Gruppe. */
const teams = (groups: string): Team[] =>
  groups.split('').map((g, i) => ({ id: `t${String(i)}`, name: `Team ${String(i)}`, ...(g === '-' ? {} : { group: g }) }));
const problem = (numberOfGroups: number, list: Team[], extra: Partial<Tournament> = {}) =>
  groupAssignmentProblem({ groupSystem: 'groupsAndFinals', numberOfGroups, teams: list, ...extra });

describe('@GB-024 – die Gründe', () => {
  it.each([
    [3, 'AAAAAABBBBBB', { kind: 'countMismatch', groups: ['C'] }],
    [2, 'AAAACCCC', { kind: 'unassigned', count: 4 }],
    [2, 'AAAABBB-', { kind: 'unassigned', count: 1 }],
    [3, 'AAABBC', { kind: 'singleTeam', groups: ['C'] }],
    [3, '-----', { kind: 'tooFewTeams' }],
    [3, 'AAAB', { kind: 'tooFewTeams' }],
  ])('%i Gruppen, „%s“', (count, groups, expected) => {
    expect(problem(count, teams(groups))).toEqual(expected);
  });

  it('passende Einteilung: kein Grund', () => {
    expect(problem(2, teams('ABABAB'))).toBeNull();
  });

  it('T9 eigene Namen aus dem Import gelten, solange ihre Zahl passt', () => {
    const rot = teams('AAAABBBB').map((t) => ({ ...t, group: t.group === 'A' ? 'Rot' : 'Blau' }));
    expect(problem(2, rot)).toBeNull();
    expect(problem(3, [...rot, ...teams('AA').map((t) => ({ ...t, id: `x${t.id}`, group: '1' }))])).toBeNull();
    expect(problem(3, rot)).toEqual({ kind: 'countMismatch', groups: ['A'] });
  });

  it('T10 5 Teams in 3 Gruppen: zu wenige; 6 Teams von Hand 3-2-1: eine Gruppe mit 1 Team', () => {
    expect(problem(3, teams('AABBC'))).toEqual({ kind: 'tooFewTeams' });
    expect(problem(3, teams('AAABBC'))).toEqual({ kind: 'singleTeam', groups: ['C'] });
  });

  it('T11 letzte Teams einer Gruppe gelöscht sperrt; entfernte Teams zählen nicht', () => {
    expect(problem(3, teams('AAABBB'))).toEqual({ kind: 'countMismatch', groups: ['C'] });
    const removed = teams('AABBC').map((t, i) => (i === 4 ? { ...t, isRemoved: true } : t));
    expect(problem(2, removed)).toBeNull();
  });

  it('ohne Finalrunden-System (Jeder gegen jeden) nie ein Grund', () => {
    expect(problem(3, teams('------'), { groupSystem: 'roundRobin' })).toBeNull();
  });

  it('assertGroupAssignment wirft GroupAssignmentError mit dem Grund', () => {
    const data = { groupSystem: 'groupsAndFinals' as const, numberOfGroups: 3, teams: teams('AAABBB') };
    expect(() => assertGroupAssignment(data)).toThrow(GroupAssignmentError);
  });
});

describe('@GB-016 – Verfall und gleichmäßige Verteilung', () => {
  it('neue Zahl: alle Teams (auch entfernte) verlieren die Gruppe, Gruppenliste wird gekürzt oder ergänzt', () => {
    const list = teams('AABB').map((t, i) => (i === 3 ? { ...t, isRemoved: true } : t));
    const data: Partial<Tournament> = {
      numberOfGroups: 2, teams: list, groups: [{ id: 'A', customName: 'Löwen' }, { id: 'B', allowedFieldIds: ['f1'] }],
    };
    const more = withGroupCount(data, 3);
    expect(more.teams?.map((t) => t.group)).toEqual([undefined, undefined, undefined, undefined]);
    expect(more.groups).toEqual([...(data.groups ?? []), { id: 'C' }]);
    expect(withGroupCount(data, 1).groups).toEqual([{ id: 'A', customName: 'Löwen' }]);
  });

  it('T6 gleiche Zahl: dasselbe Objekt', () => {
    const data: Partial<Tournament> = { numberOfGroups: 2, teams: teams('AB') };
    expect(withGroupCount(data, 2)).toBe(data);
  });

  it('verteilt reihum, entfernte Teams bleiben ohne Gruppe', () => {
    const list = teams('------').map((t, i) => (i === 0 ? { ...t, isRemoved: true } : t));
    expect(distributeEvenly({ teams: list, numberOfGroups: 2 }).map((t) => t.group)).toEqual([undefined, 'A', 'B', 'A', 'B', 'A']);
  });
});
