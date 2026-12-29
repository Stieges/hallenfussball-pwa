/** Grund, aus dem die Gruppeneinteilung nicht passt, in der Sprache der Oberfläche (@GB-024). */
import type { TFunction } from 'i18next';
import { GroupAssignmentError, type GroupAssignmentProblem } from '../../../core/models/groupAssignment';

export function groupAssignmentText(problem: GroupAssignmentProblem, t: TFunction<'wizard'>): string {
  switch (problem.kind) {
    case 'tooFewTeams':
      return t('groupAssignment.tooFewTeams');
    case 'unassigned':
      return t('groupAssignment.unassigned', { count: problem.count });
    default:
      return t(`groupAssignment.${problem.kind}`, { count: problem.groups.length, groups: problem.groups.join(', ') });
  }
}

/** Text zu einem Fehler der Einteilung; `null` bei jedem anderen Fehler. */
export function groupAssignmentErrorText(error: unknown, t: TFunction<'wizard'>): string | null {
  return error instanceof GroupAssignmentError ? groupAssignmentText(error.problem, t) : null;
}
