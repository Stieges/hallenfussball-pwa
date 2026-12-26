/**
 * B1.4 – Bestand (Record Turniermodi, „Gespeicherte Spiele bleiben, wie sie sind“): Ein Turnier mit 4 × 4 Teams und
 * einer Finalrunde alter Bauart (HF1 = VF1/VF4, Spiele um Platz 5 und 7 aus Viertelfinal-Verlierern) wird weder neu
 * gepaart noch neu geplant; das PDF zeigt Platz 5 und 7. Die Finalrunde ist von Hand mit festen Kennungen gebaut.
 */
import { describe, expect, it } from 'vitest';
import { generateFullSchedule } from '../../../core/generators';
import type { Match, Tournament } from '../../../types/tournament';
import { createMockTournament } from '../../../test/factories';
import { groupRank, resultOf, slots } from '../../../test/matchSlotFixtures';
import { testUuid } from '../../../test/testIds';
import { buildSchedulePdf } from '../schedulePdf';
import { readLayout } from './pdfjsLayout';
import { translatorFor } from './pdfText';

const GROUPS = ['A', 'B', 'C', 'D'];
const teams = GROUPS.flatMap((group, g) => [1, 2, 3, 4].map((n) => ({
  id: testUuid(g * 10 + n), name: `Team ${group}${String(n)}`, group,
})));

const at = (minutes: number): Date => new Date(2026, 10, 14, 13, minutes);
const id = (n: number): string => testUuid(800 + n);

const base = createMockTournament({
  teams, numberOfTeams: 16, numberOfGroups: 4, numberOfFields: 2, groupSystem: 'groupsAndFinals',
  finalsConfig: { preset: 'top-8' }, date: '2026-11-14', matches: [],
});

const groupMatches: Match[] = generateFullSchedule({ ...base, finalsConfig: { preset: 'none' } }).allMatches.map((m) => ({
  id: m.id, round: (m.slot ?? 0) + 1, slot: m.slot, field: m.field, group: m.group, slotA: m.slotA, slotB: m.slotB,
  isFinal: false, phase: 'groupStage', matchNumber: m.matchNumber, scheduledTime: m.startTime,
}));

const lastNumber = groupMatches.length;
const ko = (
  n: number, label: string, sides: ReturnType<typeof slots>, phase: string, minute: number, field: number,
  finalType?: Match['finalType'],
): Match => ({
  id: id(n), round: 100 + n, field, ...sides,
  originA: sides.slotA?.kind === 'pending' ? sides.slotA.source : undefined,
  originB: sides.slotB?.kind === 'pending' ? sides.slotB.source : undefined, isFinal: true, label, phase, matchNumber: lastNumber + n,
  scheduledTime: at(600 + minute), ...(finalType === undefined ? {} : { finalType }),
});

const qf = (n: number, home: string, away: string, minute: number, field: number): Match =>
  ko(n, `Viertelfinale ${String(n)}`, slots(groupRank(home, 1), groupRank(away, 2)), 'quarterfinal', minute, field);
const pair = (a: number, b: number, role: 'winner' | 'loser') => slots(resultOf(id(a), role), resultOf(id(b), role));

const finals: Match[] = [
  qf(1, 'A', 'D', 0, 1), qf(2, 'B', 'C', 0, 2), qf(3, 'C', 'B', 10, 1), qf(4, 'D', 'A', 10, 2),
  ko(5, '1. Halbfinale', pair(1, 4, 'winner'), 'semifinal', 20, 1),
  ko(6, '2. Halbfinale', pair(2, 3, 'winner'), 'semifinal', 20, 2),
  ko(7, 'Spiel um Platz 7', pair(3, 4, 'loser'), 'final', 30, 1, 'seventhEighth'),
  ko(8, 'Spiel um Platz 5', pair(1, 2, 'loser'), 'final', 30, 2, 'fifthSixth'),
  ko(9, 'Spiel um Platz 3', pair(5, 6, 'loser'), 'final', 40, 1, 'thirdPlace'),
  ko(10, 'Finale', pair(5, 6, 'winner'), 'final', 50, 1, 'final'),
];

const stored: Tournament = { ...base, matches: [...groupMatches, ...finals] };

describe('@TM-181 Bestand: eine gespeicherte Finalrunde alter Bauart bleibt, wie sie ist', () => {
  it('dieselben Kennungen, Herkünfte, Felder und Zeiten', () => {
    const shown = generateFullSchedule(stored).allMatches.filter((m) => m.phase !== 'groupStage');

    expect(shown.map((m) => [m.id, m.originA, m.originB, m.field, m.startTime.getTime(), m.matchNumber]))
      .toEqual(finals.map((m) => [m.id, m.originA, m.originB, m.field, m.scheduledTime?.getTime(), m.matchNumber]));
  });

  it('das PDF zeigt Spiel um Platz 5 und 7', async () => {
    const { bytes } = await buildSchedulePdf({
      schedule: generateFullSchedule(stored), standings: undefined,
      options: { locale: 'de', translate: translatorFor('de'), tournament: stored },
    });
    const text = (await readLayout(bytes)).flatMap((page) => page.texts.map((t) => t.str)).join(' ');

    expect(text).toMatch(/Spiel um Platz 5/i);
    expect(text).toMatch(/Spiel um Platz 7/i);
  });
});
