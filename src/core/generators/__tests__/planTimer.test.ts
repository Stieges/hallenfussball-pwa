/**
 * @W4-054: „Spiele planen“ einmal, „Uhrzeiten vergeben“ oft – der neu getaktete Plan dauert so lange wie der neu erzeugte
 * (auch mit der Pause vor der Finalrunde, @W4-026, und der Mindestpause, @TM-174).
 */
import { describe, it, expect } from 'vitest';
import { createPlanTimer, generateFullSchedule } from '../scheduleGenerator';
import type { Tournament } from '../../../types/tournament';
import { testUuid } from '../../../test/testIds';

const turnier = (teams: number, groups: number, extra: Partial<Tournament> = {}): Tournament => ({
  id: 'timer', title: 'Timer', date: '2030-01-07', timeSlot: '09:00', numberOfTeams: teams, numberOfFields: 2,
  numberOfGroups: groups, groupSystem: groups > 1 ? 'groupsAndFinals' : 'roundRobin',
  groupPhaseGameDuration: 15, groupPhaseBreakDuration: 5,
  teams: Array.from({ length: teams }, (_, i) => ({ id: testUuid(i + 1), name: `Team ${String(i)}`, ...(groups > 1 ? { group: 'ABCD'[i % groups] } : {}) })),
  matches: [], placementLogic: [], finals: { final: false, thirdPlace: false, fifthSixth: false, seventhEighth: false },
  finalsConfig: groups > 1 ? { preset: 'top-4' } : { preset: 'none' }, ...extra,
}) as unknown as Tournament;

const faelle: Array<[string, Tournament]> = [
  ['8 Teams, 2 Gruppen', turnier(8, 2, { breakBetweenPhases: 5 })],
  ['8 Teams, 1 Feld, eigene Finalzeit', turnier(8, 2, { numberOfFields: 1, finalRoundGameDuration: 10, finalRoundBreakDuration: 2, breakBetweenPhases: 0 })],
  ['9 Teams, Mindestpause 2, Halbzeiten', turnier(9, 2, { minRestSlots: 2, gamePeriods: 2, halftimeBreak: 3, numberOfFields: 3 })],
  ['16 Teams, 4 Gruppen', turnier(16, 4, { numberOfFields: 3, finalsConfig: { preset: 'top-8' }, breakBetweenPhases: 5 })],
  ['7 Teams jeder gegen jeden, 3 Runden', turnier(7, 1, { numberOfRounds: 3 })],
];
const zeiten = [[5, 0], [6, 1], [10, 2], [12, 3], [15, 5]] as const;

describe('createPlanTimer', () => {
  it.each(faelle)('%s: Dauer und Spielzahl wie beim Erzeugen mit diesen Zeiten', (_name, tournament) => {
    const timer = createPlanTimer(tournament);
    for (const [game, pause] of zeiten) {
      const timing = { groupPhaseGameDuration: game, groupPhaseBreakDuration: pause };
      const plan = generateFullSchedule({ ...tournament, ...timing });
      expect(timer(timing), `${String(game)}+${String(pause)}`).toEqual({ minutes: plan.totalDuration, matches: plan.allMatches.length });
    }
  });
});
