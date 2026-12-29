/**
 * B1.5 PR 2b-1: Mit 1 oder 2 Gruppen entstehen dieselben Pläne wie ohne die Ableitung (Schalter wie in der App, aus).
 * Ergänzt @TM-229 („bleibt beim Halbfinale“): weder Spiele noch Zeiten noch Fehler ändern sich.
 */
import { describe, expect, it } from 'vitest';
import { generateFullSchedule } from '../../../core/generators';
import { withEffectiveFinals } from '../../../core/generators/finalsChoice';
import { TournamentCreationService } from '../../../core/services/TournamentCreationService';
import { testUuid } from '../../../test/testIds';
import type { FinalsConfig, FinalsPreset, Tournament } from '../../../types/tournament';

const PRESETS: FinalsPreset[] = ['none', 'final-only', 'top-4', 'top-8', 'top-16', 'all-places'];
const SIZES: number[][] = [[4], [6], [2, 2], [3, 3], [3, 4], [4, 4], [5, 5], [6, 6]];

function draft(sizes: number[], finalsConfig: FinalsConfig): Tournament {
  const teams = sizes.flatMap((size, group) => Array<string>(size).fill(String.fromCharCode(65 + group)))
    .map((group, i) => ({ id: testUuid(i + 1), name: `Team ${String(i + 1)}`, group }));
  return TournamentCreationService.draftFrom({
    title: 'Cup', date: '2030-01-05', timeSlot: '09:00', numberOfFields: 2, groupSystem: 'groupsAndFinals',
    numberOfGroups: sizes.length, numberOfTeams: teams.length, teams, finalsConfig,
  });
}

function outcome(tournament: Tournament): string[] {
  try {
    const matches = generateFullSchedule(tournament).allMatches;
    // Spiel-IDs sind je Erzeugung neu: Verweise auf Spiele werden zur Stelle im Plan
    const place = new Map(matches.map((m, i) => [m.id, `#${String(i)}`]));
    const stable = (side: unknown): string =>
      JSON.stringify(side ?? null, (key, value: unknown) => (key === 'matchId' ? place.get(String(value)) : value));
    return matches.map((m) =>
      [m.startTime.toISOString(), m.field, m.phase, m.finalType, m.label, stable(m.slotA), stable(m.slotB), m.homeTeam, m.awayTeam].join('|'));
  } catch (error) {
    return [`Fehler: ${error instanceof Error ? error.message : String(error)}`];
  }
}

describe('@TM-229:teil Plangleichheit bei 1 und 2 Gruppen', () => {
  it.each(SIZES.flatMap((sizes) => PRESETS.map((preset) => [sizes.join('+'), preset, sizes] as const)))(
    '%s Teams, %s', (_label, preset, sizes) => {
      const tournament = draft(sizes, { preset });
      expect(outcome(withEffectiveFinals(tournament))).toEqual(outcome(tournament));
    });
});
