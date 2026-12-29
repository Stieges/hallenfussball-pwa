/**
 * B1.5 PR 2b-1: Mit 1 oder 2 Gruppen entstehen dieselben Pläne wie ohne die Ableitung (Schalter wie in der App, aus).
 * Ergänzt @TM-229 („bleibt beim Halbfinale“): weder Spiele noch Zeiten noch Fehler ändern sich.
 */
import { describe, expect, it } from 'vitest';
import { generateFullSchedule } from '../../../core/generators';
import { withEffectiveFinals } from '../../../core/generators/finalsChoice';
import { TournamentCreationService } from '../../../core/services/TournamentCreationService';
import { testUuid } from '../../../test/testIds';
import type { FinalsConfig, FinalsPreset, Match, Tournament } from '../../../types/tournament';

const PRESETS: FinalsPreset[] = ['none', 'final-only', 'top-4', 'top-8', 'top-16', 'all-places'];
const SIZES: number[][] = [[4], [6], [2, 2], [3, 3], [3, 4], [4, 4], [5, 5], [6, 6]];

/** Entwurf mit Gruppen zu `sizes` Teams; `removed` = zusätzlich entfernte Teams in der letzten Gruppe. */
function draft(sizes: number[], finalsConfig: FinalsConfig, removed = 0): Tournament {
  const letters = sizes.flatMap((size, group) => Array<string>(size).fill(String.fromCharCode(65 + group)));
  const teams = [...letters, ...Array<string>(removed).fill(String.fromCharCode(64 + sizes.length))]
    .map((group, i) => ({
      id: testUuid(i + 1), name: `Team ${String(i + 1)}`, group, ...(i >= letters.length ? { isRemoved: true } : {}),
    }));
  return TournamentCreationService.draftFrom({
    title: 'Cup', date: '2030-01-05', timeSlot: '09:00', numberOfFields: 2, groupSystem: 'groupsAndFinals',
    numberOfGroups: sizes.length, numberOfTeams: letters.length, teams, finalsConfig,
  });
}

/** Gespeicherte Spiele eines Turniers, das mit Halbfinale festgelegt wurde. */
function storedMatches(tournament: Tournament): Match[] {
  const plan = generateFullSchedule({ ...tournament, finalsConfig: { preset: 'top-4' } });
  return plan.allMatches.map((m, i) => ({
    id: m.id, round: i + 1, field: m.field, slot: m.slot, slotA: m.slotA, slotB: m.slotB, originA: m.originA,
    originB: m.originB, group: m.group, phase: m.phase, finalType: m.finalType, label: m.label,
    isFinal: m.phase !== 'groupStage', scheduledTime: m.startTime, matchNumber: m.matchNumber,
  }));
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

/** Ausdrücklich beantwortete Plätze; „Alle Plätze“ auch ohne Antwort. */
const ANSWERED: FinalsConfig[] = [
  { preset: 'top-4', placements: [3, 5] },
  { preset: 'top-8', placements: [3] },
  { preset: 'all-places', placements: [] },
  { preset: 'all-places', placements: [3, 5] },
  { preset: 'all-places' },
];

describe('@TM-229:teil @TM-247:teil Plangleichheit mit entferntem Team, gespeicherten Spielen und Plätzen', () => {
  it.each(([[3, 3], [4, 4], [5, 5]] as const).flatMap((sizes) => ANSWERED.map(
    (config) => [sizes.join('+'), config.preset, JSON.stringify(config.placements ?? 'offen'), sizes, config] as const,
  )))('%s Teams, %s, Plätze %s', (_label, _preset, _places, sizes, config) => {
    const tournament = draft([...sizes], config, 1);
    const stored = storedMatches(tournament);
    const withStored = { ...tournament, matches: stored };
    expect(outcome(withEffectiveFinals(withStored))).toEqual(outcome(withStored));
    // Neu-Planen: leere Spielliste, die gespeicherten Spiele zählen für die Ableitung mit
    expect(outcome(withEffectiveFinals(tournament, stored))).toEqual(outcome(tournament));
  });
});
