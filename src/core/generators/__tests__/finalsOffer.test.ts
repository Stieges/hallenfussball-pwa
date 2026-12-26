/**
 * B1.3 – Angebot der Finalrunde (Record Turniermodi, „Welche Finalrunden angeboten werden“). `switches` ist der
 * Testeingang „Schalter an“: Er ersetzt das Schalter-Modul nur im Test; die App erreicht ihn nicht.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

const switches = vi.hoisted(() => ({ on: false }));
vi.mock('../finalsSwitches', async (importOriginal) => {
  const real = await importOriginal<typeof import('../finalsSwitches')>();
  return {
    get FINALS_ALLOCATION_ENABLED() { return switches.on || real.FINALS_ALLOCATION_ENABLED; },
    get FINALS_ROUND_OF_16_ENABLED() { return switches.on || real.FINALS_ROUND_OF_16_ENABLED; },
  };
});

import { FINALS_ALLOCATION_ENABLED, finalsOffers, type FinalsOffer } from '../finalsOffer';
import { seedingShape } from '../knockoutSeeding';

afterEach(() => { switches.on = false; });

const sizes = (groups: number, perGroup: number): number[] => Array.from({ length: groups }, () => perGroup);
const offered = (groupSizes: readonly number[]): number[] =>
  finalsOffers(groupSizes).offers.filter((o) => o.reason === undefined).map((o) => o.teams);
const offerFor = (groupSizes: readonly number[], teams: number): FinalsOffer | undefined =>
  finalsOffers(groupSizes).offers.find((o) => o.teams === teams);

describe('@TM-175:teil Angebot je Gruppenzahl und Gruppengröße (mit Schalter an)', () => {
  it.each([
    [2, 4, [2, 4], 'top-4'],
    [2, 5, [2, 4, 8], 'top-4'],
    [3, 3, [4], 'top-4'],
    [3, 4, [4, 8], 'top-4'],
    [4, 3, [4, 8], 'top-4'],
    [5, 3, [8], 'top-8'],
    [6, 4, [8, 16], 'top-8'],
    [7, 4, [8, 16], 'top-8'],
    [8, 2, [8], 'top-8'],
    [8, 3, [8, 16], 'top-8'],
  ] as const)('@TM-175:teil %i Gruppen zu je %i Teams', (groups, perGroup, teams, preset) => {
    switches.on = true;
    expect(offered(sizes(groups, perGroup))).toEqual(teams);
    expect(finalsOffers(sizes(groups, perGroup)).defaultPreset).toBe(preset);
    for (const offer of finalsOffers(sizes(groups, perGroup)).offers.filter((o) => o.reason === undefined)) {
      expect(offer.koMatches).toBe(offer.teams - 1);
    }
  });

  it('@TM-175:teil jede Wahl nennt Teams und K.-o.-Spiele; mit Spiel um Platz 3 eines mehr, nie bei „Nur Finale“', () => {
    const offers = finalsOffers(sizes(2, 5), { thirdPlace: true }).offers.filter((o) => o.reason === undefined);
    expect(offers.map((o) => [o.preset, o.teams, o.koMatches])).toEqual([['final-only', 2, 1], ['top-4', 4, 4], ['top-8', 8, 8]]);
  });
});

describe('@TM-176:teil nicht angebotene Wahl mit Grund', () => {
  it.each([
    [5, 2, 2, 'winnerMissing'],
    [5, 2, 4, 'winnerMissing'],
    [5, 2, 8, 'fillerGroupsTooSmall'],
    [5, 2, 16, 'tooManyPerGroup'],
    [2, 4, 8, 'noGroupEliminates'],
    [3, 3, 8, 'fillerGroupsTooSmall'],
    [4, 2, 8, 'noGroupEliminates'],
    [3, 2, 8, 'moreThanTeams'],
    [16, 4, 16, 'tooManyGroups'],
  ] as const)('@TM-176:teil %i Gruppen zu je %i Teams, %i Teams: %s', (groups, perGroup, teams, reason) => {
    expect(offerFor(sizes(groups, perGroup), teams)?.reason).toBe(reason);
    switches.on = true;
    expect(offerFor(sizes(groups, perGroup), teams)?.reason).toBe(reason);
  });
});

describe('@TM-006:teil „bester n-ter“ unabhängig von den Gruppengrößen (mit Schalter an)', () => {
  it.each([
    [[4, 4, 4], 4, { direct: 1, fillers: 1, fillRank: 2 }], // Gruppensieger und bester Zweiter
    [[5, 4, 4], 4, { direct: 1, fillers: 1, fillRank: 2 }], // Gruppensieger und bester Zweiter
    [[4, 4, 4], 8, { direct: 2, fillers: 2, fillRank: 3 }], // die ersten zwei und 2 beste Dritte
    [[3, 3, 3, 3, 3], 8, { direct: 1, fillers: 3, fillRank: 2 }], // Gruppensieger und 3 beste Zweite
    [[4, 4, 4, 4, 4, 4], 16, { direct: 2, fillers: 4, fillRank: 3 }], // die ersten zwei und 4 beste Dritte
  ] as const)('@TM-006:teil Größen %j, %i Teams wählbar mit %j', (groupSizes, field, shape) => {
    switches.on = true;
    expect(offerFor(groupSizes, field)).toBeDefined();
    expect(offerFor(groupSizes, field)?.reason).toBeUndefined();
    expect(seedingShape(groupSizes.length, field)).toEqual(shape);
  });

  it('@TM-006:teil ungleich große Gruppen: die kleinste entscheidet', () => {
    switches.on = true;
    expect(offerFor([5, 4, 3], 8)?.reason).toBe('fillerGroupsTooSmall');
    expect(offerFor([5, 4], 8)?.reason).toBe('noGroupEliminates');
  });
});

describe('@TM-175:teil heute nicht wählbar: Zuteilplätze und Achtelfinale (Schalter aus)', () => {
  it('der Schalter steht aus', () => {
    expect(FINALS_ALLOCATION_ENABLED).toBe(false);
  });

  it.each([
    [3, 4, 4], [3, 4, 8], [5, 3, 8], [6, 4, 8], [6, 4, 16], [7, 4, 8], [7, 4, 16], [8, 3, 16],
  ] as const)('@TM-175:teil %i Gruppen zu je %i Teams, %i Teams: notYetAvailable', (groups, perGroup, teams) => {
    expect(offerFor(sizes(groups, perGroup), teams)?.reason).toBe('notYetAvailable');
  });

  it.each([[3, 4], [5, 3], [6, 4], [7, 4]] as const)('@TM-175:teil %i Gruppen: keine Finalrunde, voreingestellt „keine“', (groups, perGroup) => {
    expect(offered(sizes(groups, perGroup))).toEqual([]);
    expect(finalsOffers(sizes(groups, perGroup)).defaultPreset).toBe('none');
  });

  it.each([[2, 5, [2, 4, 8]], [4, 3, [4, 8]], [8, 3, [8]]] as const)('@TM-175:teil %i Gruppen zu je %i Teams bleibt wählbar', (groups, perGroup, teams) => {
    expect(offered(sizes(groups, perGroup))).toEqual(teams);
  });
});

describe('1 Gruppe (@TM-142) und @GB-003:teil', () => {
  it('@TM-142 1 Gruppe: Halbfinale ab 4 Teams', () => {
    expect(finalsOffers([4])).toEqual({ offers: [{ preset: 'top-4', teams: 4, koMatches: 3 }], defaultPreset: 'top-4' });
    expect(finalsOffers([3])).toEqual({ offers: [{ preset: 'top-4', teams: 4, koMatches: 3, reason: 'moreThanTeams' }], defaultPreset: 'none' });
  });

  it('@GB-003:teil 10 Teams in 5 Gruppen zu je 2: keine Finalrunde angeboten', () => {
    expect(offered(sizes(5, 2))).toEqual([]);
    expect(finalsOffers(sizes(5, 2)).defaultPreset).toBe('none');
  });
});
