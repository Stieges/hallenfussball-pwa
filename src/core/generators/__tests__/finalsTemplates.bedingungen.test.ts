/**
 * B1.4 – Bedingungen der Vorlage mit eingeschaltetem Schalter (Record Turniermodi, „Welche Finalrunden angeboten
 * werden“, @TM-176) und @TM-053 (jedes Team hat höchstens einen Platz in der ersten K.-o.-Runde). `:teil`.
 */
import { describe, expect, it, vi } from 'vitest';

vi.mock('../finalsSwitches', () => ({
  FINALS_NEW_TEMPLATES_ENABLED: true, FINALS_ALLOCATION_ENABLED: false, FINALS_ROUND_OF_16_ENABLED: false,
}));

import { buildFinalsTemplate, FinalsTemplateError } from '../finalsTemplates';
import { finalsOffers } from '../finalsOffer';
import { placeFollowUps } from '../../services/followUpPlacement';
import { matchSideTeamId } from '../../models/matchSlot';
import type { FinalsConfig, FinalsPreset, Tournament } from '../../../types/tournament';
import type { PlayoffMatchDefinition } from '../playoffScheduler';
import { cupInput, GROUPS, publishedFinals, teamsOfGroups } from './finalsSetzregelKit';

const sizes = (groups: number, perGroup: number): number[] => Array.from({ length: groups }, () => perGroup);
const build = (groups: number, perGroup: number, config: FinalsConfig): PlayoffMatchDefinition[] =>
  buildFinalsTemplate(groups, sizes(groups, perGroup), config);
const pairs = (plan: readonly PlayoffMatchDefinition[], count: number): string[] =>
  plan.slice(0, count).map((d) => `${d.teamASource.slice(6)} – ${d.teamBSource.slice(6)}`);

describe('@TM-176:teil Eine Finalrunde, die die Gruppen nicht hergeben, entsteht nicht', () => {
  it.each<[number, number, FinalsConfig, RegExp]>([
    [4, 2, { preset: 'top-8' }, /zu klein/],
    [2, 4, { preset: 'top-8' }, /zu klein/],
    [3, 4, { preset: 'top-4' }, /folgt/],
    [8, 3, { preset: 'top-16' }, /Achtelfinale folgt/],
    [3, 4, { preset: 'all-places' }, /nur|folgt/],
    [4, 4, { preset: 'all-places' }, /./],
    [3, 4, { preset: 'final-only' }, /Gruppensieger/],
    [5, 4, { preset: 'top-4' }, /Gruppensieger/],
    [16, 3, { preset: 'top-16' }, /Gruppen/],
  ])('%i × %i mit %j → Fehler', (groups, perGroup, config, message) => {
    expect(() => build(groups, perGroup, config)).toThrow(FinalsTemplateError);
    expect(() => build(groups, perGroup, config)).toThrow(message);
  });

  it('eine unbekannte gespeicherte Wahl ergibt einen Fehler, nie still ein Turnier ohne Finalrunde', () => {
    const config = { preset: 'top-32' } as unknown as FinalsConfig;

    expect(() => build(2, 4, config)).toThrow(FinalsTemplateError);
    expect(() => build(2, 4, config)).toThrow(/folgt/);
  });

  it('2 × 2 mit Halbfinale bleibt möglich (Bedingung (e) gilt nur für neue Turniere)', () => {
    for (const preset of ['top-4', 'all-places', 'final-only'] as const) {
      expect(build(2, 2, { preset }).length).toBeGreaterThan(0);
    }
  });

  it('2 × 5 mit „top-8“: die ersten vier, VF 1A–4B, 2B–3A, 1B–4A, 2A–3B', () => {
    expect(pairs(build(2, 5, { preset: 'top-8' }), 4)).toEqual(['a-1st – b-4th', 'b-2nd – a-3rd', 'b-1st – a-4th', 'a-2nd – b-3rd']);
  });

  it('Platz 5 oder 7 nach einem Viertelfinale → Fehler „nur nach einem Halbfinale mit 4 Teams“', () => {
    for (const place of [5, 7]) {
      expect(() => build(2, 5, { preset: 'top-8', placements: [place] })).toThrow(/nur nach einem Halbfinale mit 4 Teams/);
    }
  });

  it('Platz 5 nach einem Halbfinale mit 4 Teams bleibt möglich', () => {
    expect(build(2, 5, { preset: 'top-4', placements: [5] }).map((d) => d.label)).toContain('Spiel um Platz 5');
  });
});

describe('Vollprobe: 2–8 Gruppen zu 2–6 Teams, jede Wahl – Fehler oder genau so viele Spiele wie angeboten', () => {
  const CHOICES: FinalsPreset[] = ['final-only', 'top-4', 'top-8', 'top-16', 'all-places'];

  it('nie still ein Turnier ohne oder mit zu wenig Finalrunde', () => {
    let built = 0;
    let refused = 0;
    for (let groups = 2; groups <= 8; groups++) {
      for (let perGroup = 2; perGroup <= 6; perGroup++) {
        const { offers } = finalsOffers(sizes(groups, perGroup), { thirdPlace: true });
        for (const preset of CHOICES) {
          let plan: PlayoffMatchDefinition[];
          try {
            plan = build(groups, perGroup, { preset });
          } catch (error) {
            expect(error).toBeInstanceOf(FinalsTemplateError);
            refused++;
            continue;
          }
          const offer = offers.find((o) => o.preset === (preset === 'all-places' ? 'top-4' : preset));
          const placementGames = preset === 'all-places' ? Number(perGroup >= 3) + Number(perGroup >= 4) : 0;
          expect(plan.length, `${String(groups)} × ${String(perGroup)} ${preset}`).toBe((offer?.koMatches ?? -1) + placementGames);
          built++;
        }
      }
    }
    expect(built).toBeGreaterThan(0);
    expect(refused).toBeGreaterThan(0);
  });
});

describe('@TM-053:teil Nach dem Abschluss der letzten Gruppe steht für jedes Team fest, wo es weiterspielt', () => {
  it.each<[number, number, FinalsPreset, number]>([
    [2, 4, 'top-4', 2],
    [4, 4, 'top-4', 1],
    [4, 4, 'top-8', 2],
    [8, 3, 'top-8', 1],
  ])('@TM-053:teil %i × %i mit %s: die ersten %i je Gruppe genau einmal, alle anderen ausgeschieden', async (groups, perGroup, preset, direct) => {
    const names = GROUPS.slice(0, groups);
    const { tournament } = await publishedFinals(cupInput({ preset }, names, perGroup));
    const teams = teamsOfGroups(names, perGroup);

    let placed: Tournament = tournament;
    for (const group of names) {
      placed = placeFollowUps(placed, group, teams.filter((t) => t.group === group).map((t) => t.id)).tournament;
    }

    const firstRoundMatches = placed.matches.filter((m) => m.isFinal === true
      && [m.originA, m.originB].every((o) => o?.kind === 'groupRank'));
    const seats = firstRoundMatches.flatMap((m) => [matchSideTeamId(m, 'A'), matchSideTeamId(m, 'B')]);
    expect(seats).not.toContain(undefined);
    for (const group of names) {
      teams.filter((t) => t.group === group).forEach((team, index) => {
        expect(seats.filter((id) => id === team.id), team.name).toHaveLength(index < direct ? 1 : 0);
      });
    }
  });
});
