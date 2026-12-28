/**
 * @TM-174 (Turniermodi) und @W4-010 (Wizard-Zeitrahmen): Mindestpause zwischen K.-o.-Spielen. Gerechnet wird in
 * Zeitfenstern (`minRestSlots`, C-RUHEZEIT-EINHEIT bleibt offen). Ein Spiel mit Zulieferern beginnt frühestens
 * 1 + Pause Fenster nach jedem Zulieferer; gespeicherte Spiele bleiben (@TM-181, @TM-228).
 */
import { describe, expect, it, vi } from 'vitest';

// B1.4: Die Vorlagen ab 3 Gruppen sind bis B1.5 gesperrt; die Schalter sind nur der Testeingang.
vi.mock('../finalsSwitches', () => ({
  FINALS_NEW_TEMPLATES_ENABLED: true,
  FINALS_ALLOCATION_ENABLED: true,
  FINALS_ROUND_OF_16_ENABLED: true,
}));

import { generateFullSchedule } from '../scheduleGenerator';
import { generatePlayoffSchedule } from '../playoffScheduler';
import { buildFinalsTemplate } from '../finalsTemplates';
import { asStored, cupNord, finalsOf, kickoffs } from './finalsMindestpauseKit';
import { shortName } from './finalsSetzregelKit';
import type { FinalsConfig, Match } from '../../../types/tournament';
import type { SlotSource } from '../../models/schemas/MatchSlotSchema';

const FOUR_GROUPS = ['A', 'B', 'C', 'D'];

describe('@TM-174 Der Sieger eines Viertelfinales hat vor dem Halbfinale die Mindestpause', () => {
  const plan = (numberOfFields: number) => {
    const finals = finalsOf(generateFullSchedule(
      cupNord({ finalsConfig: { preset: 'top-8' }, numberOfFields }, FOUR_GROUPS)));
    const first = Math.min(...finals.map((m) => m.startTime.getTime()));
    const at = finals.map((m) => `${shortName(m.label ?? '')} +${String((m.startTime.getTime() - first) / 60000)}`);
    const byId = new Map(finals.map((m) => [m.id, m]));
    const rest = finals.filter((m) => m.phase === 'semifinal').flatMap((semi) => [semi.originA, semi.originB].map((o) => {
      const feeder = o?.kind === 'matchResult' ? byId.get(o.matchId) : undefined;
      return (semi.startTime.getTime() - (feeder?.endTime.getTime() ?? Number.NaN)) / 60000;
    }));
    return { at, rest };
  };

  it('@TM-174:teil zwei Felder: Halbfinale erst, wenn jeder Sieger 10 Minuten Pause hatte', () => {
    const { at, rest } = plan(2);

    expect(at).toEqual(['VF1 +0', 'VF2 +0', 'VF3 +12', 'VF4 +12', 'HF1 +36', 'HF2 +36', 'P3 +60', 'Finale +72']);
    expect(rest).toHaveLength(4);
    expect(Math.min(...rest)).toBe(14);
  });

  it('@TM-174:teil ein Feld', () => {
    const { at, rest } = plan(1);

    expect(at).toEqual(['VF1 +0', 'VF2 +12', 'VF3 +24', 'VF4 +36', 'HF1 +48', 'HF2 +60', 'P3 +84', 'Finale +96']);
    expect(Math.min(...rest)).toBeGreaterThanOrEqual(10);
  });
});

describe('@W4-010 Pause in Zeitfenstern, das Turnierende verschiebt sich', () => {
  it.each([
    ['@TM-181:teil', 0, '11:10', ['11:15', '11:27', '11:39'], '11:49'],
    // @W4-026 (2026-12-26): vor der Finalrunde mindestens die Mindestpause – 14 statt 5 Minuten (bei 3: 38)
    ['@TM-174:teil @W4-010:teil', 1, '11:10', ['11:24', '11:48', '12:00'], '12:10'],
    // @W4-051: bei Mindestpause 3 stehen leere Fenster in der Gruppenphase, die Finalrunde beginnt 38 Minuten nach der Gruppenphase
    ['@TM-174:teil @W4-010:teil', 3, '11:58', ['12:36', '13:24', '13:36'], '13:46'],
  ])('%s zwei Felder, Mindestpause %i', (_ids, minRestSlots, groupEnd, [semi, third, final], end) => {
    expect(kickoffs(cupNord({ minRestSlots }))).toEqual({ groupEnd, finals: [semi, semi, third, final], end });
  });

  it('@W4-010:teil ein Feld, Mindestpause 1', () => {
    expect(kickoffs(cupNord({ numberOfFields: 1 })))
      .toEqual({ groupEnd: '12:22', finals: ['12:36', '12:48', '13:12', '13:24'], end: '13:34' });
  });
});

