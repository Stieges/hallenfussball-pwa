/**
 * B1.5 – nach dem Öffnen der Finalrunde für 4 und 8 Gruppen (Record Turniermodi: @TM-142, @TM-175, @TM-176, @TM-181; Bestand).
 * Für 1 und 2 Gruppen ändert sich bei „Nur Finale“, „Top 4“ und „Alle Plätze“ nichts gegenüber dem eingefrorenen Stand
 * vor dem Umbau (`legacyFinalsDefinitions`).
 */
import { describe, expect, it } from 'vitest';
import { buildFinalsTemplate, FinalsTemplateError } from '../finalsTemplates';
import { legacyFinalsDefinitions } from '../legacyPlayoffMatches';
import type { PlayoffMatchDefinition } from '../playoffScheduler';
import type { FinalsConfig, FinalsPreset } from '../../../types/tournament';

const sides = (plan: readonly PlayoffMatchDefinition[]): string[] => plan.map((d) => `${d.label}: ${d.teamASource} – ${d.teamBSource}`);
const SEMIFINALS = [
  '1. Halbfinale: group-a-1st – group-b-2nd', '2. Halbfinale: group-b-1st – group-a-2nd',
];
const FINAL = 'Finale: semi1-winner – semi2-winner';

describe('Finalrunde ab 3 Gruppen (@TM-175)', () => {
  const sizesOf = (groups: number): number[] => Array.from({ length: groups }, () => 4);
  const quarterfinals = (plan: readonly PlayoffMatchDefinition[]): number => plan.filter((d) => d.phase === 'quarterfinal').length;

  it.each([4, 8])('%i Gruppen mit „top-8“ → vier Viertelfinale', (groups) => {
    expect(quarterfinals(buildFinalsTemplate(groups, sizesOf(groups), { preset: 'top-8' }))).toBe(4);
  });

  it('4 Gruppen mit „top-4“ → die Gruppensieger im Halbfinale', () => {
    expect(sides(buildFinalsTemplate(4, sizesOf(4), { preset: 'top-4' })).slice(0, 2).join(' ')).not.toMatch(/2nd/);
  });

  it('3 Gruppen → „folgt“, kein Plan ohne Gruppe C', () => {
    expect(() => buildFinalsTemplate(3, sizesOf(3), { preset: 'top-8' })).toThrow(FinalsTemplateError);
    expect(() => buildFinalsTemplate(3, sizesOf(3), { preset: 'top-8' })).toThrow(/folgt/);
  });
});

describe('2 Gruppen mit „top-8“', () => {
  it('2 × 5 → Viertelfinale', () => {
    expect(buildFinalsTemplate(2, [5, 5], { preset: 'top-8' }).filter((d) => d.phase === 'quarterfinal')).toHaveLength(4);
  });

  it('2 × 4 → zu klein, sichtbarer Fehler (niemand bliebe zurück)', () => {
    expect(() => buildFinalsTemplate(2, [4, 4], { preset: 'top-8' })).toThrow(FinalsTemplateError);
    expect(() => buildFinalsTemplate(2, [4, 4], { preset: 'top-8' })).toThrow(/zu klein/);
  });

  it('die gespeicherte Einstellung wird dabei nicht verändert', () => {
    const config: FinalsConfig = { preset: 'top-8' };
    buildFinalsTemplate(2, [5, 5], config);

    expect(config).toEqual({ preset: 'top-8' });
  });
});

describe('@TM-142 4 Teams in der Finalrunde', () => {
  it('2 Gruppen: über Kreuz, dann Platz 3 und Finale', () => {
    expect(sides(buildFinalsTemplate(2, [4, 4], { preset: 'top-4' })))
      .toEqual([...SEMIFINALS, 'Spiel um Platz 3: semi1-loser – semi2-loser', FINAL]);
  });

  it('1 Gruppe: Erster gegen Vierter, Zweiter gegen Dritter', () => {
    expect(sides(buildFinalsTemplate(1, [5], { preset: 'top-4' }))).toEqual([
      '1. Halbfinale: group-a-1st – group-a-4th', '2. Halbfinale: group-a-2nd – group-a-3rd',
      'Spiel um Platz 3: semi1-loser – semi2-loser', FINAL,
    ]);
  });
});

const PRESETS: FinalsPreset[] = ['none', 'final-only', 'top-4', 'all-places'];
const PLACEMENTS: Array<number[] | undefined> = [undefined, [], [3], [5], [7], [3, 5], [3, 7], [5, 7], [3, 5, 7], [9]];
const SIZES = [2, 3, 4, 5, 6];
const TEAMS_PER_GROUP: number[][] = [...SIZES.map((a) => [a]), ...SIZES.flatMap((a) => SIZES.map((b) => [a, b]))];

describe('Gleichheit: für 1 und 2 Gruppen liefert die Vorlage dasselbe wie vor dem Umbau', () => {
  it('alle Wahlen, Gruppengrößen 2–6, Platz-Auswahlen und parallelSemifinals', () => {
    let equal = 0;
    let refused = 0;
    for (const teamsPerGroup of TEAMS_PER_GROUP) {
      for (const preset of PRESETS) {
        for (const placements of PLACEMENTS) {
          for (const parallelSemifinals of [undefined, false, true]) {
            const config: FinalsConfig = {
              preset,
              ...(placements === undefined ? {} : { placements }),
              ...(parallelSemifinals === undefined ? {} : { parallelSemifinals }),
            };
            const before = legacyFinalsDefinitions(teamsPerGroup.length, teamsPerGroup, config);
            const context = JSON.stringify({ teamsPerGroup, config });
            let plan: PlayoffMatchDefinition[];
            try {
              plan = buildFinalsTemplate(teamsPerGroup.length, teamsPerGroup, config);
            } catch (error) {
              expect(error, context).toBeInstanceOf(FinalsTemplateError);
              expect(before, context).toEqual([]);
              refused++;
              continue;
            }
            expect(plan, context).toEqual(before);
            equal++;
          }
        }
      }
    }
    expect(equal).toBeGreaterThan(0);
    expect(refused).toBeGreaterThan(0);
  });
});
