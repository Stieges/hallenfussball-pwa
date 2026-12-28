/**
 * @W3-036: „Neu verteilen“ nutzt dieselbe Automatik wie das Erzeugen; die Hand-Zuteilung eines laufenden Spiels zählt
 * dort als belegt.
 */
import { describe, it, expect } from 'vitest';
import type { Tournament } from '../../../../types/tournament';
import { TournamentCreationService } from '../../../../core/services/TournamentCreationService';
import { generateFullSchedule } from '../../../../core/generators';
import { redistributeOpenReferees } from '../refereeRedistribution';

const turnier = (): Tournament =>
  new TournamentCreationService({} as never).createDraft({
    title: 'Cup', date: '2030-01-05', timeSlot: '09:00', numberOfFields: 2, numberOfTeams: 7, groupSystem: 'roundRobin',
    refereeConfig: { mode: 'organizer', numberOfReferees: 2, maxConsecutiveMatches: 1 },
    teams: [1, 2, 3, 4, 5, 6, 7].map((i) => ({ id: `00000000-0000-4000-8000-00000000000${String(i)}`, name: `Team ${String(i)}` })),
  });

describe('@W3-036 Neu verteilen neben einer Handwahl', () => {
  it('„Neu verteilen“ rechnet die Hand-Zuteilung eines laufenden Spiels als belegt', () => {
    const base = turnier();
    const plan = generateFullSchedule(base).allMatches;
    const [erstes, zweites] = plan;
    const sr = zweites.referee === 1 ? 2 : 1;
    const laufend: Tournament = {
      ...base,
      matches: plan.map((m) => ({
        id: m.id, round: 1, field: m.field, slot: m.slot, slotA: m.slotA, slotB: m.slotB, matchNumber: m.matchNumber,
        scheduledTime: m.startTime, referee: m.id === erstes.id ? sr : m.referee,
        ...(m.id === erstes.id ? { matchStatus: 'running' as const } : {}),
      })),
      refereeConfig: { ...base.refereeConfig!, manualAssignments: { [erstes.id]: sr } },
    };
    const { step } = redistributeOpenReferees(laufend);
    const neu = step?.patches.find((p) => p.matchId === zweites.id);
    expect(neu?.referee ?? zweites.referee).not.toBe(sr);
  });
});
