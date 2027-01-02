/**
 * @ZP-120 „Ein frisch erzeugter, unveränderter Spielplan zeigt ihn nie“: 1 bis 8 Gruppen, alle wählbaren Finalrunden,
 * 1 bis 4 Felder, mit und ohne „gleichzeitig“. Das Achtelfinale läuft mit eingeschaltetem Schalter mit.
 */
import { describe, expect, it, vi } from 'vitest';
vi.mock('../../../core/generators/finalsSwitches', async (orig) => ({
  ...(await orig<typeof import('../../../core/generators/finalsSwitches')>()),
  FINALS_ROUND_OF_16_ENABLED: true,
}));

import { finalsOffers } from '../../../core/generators/finalsOffer';
import { FinalsTemplateError } from '../../../core/generators/finalsTemplates';
import { asStored, cupNord } from '../../../core/generators/__tests__/finalsMindestpauseKit';
import { GROUPS, teamsOfGroups } from '../../../core/generators/__tests__/finalsSetzregelKit';
import type { FinalsConfig, Tournament } from '../../../types/tournament';
import { conflictsOf } from '../../tournament-management/hooks/useScheduleDraft';

const PLACEMENTS: number[][] = [[], [3], [3, 5], [3, 5, 7]];

/** Alle Wahlen, die das Angebot für diese Gruppen hergibt. */
function selectable(groups: number, perGroup: number): FinalsConfig[] {
  const offered = finalsOffers(Array.from({ length: groups }, () => perGroup)).offers.filter((o) => o.reason === undefined);
  const presets: FinalsConfig['preset'][] = offered.map((o) => o.preset);
  if (groups === 2) { presets.push('all-places'); }
  return presets.flatMap((preset) => PLACEMENTS.map((placements) => ({ preset, ...(placements.length > 0 ? { placements } : {}) })));
}

const VARIANTS: Partial<Tournament>[] = [
  {},
  { groupPhaseGameDuration: 8, finalRoundGameDuration: 15, groupPhaseBreakDuration: 0, breakBetweenPhases: 0, gamePeriods: 2, halftimeBreak: 3 },
];

describe.each(Array.from({ length: 8 }, (_, i) => i + 1))('@ZP-120 erzeugte Spielpläne, %i Gruppen', (groups) => {
  it('zeigen den Hinweis nie', () => {
    const found: string[] = [];
    let built = 0;
    let withOrigin = 0;
    const achtel = new Set<string>();
    for (const perGroup of [3, 4, 5]) {
      for (const config of selectable(groups, perGroup)) {
        for (let fields = 1; fields <= 4; fields++) {
          for (const parallel of [true, false]) {
            const finalsConfig = { ...config, parallelSemifinals: parallel, parallelQuarterfinals: parallel, parallelRoundOf16: parallel };
            for (const variant of VARIANTS) {
              const teams = teamsOfGroups(GROUPS.slice(0, groups), perGroup);
              const base = cupNord({ finalsConfig, numberOfFields: fields, teams, numberOfTeams: teams.length, numberOfGroups: groups, ...variant });
              let t: Tournament;
              try {
                t = asStored(base);
              } catch (error) {
                if (error instanceof FinalsTemplateError) { continue; }
                throw error;
              }
              built++;
              if (t.matches.some((m) => m.isFinal && m.originA !== undefined)) { withOrigin++; }
              if (t.matches.some((m) => m.phase === 'roundOf16')) { achtel.add(config.preset); }
              for (const c of conflictsOf(t, t.matches)) {
                if (c.type === 'dependency_violation') {
                  found.push(`${perGroup} je Gruppe, ${JSON.stringify(finalsConfig)}, ${fields} Felder: ${c.message}`);
                }
              }
            }
          }
        }
      }
    }
    expect(found).toEqual([]);
    // Bei 3, 5, 6 und 7 Gruppen ist ohne Zuteilplätze (B6.5) keine Finalrunde wählbar: dort gibt es nichts zu prüfen
    expect(built > 0).toBe([1, 2, 4, 8].includes(groups));
    expect(withOrigin).toBe(built);
    if (groups === 8) { expect(achtel.size).toBeGreaterThan(0); }
  }, 300_000);
});
