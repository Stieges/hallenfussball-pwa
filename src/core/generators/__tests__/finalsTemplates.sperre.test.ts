/**
 * B1.4 – Sperre bis B1.5: Ohne Schalter-Ersatz ändert sich für 1 und 2 Gruppen nichts, und ab 3 Gruppen bleibt die
 * Finalrunde gesperrt wie vorher. Vergleichsmaßstab ist die eingefrorene Kopie des Stands vor dem Umbau
 * (`legacyFinalsDefinitions`). Record Turniermodi: @TM-142, @TM-181; Bestand.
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

describe('Sperre: die Finalrunde ab 3 Gruppen bleibt gesperrt wie vorher', () => {
  it.each([3, 4, 8])('%i Gruppen → „nur für 1 oder 2 Gruppen“', (groups) => {
    const sizes = Array.from({ length: groups }, () => 4);
    for (const preset of ['top-4', 'top-8', 'all-places'] as const) {
      expect(() => buildFinalsTemplate(groups, sizes, { preset })).toThrow(FinalsTemplateError);
      expect(() => buildFinalsTemplate(groups, sizes, { preset })).toThrow(/nur für 1 oder 2 Gruppen/);
    }
  });
});

describe('Sperre: 2 Gruppen mit gespeichertem „top-8“ oder „top-16“ spielen weiter das Halbfinale über Kreuz', () => {
  it.each([[4, 'top-8'], [4, 'top-16'], [5, 'top-8'], [5, 'top-16']] as const)('2 × %i mit %s', (perGroup, preset) => {
    const plan = buildFinalsTemplate(2, [perGroup, perGroup], { preset });

    expect(sides(plan)).toEqual([...SEMIFINALS, 'Spiel um Platz 3: semi1-loser – semi2-loser', FINAL]);
  });

  it('„top-8“ mit Platz 5 → Spiel um Platz 5 wie vorher', () => {
    const plan = buildFinalsTemplate(2, [4, 4], { preset: 'top-8', placements: [5] });

    expect(sides(plan)).toEqual([...SEMIFINALS, 'Spiel um Platz 5: group-a-3rd – group-b-3rd', FINAL]);
  });

  it('die gespeicherte Einstellung wird dabei nicht verändert', () => {
    const config: FinalsConfig = { preset: 'top-8' };
    buildFinalsTemplate(2, [4, 4], config);

    expect(config).toEqual({ preset: 'top-8' });
  });
});

describe('@TM-142 (ohne Schalter) 4 Teams in der Finalrunde', () => {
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

const PRESETS: FinalsPreset[] = ['none', 'final-only', 'top-4', 'top-8', 'top-16', 'all-places'];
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
