/** @W2A-084: In der Kopie eines Turniers, in dem „Punkte“ aus ist oder fehlt, ist „Punkte“ an; das Original bleibt. */
import { describe, it, expect } from 'vitest';
import type { PlacementCriterion, Tournament } from '../../../types/tournament';
import { buildCopiedTournament } from '../tournamentCopy';
import { testUuid } from '../../../test/testIds';

const original = (placementLogic: PlacementCriterion[], status: 'draft' | 'published'): Tournament => ({
  id: 't1', title: 'Cup', teams: [], matches: [], status, placementLogic,
} as unknown as Tournament);

const copyOf = (tournament: Tournament) => {
  let n = 0;
  return buildCopiedTournament(tournament, { newId: testUuid(900), title: 'Cup (Kopie)', now: '2027-01-02T10:00:00Z', makeId: () => testUuid(++n) });
};

const aus: PlacementCriterion[] = [{ id: 'goalDifference', enabled: true }, { id: 'points', enabled: false }, { id: 'goalsFor', enabled: false }];
const fehlt: PlacementCriterion[] = [{ id: 'goalDifference', enabled: true }, { id: 'goalsFor', enabled: false }];

describe.each(['draft', 'published'] as const)('@W2A-084 Kopie (%s)', (status) => {
  it('ausgeschaltete „Punkte“ sind an gleicher Stelle an, der Rest und das Original bleiben', () => {
    const source = original(aus, status);
    expect(copyOf(source).placementLogic).toEqual([aus[0], { id: 'points', enabled: true }, aus[2]]);
    expect(source.placementLogic).toEqual(aus);
    expect(source.placementLogic[1].enabled).toBe(false);
  });

  it('fehlende „Punkte“ stehen an erster Stelle, der Rest bleibt in Reihenfolge', () => {
    const source = original(fehlt, status);
    expect(copyOf(source).placementLogic).toEqual([{ id: 'points', enabled: true }, ...fehlt]);
    expect(source.placementLogic).toEqual(fehlt);
  });

  it('Gegenbeispiel: mit „Punkte“ an bleibt die Liste gleich', () => {
    const an: PlacementCriterion[] = [{ id: 'goalDifference', enabled: false }, { id: 'points', enabled: true }];
    expect(copyOf(original(an, status)).placementLogic).toEqual(an);
  });
});
