/**
 * B1.4 – Die Zahl der Spiele im Assistenten bleibt genau wie vor dem Umbau der Vorlagen (Record Wizard, @W4-020,
 * @W4-021; B1.5 stellt mit dem Öffnen auf den Plan um). Die Werte sind vor dem Umbau erhoben und stehen fest.
 */
import { describe, expect, it } from 'vitest';
import { countTournamentMatches } from '../utils/smartConfigCalculator';
import type { FinalsPreset } from '../../../types/tournament';

describe('@W4-021 Spielzahl mit Finalrunde wie bisher', () => {
  it.each<[number, number, FinalsPreset, number]>([
    [8, 2, 'none', 12],
    [8, 2, 'final-only', 13],
    [8, 2, 'top-4', 16],
    [8, 2, 'top-8', 16],
    [8, 2, 'top-16', 16],
    [8, 2, 'all-places', 18],
    [6, 2, 'all-places', 11],
    [4, 2, 'all-places', 6],
    [12, 3, 'top-4', 22],
    [12, 3, 'all-places', 22],
    [16, 4, 'top-4', 28],
    [16, 4, 'top-8', 34],
    [16, 4, 'all-places', 34],
    [15, 5, 'top-8', 25],
    [16, 8, 'top-16', 24],
  ])('%i Teams, %i Gruppen, %s → %i Spiele', (teams, groupCount, finalsPlan, total) => {
    expect(countTournamentMatches(teams, { groupCount, finalsPlan })).toBe(total);
  });
});
