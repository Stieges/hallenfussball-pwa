/**
 * Testhilfen B2 (Record Turniermodi @TM-174, Record Wizard-Zeitrahmen @W4-010): „Hallencup Nord“ mit 10 min Spielzeit,
 * 2 min Wechsel, 5 min vor der Finalrunde, Anpfiff 10:00. Nur Testumgebung.
 */
import { generateFullSchedule } from '../scheduleGenerator';
import { formatTime } from '../scheduleHelpers';
import type { GeneratedSchedule, ScheduledMatch } from '../scheduleTypes';
import { createMockTournament } from '../../../test/factories';
import { teamsOfGroups } from './finalsSetzregelKit';
import type { Tournament } from '../../../types/tournament';

export const cupNord = (overrides: Partial<Tournament> = {}, groups: readonly string[] = ['A', 'B']): Tournament => {
  const teams = teamsOfGroups(groups, 4);
  return createMockTournament({
    title: 'Hallencup Nord', date: '2026-11-14', timeSlot: '10:00', teams, numberOfTeams: teams.length,
    numberOfGroups: groups.length, numberOfFields: 2, groupSystem: 'groupsAndFinals', groupPhaseGameDuration: 10,
    groupPhaseBreakDuration: 2, breakBetweenPhases: 5, minRestSlots: 1, finalsConfig: { preset: 'top-4' },
    ...overrides,
  });
};

export const finalsOf = (schedule: GeneratedSchedule): ScheduledMatch[] =>
  schedule.allMatches.filter((m) => m.phase !== 'groupStage').sort((a, b) => a.matchNumber - b.matchNumber);

/** Anstoßzeiten der Finalrunde in Spielplan-Reihenfolge, dann das Ende des Turniers. */
export const kickoffs = (tournament: Tournament): { finals: string[]; end: string; groupEnd: string } => {
  const schedule = generateFullSchedule(tournament);
  const groupEnd = Math.max(...schedule.allMatches.filter((m) => m.phase === 'groupStage').map((m) => m.endTime.getTime()));
  return { finals: finalsOf(schedule).map((m) => m.time), end: formatTime(schedule.endTime), groupEnd: formatTime(new Date(groupEnd)) };
};

/** Gespeicherte Spiele eines erzeugten Plans (wie nach dem Anlegen). */
export const asStored = (tournament: Tournament): Tournament => ({
  ...tournament,
  matches: generateFullSchedule(tournament).allMatches.map((m) => ({
    id: m.id, round: (m.slot ?? 0) + 1, slot: m.slot, field: m.field, group: m.group, slotA: m.slotA, slotB: m.slotB,
    originA: m.originA, originB: m.originB, isFinal: m.phase !== 'groupStage', phase: m.phase, finalType: m.finalType,
    label: m.label, matchNumber: m.matchNumber, scheduledTime: m.startTime,
  })),
});
