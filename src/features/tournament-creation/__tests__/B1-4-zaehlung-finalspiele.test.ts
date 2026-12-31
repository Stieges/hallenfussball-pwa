// @vitest-environment jsdom
// Der Planer liest Vorgaben, die die Sprachdatei laden; die braucht ein Dokument.
/**
 * Zahl der Spiele im Assistenten (Record Wizard, @W4-020, @W4-021). Seit B1.5 PR 2b-2 (Finalrunde für 4 und 8 Gruppen
 * offen) zählt sie wie der Plan: je Feld Teams − 1 plus gewählte Platzierungsspiele, gesperrte Wahlen fallen zurück.
 * Seit B2.3 kommt die Zahl der Empfehlung aus dem Planer; die Formel mit Rückfall dient nur noch der Dauer-Schätzung,
 * wenn kein Plan erzeugbar ist. Wo der Generator die Wahl ablehnt (3 und 5 Gruppen mit Finalrunde), nennt die
 * Empfehlung keine Zahl.
 */
import { describe, expect, it } from 'vitest';
import { finalsMatchCount } from '../utils/smartConfigCalculator';
import { planMatches } from './planMatches.testkit';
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
    const groupGames = Array.from({ length: groupCount }, (_, i) => Math.floor(teams / groupCount) + (i < teams % groupCount ? 1 : 0))
      .reduce((sum, size) => sum + (size * (size - 1)) / 2, 0);
    expect(groupGames + finalsMatchCount(teams, groupCount, finalsPlan)).toBe(total);
    // abgelehnt: 3 und 5 Gruppen mit Finalrunde, sowie Feldgrößen, für die die Gruppen zu klein sind
    const abgelehnt = ['12/3/top-4', '12/3/all-places', '15/5/top-8', '8/2/top-8', '8/2/top-16', '16/8/top-16'];
    const erzeugbar = !abgelehnt.includes(`${String(teams)}/${String(groupCount)}/${finalsPlan}`);
    expect(planMatches(teams, { groupCount, finalsPlan })).toBe(erzeugbar ? total : null);
  });
});
