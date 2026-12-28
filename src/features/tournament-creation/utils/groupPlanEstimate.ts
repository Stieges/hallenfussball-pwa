/**
 * Voraussichtliche Dauer bei Gruppen (mit und ohne Finalrunde) aus dem erzeugten Plan (@W4-051). Rein, ohne React.
 * Geplant wird wie in der Vorschau (`draftFrom` + `generateFullSchedule`), damit eingeplante Pausen, Halbzeiten und
 * die Final-Spielzeit dieselbe Endzeit ergeben. Ohne Teamliste stehen Platzhalter-Teams, ohne Zuteilung werden sie wie
 * bei „Automatisch zuteilen“ verteilt. null, wenn kein Plan erzeugbar ist (dann rechnet die Formel).
 */
import type { Team, Tournament } from '../../../types/tournament';
import { TournamentCreationService } from '../../../core/services/TournamentCreationService';
import { generateFullSchedule } from '../../../core/generators';
import type { GeneratedSchedule } from '../../../core/generators/scheduleTypes';
import { generateGroupLabels } from '../../../utils/groupHelpers';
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

function groupedTeams(formData: Partial<Tournament>, teamCount: number, groupCount: number): Team[] {
  const teams = teamsFor(formData, teamCount);
  if (teams.every((team) => Boolean(team.group))) { return teams; }
  const labels = generateGroupLabels(groupCount);
  return teams.map((team, index) => ({ ...team, group: labels[index % groupCount] }));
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

function planGroups(formData: Partial<Tournament>): GroupPlanEstimate | null {
  const teamCount = formData.numberOfTeams ?? 0;
  const groupCount = formData.numberOfGroups ?? 0;
  if (!needsGroupPlan(formData)) { return null; }

  try {
    const schedule = generateFullSchedule({
      ...TournamentCreationService.draftFrom(formData),
      teams: groupedTeams(formData, teamCount, groupCount),
      matches: [],
      refereeConfig: undefined, // ändert keine Zeiten
      date: '2030-01-07', // fester Tag ohne Zeitumstellung
    });
    if (schedule.allMatches.length === 0) { return null; }
    return { durationMinutes: schedule.totalDuration, group: phaseOf(schedule, 'groupStage'), finals: phaseOf(schedule, 'final') };
  } catch {
    return null;
  }
}
