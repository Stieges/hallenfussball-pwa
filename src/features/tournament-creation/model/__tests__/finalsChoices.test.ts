/**
 * B1.5 PR 2a – Angebot der Finalrunde aus den Angaben des Assistenten (Record Turniermodi, @TM-175, @TM-176).
 * `:teil`, weil Zuteilplätze (3, 5–7 Gruppen, B6.5) und 16 Teams (B3.2) noch fehlen und die Sätze dazu in PR 2b kommen.
 */
import { describe, expect, it } from 'vitest';
import { finalsChoices, plannedGroupSizes } from '../finalsChoices';
import type { FinalsConfig, Team } from '../../../../types/tournament';
import { testUuid } from '../../../../test/testIds';

const data = (groups: number, perGroup: number, finalsConfig?: FinalsConfig) =>
  ({ numberOfGroups: groups, numberOfTeams: groups * perGroup, teams: [], ...(finalsConfig === undefined ? {} : { finalsConfig }) });
const offered = (groups: number, perGroup: number, finalsConfig?: FinalsConfig): number[] =>
  finalsChoices(data(groups, perGroup, finalsConfig)).offers.filter((o) => o.reason === undefined).map((o) => o.teams);

describe('@TM-175:teil nur Finalrunden, die aufgehen', () => {
  it.each<[number, number, number[], string]>([
    [2, 4, [2, 4], 'top-4'],
    [2, 5, [2, 4, 8], 'top-4'],
    [4, 3, [4, 8], 'top-4'],
    [4, 4, [4, 8], 'top-4'],
    [8, 2, [8], 'top-8'],
    [8, 3, [8, 16], 'top-8'],
  ])('@TM-175:teil %i Gruppen zu %i → %j, Vorgabe %s', (groups, perGroup, teams, preset) => {
    expect(offered(groups, perGroup)).toEqual(teams);
    expect(finalsChoices(data(groups, perGroup)).defaultPreset).toBe(preset);
  });

  it('@TM-175:teil jede Wahl nennt Teams und K.-o.-Spiele', () => {
    expect(finalsChoices(data(2, 5)).offers.map((o) => [o.teams, o.koMatches])).toEqual([[2, 1], [4, 3], [8, 7], [16, 15]]);
  });

  it.each([3, 5, 6, 7])('%i Gruppen: noch keine Wahl', (groups) => {
    expect(offered(groups, 4)).toEqual([]);
    expect(finalsChoices(data(groups, 4)).defaultPreset).toBe('none');
  });

  it('1 Gruppe: nur 4 Teams', () => {
    expect(finalsChoices(data(1, 6)).offers.map((o) => o.teams)).toEqual([4]);
  });
});

describe('@TM-176:teil was die Gruppen nicht hergeben, wird nicht angeboten', () => {
  it.each<[number, number, number[]]>([
    [5, 2, []],
    [2, 4, [2, 4]],
    [3, 3, []],
    [4, 2, [4]],
    [2, 2, [2]],
  ])('@TM-176:teil %i Gruppen zu %i → %j', (groups, perGroup, teams) => {
    expect(offered(groups, perGroup)).toEqual(teams);
  });

  it('@TM-176:teil jede nicht angebotene Wahl nennt einen Grund', () => {
    for (const offer of finalsChoices(data(2, 4)).offers.filter((o) => o.teams > 4)) {
      expect(offer.reason).toBeDefined();
    }
  });
});

describe('gespeicherte Wahl bei 2 kleinen Gruppen (Bestand)', () => {
  it.each<[FinalsConfig['preset']]>([['top-4'], ['all-places']])('2 × 2 mit gespeichertem %s: „4 Teams“ bleibt wählbar', (preset) => {
    expect(offered(2, 2, { preset })).toEqual([2, 4]);
  });

  it('ohne gespeicherte Wahl nur „Nur Finale“', () => {
    expect(offered(2, 2)).toEqual([2]);
  });

  it('2 × 4 mit gespeichertem „top-8“: 8 Teams bleibt nicht wählbar (der Generator erzeugt sie nicht)', () => {
    expect(offered(2, 4, { preset: 'top-8' })).toEqual([2, 4]);
  });
});

describe('plannedGroupSizes', () => {
  const teams = (...groups: Array<string | undefined>): Team[] =>
    groups.map((group, i) => ({ id: testUuid(i + 1), name: `Team ${String(i + 1)}`, ...(group === undefined ? {} : { group }) }));

  it('alle zugeteilt: die echten, uneinheitlichen Größen in Gruppenfolge', () => {
    expect(plannedGroupSizes({ numberOfGroups: 2, numberOfTeams: 5, teams: teams('B', 'A', 'A', 'A', 'B') })).toEqual([3, 2]);
  });

  it.each<[number, number, number[]]>([[9, 2, [5, 4]], [10, 4, [3, 3, 2, 2]], [8, 4, [2, 2, 2, 2]]])(
    'nicht zugeteilt: %i Teams auf %i Gruppen → %j', (numberOfTeams, numberOfGroups, sizes) => {
      expect(plannedGroupSizes({ numberOfGroups, numberOfTeams, teams: teams(undefined, 'A') })).toEqual(sizes);
    });

  it('ohne Gruppenzahl: keine Größen', () => {
    expect(plannedGroupSizes({ numberOfTeams: 8, teams: [] })).toEqual([]);
  });
});