/** Zeitfenster je Spiel ab dem ersten K.-o.-Spiel. */
function planned(groups: number, perGroup: number, config: FinalsConfig, numberOfFields: number, rest: number): Match[] {
  return generatePlayoffSchedule({
    playoffDefinitions: buildFinalsTemplate(groups, Array.from({ length: groups }, () => perGroup), config),
    numberOfFields, slotDurationMinutes: 10, breakBetweenSlotsMinutes: 2, minRestSlotsPerTeam: rest, startSlot: 0,
  });
}

const inSlots = (matches: readonly Match[]): string =>
  matches.map((m) => `${shortName(m.label ?? '')} ${String(m.slot)}`).join(', ');

type Plan = [groups: number, perGroup: number, config: FinalsConfig];
const TOP4: Plan = [2, 4, { preset: 'top-4' }];
const HF_FINAL: Plan = [2, 4, { preset: 'top-4', placements: [] }];
const ALL_4: Plan = [2, 4, { preset: 'all-places' }];
const ALL_3: Plan = [2, 3, { preset: 'all-places' }];
const FINAL_ONLY: Plan = [2, 4, { preset: 'final-only' }];
const QF: Plan = [4, 4, { preset: 'top-8' }];
const R16: Plan = [8, 4, { preset: 'top-16' }];

