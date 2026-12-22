import { describe, expect, it } from 'vitest';
import { defaultChapters, orderedChapters } from '../chapters';

describe('@DR-065 Kapitel-Auswahl', () => {
  it('@DR-065 die Vorauswahl ist Turnier in Zahlen, Endplatzierung, Torschützenliste, Fair-Play-Tabelle', () => {
    expect(defaultChapters(false)).toEqual(['numbers', 'placement', 'scorers', 'fairPlay']);
  });

  it.each([
    ['die Vorauswahl unverändert', ['fairPlay', 'scorers', 'placement', 'numbers'], ['numbers', 'placement', 'scorers', 'fairPlay']],
    ['zusätzlich Rekorde, ohne Endplatzierung', ['records', 'fairPlay', 'numbers', 'scorers'], ['numbers', 'scorers', 'fairPlay', 'records']],
    ['nur Fair-Play-Tabelle und Strafstoßschießen-Bilanz', ['shootouts', 'fairPlay'], ['fairPlay', 'shootouts']],
  ])('@DR-065 die Reihenfolge steht fest, egal in welcher Folge gewählt wurde: %s', (_name, selection, expected) => {
    expect(orderedChapters(selection)).toEqual(expected);
  });

  it('Unbekanntes und Doppeltes fällt heraus', () => {
    expect(orderedChapters(['fairPlay', 'x', 'fairPlay'])).toEqual(['fairPlay']);
  });

  it('@DR-070 im Kindermodus ist die Torschützenliste nicht vorausgewählt', () => {
    expect(defaultChapters(true)).toEqual(['numbers', 'placement', 'fairPlay']);
  });
});
