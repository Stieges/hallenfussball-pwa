/**
 * @W1-047 Zwei Gruppen mit eigenem Namen und ohne Kürzel sind zu unterscheiden. Regel für das Kürzel:
 * eingetragenes Kürzel; sonst die ersten zwei Zeichen des Namens ohne führendes „Gruppe “/„Group “;
 * bei gleicher Anzeige zweier Gruppen der Gruppenbuchstabe; ohne Namen der Gruppenbuchstabe.
 */
import { describe, expect, it } from 'vitest';
import type { TournamentGroup } from '../../types/tournament';
import { getGroupShortCode } from '../displayNames';

const codes = (...groups: TournamentGroup[]): string[] => groups.map((group) => getGroupShortCode(group.id, { groups }));
const named = (...names: (string | undefined)[]): TournamentGroup[] =>
  names.map((customName, i) => ({ id: String.fromCharCode(65 + i), ...(customName === undefined ? {} : { customName }) }));

describe('@W1-047 Kürzel einer Gruppe', () => {
  it.each([
    [['Gruppe Nord', 'Gruppe Süd'], ['NO', 'SÜ']],
    [['gruppe nord', 'GROUP süd'], ['NO', 'SÜ']],
    [['Group North', 'Group South'], ['NO', 'SO']],
    [['Gruppe A', 'Gruppe B'], ['A', 'B']],
    [['Gruppe Ost', 'Gruppe West'], ['OS', 'WE']],
    [['Löwen', 'Tiger'], ['LÖ', 'TI']],
    [['Gruppenspiel', 'Tiger'], ['GR', 'TI']],
    [['Nord 1', 'Nord 2'], ['A', 'B']],
    [['Gruppe ', 'Gruppe   '], ['A', 'B']],
    [[undefined, 'Gruppe Süd'], ['A', 'SÜ']],
    [['   ', undefined], ['A', 'B']],
  ])('%j → %j', (names, expected) => {
    expect(codes(...named(...names))).toEqual(expected);
  });

  it('zählt Zeichen, nicht Code-Einheiten, und setzt zerlegte Umlaute zusammen', () => {
    expect(codes(...named('🦁🦁🦁🦁', 'Gruppe Su\u0308d'))).toEqual(['🦁🦁', 'SÜ']);
  });

  it('eingetragenes Kürzel gewinnt und bleibt, auch wenn ein abgeleitetes gleich wäre', () => {
    expect(codes({ id: 'A', customName: 'Gruppe Nord' }, { id: 'B', customName: 'Gruppe Süd', shortCode: 'NO' }))
      .toEqual(['A', 'NO']);
  });

  it('ein abgeleitetes Kürzel weicht dem Buchstaben einer Gruppe ohne Namen', () => {
    expect(codes({ id: 'A' }, { id: 'B', customName: 'Gruppe A' })).toEqual(['A', 'B']);
  });

  it('der Ersatz durch Buchstaben erzeugt keine neue Dopplung', () => {
    // A und B heißen gleich kurz → Buchstaben A/B; C hieße „A“ und muss deshalb ebenfalls weichen.
    expect(codes(...named('Nord 1', 'Nord 2', 'Gruppe A'))).toEqual(['A', 'B', 'C']);
  });

  it('trägt die Turnierleitung den Buchstaben einer anderen Gruppe ein, bleiben beide unterscheidbar', () => {
    const result = codes({ id: 'A' }, { id: 'B', shortCode: 'A' });
    expect(result[1]).toBe('A');
    expect(result[0]).not.toBe('A');
  });

  it('zwei selbst eingetragene gleiche Kürzel bleiben, wie sie sind', () => {
    expect(codes({ id: 'A', shortCode: 'X' }, { id: 'B', shortCode: 'X' })).toEqual(['X', 'X']);
  });

  it('jede Kombination erzeugter Namen ergibt eindeutige Kürzel', () => {
    const pool = [undefined, 'Gruppe A', 'Gruppe B', 'Gruppe C', 'Nord 1', 'Nord 2', 'Gruppe Nord', 'Nordost', 'NO', 'A', 'Gruppe ', 'Süd'];
    for (const a of pool) {
      for (const b of pool) {
        for (const c of pool) {
          const result = codes(...named(a, b, c));
          expect(new Set(result).size, `${String(a)} | ${String(b)} | ${String(c)} → ${result.join(',')}`).toBe(3);
        }
      }
    }
  });

  it('ohne Gruppenliste (nur Kennung) bleibt es die Kennung; ein Gruppen-Objekt braucht keine Liste', () => {
    expect(getGroupShortCode('B')).toBe('B');
    expect(getGroupShortCode({ id: 'A', customName: 'Gruppe Nord' })).toBe('NO');
  });
});
