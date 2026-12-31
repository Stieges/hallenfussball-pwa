/**
 * Voraussichtliche Dauer bei Gruppen (mit und ohne Finalrunde) aus dem erzeugten Plan (@W4-051). Rein, ohne React.
 * Geplant wird wie in der Vorschau (`draftFrom` + `generateFullSchedule`), damit eingeplante Pausen, Halbzeiten und
 * die Final-Spielzeit dieselbe Endzeit ergeben. Ohne Teamliste stehen Platzhalter-Teams, ohne Zuteilung werden sie wie
 * bei „Automatisch zuteilen“ verteilt. null, wenn kein Plan erzeugbar ist (dann rechnet die Formel).
 */
import type { Team, Tournament } from '../../../types/tournament';
import { TournamentCreationService } from '../../../core/services/TournamentCreationService';
import { generateFullSchedule } from '../../../core/generators';
import { withEffectiveFinals } from '../../../core/generators/finalsChoice';
import type { GeneratedSchedule } from '../../../core/generators/scheduleTypes';
import { distributeEvenly, groupAssignmentProblem } from '../../../core/models/groupAssignment';
import { teamsFor } from './roundCountEstimate';

export interface PhaseEstimate {
  matches: number;
  /** Minuten vom ersten Anstoß bis zum letzten Ende des Abschnitts. */
  minutes: number;
}

export interface GroupPlanEstimate {
  durationMinutes: number;
  group: PhaseEstimate;
  finals: PhaseEstimate;
}

/** Die echte Zuteilung zählt nur, wenn sie zur Gruppenzahl passt; sonst gilt die gleichmäßige Verteilung. */
function groupedTeams(formData: Partial<Tournament>, teamCount: number, groupCount: number): Team[] | null {
  const data = { groupSystem: formData.groupSystem, numberOfGroups: groupCount, teams: teamsFor(formData, teamCount) };
  const problem = groupAssignmentProblem(data);
  if (!problem) { return data.teams; }
  return problem.kind === 'tooFewTeams' ? null : distributeEvenly(data);
}

function phaseOf(schedule: GeneratedSchedule, name: string): PhaseEstimate {
  const phase = schedule.phases.find((candidate) => candidate.name === name);
  if (!phase) { return { matches: 0, minutes: 0 }; }
  return { matches: phase.matches.length, minutes: Math.round((phase.endTime.getTime() - phase.startTime.getTime()) / 60_000) };
}

/** Schätzung und Dauerwarnung fragen denselben Eingabestand an; der Planer soll dafür nur einmal laufen. */
const cache = new WeakMap<Partial<Tournament>, GroupPlanEstimate | null>();

/** Ob sich für diese Eingaben überhaupt ein Plan mit Gruppen rechnen lässt. */
export function needsGroupPlan(formData: Partial<Tournament>): boolean {
  return formData.groupSystem === 'groupsAndFinals' && (formData.numberOfTeams ?? 0) > 1
    && (formData.numberOfGroups ?? 0) >= 1 && (formData.numberOfFields ?? 0) >= 1;
}

export function estimateGroupPlan(formData: Partial<Tournament>): GroupPlanEstimate | null {
  const cached = cache.get(formData);
  if (cached !== undefined) { return cached; }
  const estimate = planGroups(formData);
  cache.set(formData, estimate);
  return estimate;
}

/** Das Turnier, das der Planer für diese Eingaben rechnet (Schätzung und Empfehlung); null, wenn die Gruppen nicht gehen. */
export function groupPlanInput(formData: Partial<Tournament>): Tournament | null {
  if (!needsGroupPlan(formData)) { return null; }
  const teams = groupedTeams(formData, formData.numberOfTeams ?? 0, formData.numberOfGroups ?? 0);
  if (!teams) { return null; }
  const input = {
    ...TournamentCreationService.draftFrom(formData),
    teams,
    matches: [],
    refereeConfig: undefined, // ändert keine Zeiten
    date: '2030-01-07', // fester Tag ohne Zeitumstellung
  };
  return withEffectiveFinals(input, formData.matches);
}

function planGroups(formData: Partial<Tournament>): GroupPlanEstimate | null {
  try {
    const input = groupPlanInput(formData);
    if (!input) { return null; }
    const schedule = generateFullSchedule(input);
    if (schedule.allMatches.length === 0) { return null; }
    return { durationMinutes: schedule.totalDuration, group: phaseOf(schedule, 'groupStage'), finals: phaseOf(schedule, 'final') };
  } catch {
    return null;
  }
}
