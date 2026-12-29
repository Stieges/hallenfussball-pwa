/**
 * Gruppeneinteilung vor dem Erzeugen eines Plans (@GB-016, @GB-024 bis @GB-026). Rein, ohne React.
 *
 * Eine geänderte Gruppenzahl löst die Einteilung auf (`withGroupCount`). Ein NEUER Plan entsteht nur, wenn die
 * Einteilung zur eingestellten Zahl passt (`assertGroupAssignment`). Vorhandene Pläne und Altbestände bleiben
 * unberührt: der Spielplan-Erzeuger selbst prüft nicht.
 */
import type { Team, Tournament } from '../../types/tournament';
import { generateGroupLabels } from '../../utils/groupHelpers';

export type GroupAssignmentProblem =
  | { kind: 'tooFewTeams' }
  | { kind: 'unassigned'; count: number }
  /** `groups` = Gruppen ohne Teams bzw. mit nur einem Team. */
  | { kind: 'countMismatch'; groups: string[] }
  | { kind: 'singleTeam'; groups: string[] };

type GroupData = Partial<Pick<Tournament, 'groupSystem' | 'numberOfGroups' | 'teams' | 'groups'>>;

/** Buchstabe der eigenen Reihe (A, B, … AA). Namen aus einem Import („Rot“, „1“) sind keine. */
const SERIES_LABEL = /^[A-Z]{1,2}$/;

const activeTeamsOf = (data: GroupData): Team[] => (data.teams ?? []).filter((team) => !team.isRemoved);

/** Erster Grund, aus dem die Einteilung nicht zur Gruppenzahl passt; null, wenn sie passt. */
export function groupAssignmentProblem(data: GroupData): GroupAssignmentProblem | null {
  const groupCount = data.numberOfGroups;
  if (data.groupSystem !== 'groupsAndFinals' || !groupCount || groupCount < 1) { return null; }

  const teams = activeTeamsOf(data);
  if (teams.length < 2 * groupCount) { return { kind: 'tooFewTeams' }; }

  const labels = generateGroupLabels(groupCount);
  const used = [...new Set(teams.map((team) => team.group).filter((group): group is string => Boolean(group)))];
  // Buchstaben jenseits der Zahl gehören nicht dazu; eigene Namen gelten, solange ihre Zahl passt.
  const accepted = [
    ...used.filter((group) => labels.includes(group)),
    ...used.filter((group) => !SERIES_LABEL.test(group)),
  ].slice(0, groupCount);
  const sizeOf = (group: string): number => teams.filter((team) => team.group === group).length;

  const unassigned = teams.length - accepted.reduce((sum, group) => sum + sizeOf(group), 0);
  if (unassigned > 0) { return { kind: 'unassigned', count: unassigned }; }
  if (accepted.length < groupCount) {
    const empty = labels.filter((label) => !accepted.includes(label)).slice(0, groupCount - accepted.length);
    return { kind: 'countMismatch', groups: empty };
  }
  const single = accepted.filter((group) => sizeOf(group) < 2);
  return single.length > 0 ? { kind: 'singleTeam', groups: single } : null;
}

/** Deutscher Kurztext für die Schrittprüfung (`validateStep`); die Oberfläche übersetzt selbst. */
export function describeGroupAssignment(problem: GroupAssignmentProblem): string {
  switch (problem.kind) {
    case 'tooFewTeams': return 'Zu wenige Teams: Jede Gruppe braucht mindestens 2.';
    case 'unassigned': return `${String(problem.count)} Teams ohne Gruppe`;
    case 'countMismatch': return `Gruppe ${problem.groups.join(', ')} hat keine Teams`;
    case 'singleTeam': return `Gruppe ${problem.groups.join(', ')} hat nur 1 Team`;
  }
}

export class GroupAssignmentError extends Error {
  constructor(readonly problem: GroupAssignmentProblem) {
    super(`Group assignment does not match the group count: ${problem.kind}`);
    this.name = 'GroupAssignmentError';
  }
}

export function assertGroupAssignment(data: GroupData): void {
  const problem = groupAssignmentProblem(data);
  if (problem) { throw new GroupAssignmentError(problem); }
}

/**
 * Neue Gruppenzahl: alle Teams (auch entfernte) verlieren ihre Gruppe, die Gruppenliste wird gekürzt oder ergänzt
 * (Name und Feldzuordnung bleibender Gruppen bleiben). Dieselbe Zahl ändert nichts (@GB-016).
 */
export function withGroupCount<T extends GroupData>(data: T, groupCount: number): T {
  if (data.numberOfGroups === groupCount) { return data; }
  const groups = data.groups;
  return {
    ...data,
    numberOfGroups: groupCount,
    teams: data.teams?.map(({ group: _group, ...team }) => team),
    groups: groups && [
      ...groups.slice(0, groupCount),
      ...generateGroupLabels(groupCount).slice(groups.length).map((id) => ({ id })),
    ],
  };
}

/** Aktive Teams reihum auf die Gruppen A, B, … verteilen; entfernte bleiben, wie sie sind. */
export function distributeEvenly(data: GroupData): Team[] {
  const labels = generateGroupLabels(data.numberOfGroups ?? 2);
  let next = 0;
  return (data.teams ?? []).map((team) => (team.isRemoved ? team : { ...team, group: labels[next++ % labels.length] }));
}
