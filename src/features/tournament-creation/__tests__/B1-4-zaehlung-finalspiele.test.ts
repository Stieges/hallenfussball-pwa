/**
 * Zahl der Spiele im Assistenten (Record Wizard, @W4-020, @W4-021). Seit B1.5 PR 2b-2 (Finalrunde für 4 und 8 Gruppen
 * offen) zählt sie wie der Plan: je Feld Teams − 1 plus gewählte Platzierungsspiele, gesperrte Wahlen fallen zurück.
 */
import { describe, expect, it } from 'vitest';
import { countTournamentMatches } from '../utils/smartConfigCalculator';
import type { FinalsPreset } from '../../../types/tournament';

describe('@W4-021 Spielzahl mit Finalrunde wie im Plan', () => {
  it.each<[number, number, FinalsPreset, number]>([
    [8, 2, 'none', 12],
    [8, 2, 'final-only', 13],
    [8, 2, 'top-4', 16],
    [8, 2, 'top-8', 16],
    [8, 2, 'top-16', 16],
    [8, 2, 'all-places', 18],
    [6, 2, 'all-places', 11],
    [4, 2, 'all-places', 6],
    [12, 3, 'top-4', 18],
    [12, 3, 'all-places', 18],
    [16, 4, 'top-4', 28],
    [16, 4, 'top-8', 32],
    [16, 4, 'all-places', 28],
    [15, 5, 'top-8', 15],
    [16, 8, 'top-16', 16],
  ])('%i Teams, %i Gruppen, %s → %i Spiele', (teams, groupCount, finalsPlan, total) => {
    expect(countTournamentMatches(teams, { groupCount, finalsPlan })).toBe(total);
  });
});