describe('@TM-174 Planer: Zeitfenster je Feldzahl und Pause', () => {
  it.each<[string, Plan, number, number, string]>([
    ['Top 4', TOP4, 1, 1, 'HF1 0, HF2 1, P3 3, Finale 4'],
    ['Top 4', TOP4, 2, 1, 'HF1 0, HF2 0, P3 2, Finale 3'],
    ['Top 4', TOP4, 4, 1, 'HF1 0, HF2 0, P3 2, Finale 3'],
    ['Top 4', TOP4, 1, 3, 'HF1 0, HF2 1, P3 5, Finale 6'],
    ['Top 4', TOP4, 2, 3, 'HF1 0, HF2 0, P3 4, Finale 5'],
    ['ohne Platz 3', HF_FINAL, 1, 1, 'HF1 0, HF2 1, Finale 3'],
    ['ohne Platz 3', HF_FINAL, 2, 1, 'HF1 0, HF2 0, Finale 2'],
    ['alle Plätze zu 4', ALL_4, 1, 1, 'HF1 0, HF2 1, P7 2, P5 3, P3 4, Finale 5'],
    ['alle Plätze zu 4', ALL_4, 2, 1, 'HF1 0, HF2 0, P7 1, P5 1, P3 2, Finale 3'],
    ['alle Plätze zu 4', ALL_4, 3, 1, 'HF1 0, HF2 0, P7 1, P5 1, P3 2, Finale 3'],
    ['alle Plätze zu 4', ALL_4, 4, 1, 'HF1 0, HF2 0, P7 1, P5 1, P3 2, Finale 3'],
    ['alle Plätze zu 4', ALL_4, 1, 3, 'HF1 0, HF2 1, P7 2, P5 3, P3 5, Finale 6'],
    ['alle Plätze zu 4', ALL_4, 2, 3, 'HF1 0, HF2 0, P7 1, P5 1, P3 4, Finale 5'],
    ['alle Plätze zu 3', ALL_3, 1, 1, 'HF1 0, HF2 1, P5 2, P3 3, Finale 4'],
    ['alle Plätze zu 3', ALL_3, 2, 1, 'HF1 0, HF2 0, P5 1, P3 2, Finale 3'],
    ['nur Finale', FINAL_ONLY, 2, 3, 'Finale 0'],
    ['Viertelfinale', QF, 1, 1, 'VF1 0, VF2 1, VF3 2, VF4 3, HF1 4, HF2 5, P3 7, Finale 8'],
    ['Viertelfinale', QF, 2, 1, 'VF1 0, VF2 0, VF3 1, VF4 1, HF1 3, HF2 3, P3 5, Finale 6'],
    ['Viertelfinale', QF, 3, 1, 'VF1 0, VF2 0, VF3 0, VF4 1, HF1 3, HF2 3, P3 5, Finale 6'],
    ['Viertelfinale', QF, 4, 1, 'VF1 0, VF2 0, VF3 0, VF4 0, HF1 2, HF2 2, P3 4, Finale 5'],
    ['Achtelfinale', R16, 2, 1, 'AF1 0, AF2 0, AF3 1, AF4 1, AF5 2, AF6 2, AF7 3, AF8 3, VF1 4, VF2 4, VF3 5, VF4 5, HF1 7, HF2 7, P3 9, Finale 10'],
    ['Achtelfinale', R16, 3, 1, 'AF1 0, AF2 0, AF3 0, AF4 1, AF5 1, AF6 1, AF7 2, AF8 2, VF1 3, VF2 3, VF3 3, VF4 4, HF1 6, HF2 6, P3 8, Finale 9'],
  ])('@TM-174:teil %s, Felder %i…', (_name, [groups, perGroup, config], fields, rest, expected) => {
    expect(inSlots(planned(groups, perGroup, config, fields, rest))).toBe(expected);
  });

  const variants: Array<[string, Plan]> = [
    ['Top 4', TOP4], ['ohne Platz 3', HF_FINAL], ['alle Plätze zu 4', ALL_4], ['alle Plätze zu 3', ALL_3],
    ['Viertelfinale', QF], ['Achtelfinale', R16],
    ['Halbfinale nacheinander', [2, 4, { preset: 'top-4', parallelSemifinals: false }]],
    ['Viertelfinale nacheinander', [4, 4, { preset: 'top-8', parallelQuarterfinals: false }]],
    ['Achtelfinale nacheinander', [8, 4, { preset: 'top-16', parallelRoundOf16: false }]],
  ];

  it.each(variants)('@TM-174:teil @TM-144 %s: Reihenfolge und Feld des Finales wie ohne Pause, jeder Zulieferer mit Abstand', (_name, [groups, perGroup, config]) => {
    for (const fields of [1, 2, 3, 4]) {
      const without = planned(groups, perGroup, config, fields, 0);
      for (const rest of [1, 3]) {
        const matches = planned(groups, perGroup, config, fields, rest);
        expect(matches.map((m) => m.label)).toEqual(without.map((m) => m.label));
        const slots = matches.map((m) => m.slot ?? -1);
        expect(slots).toEqual([...slots].sort((a, b) => a - b));
        expect(matches[matches.length - 1].field).toBe(1);
        expect(new Set(matches.map((m) => `${String(m.slot)}/${String(m.field)}`)).size).toBe(matches.length);
        const slotOf = new Map(matches.map((m) => [m.id, m.slot ?? -1]));
        for (const match of matches) {
          for (const source of [match.originA, match.originB] as Array<SlotSource | undefined>) {
            if (source?.kind !== 'matchResult') { continue; }
            expect((match.slot ?? -1) - (slotOf.get(source.matchId) ?? Number.NaN)).toBeGreaterThanOrEqual(1 + rest);
          }
        }
      }
    }
  });
});

describe('@TM-181 @TM-228 gespeicherte Finalspiele: Zeiten bleiben, gleich welche Mindestpause', () => {
  const finalTimes = (schedule: ReturnType<typeof generateFullSchedule>): number[] =>
    finalsOf(schedule).map((m) => m.startTime.getTime());

  it.each([
    ['@TM-181', ['A', 'B'], { preset: 'top-4' } as const],
    ['@TM-228', ['A', 'B', 'C', 'D'], { preset: 'top-8' } as const],
  ])('%s %s Gruppen, vor dem Umbau ohne Lücke gespeichert', (_ids, groups, finalsConfig) => {
    // Ein Plan „wie vor dem Umbau“ ist der ohne Mindestpause.
    const before = asStored(cupNord({ finalsConfig, minRestSlots: 0 }, groups));
    for (const minRestSlots of [undefined, 1, 3]) {
      const schedule = generateFullSchedule({ ...before, minRestSlots });

      expect(finalTimes(schedule)).toEqual(before.matches.filter((m) => m.isFinal).map((m) => m.scheduledTime?.getTime()));
      expect(schedule.restPauses).toEqual([]);
    }
  });
});
