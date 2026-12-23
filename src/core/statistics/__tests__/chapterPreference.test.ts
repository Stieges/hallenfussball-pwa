/** Gemerkte Kapitel-Auswahl je Turnier auf diesem Gerät (@DR-067, @DR-070). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readChapterSelection, writeChapterSelection } from '../chapterPreference';

const DEFAULT = ['numbers', 'placement', 'scorers', 'fairPlay'];

/** Testumgebung ist `node` (kein window): ein kleiner Speicher-Ersatz je Test. */
function fakeStorage(overrides: Partial<Storage> = {}): void {
  const data = new Map<string, string>();
  vi.stubGlobal('window', {
    localStorage: {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => { data.set(k, v); },
      ...overrides,
    },
  });
}

beforeEach(() => { fakeStorage(); });
afterEach(() => { vi.unstubAllGlobals(); });

describe('@DR-067 die Auswahl bleibt je Turnier gespeichert', () => {
  it('@DR-067 ohne Eintrag gilt die Vorauswahl', () => {
    expect(readChapterSelection('niko', false)).toEqual(DEFAULT);
  });

  it('@DR-067 Rekorde und Strafstoßschießen-Bilanz sind beim nächsten Öffnen weiter gewählt', () => {
    writeChapterSelection('niko', ['numbers', 'placement', 'scorers', 'fairPlay', 'records', 'shootouts']);
    expect(readChapterSelection('niko', false)).toEqual([...DEFAULT, 'records', 'shootouts']);
  });

  it('@DR-067 je Turnier getrennt', () => {
    writeChapterSelection('niko', ['records']);
    expect(readChapterSelection('niko', false)).toEqual(['records']);
    expect(readChapterSelection('anderes', false)).toEqual(DEFAULT);
  });

  it.each(['kein json', '[1,2]', '{"niko":"records"}', '{"niko":["quatsch",7]}', '{"niko":[]}'])(
    '@DR-067 kaputter Speicher (%s) ergibt die Vorauswahl', raw => {
      window.localStorage.setItem('hallenfussball.statistikKapitel', raw);
      expect(readChapterSelection('niko', false)).toEqual(DEFAULT);
    });

  it('@DR-067 wirft der Speicher, gilt die Vorauswahl und das Schreiben bleibt still', () => {
    fakeStorage({ getItem: () => { throw new Error('gesperrt'); }, setItem: () => { throw new Error('voll'); } });
    expect(() => writeChapterSelection('niko', ['records'])).not.toThrow();
    expect(readChapterSelection('niko', false)).toEqual(DEFAULT);
  });
});

describe('@DR-070 Kindermodus', () => {
  it('@DR-070 die Torschützenliste ist nicht vorausgewählt, auch wenn sie zuletzt gewählt war', () => {
    writeChapterSelection('bambini', ['numbers', 'scorers', 'records']);
    expect(readChapterSelection('bambini', true)).toEqual(['numbers', 'records']);
    expect(readChapterSelection('neu', true)).toEqual(['numbers', 'placement', 'fairPlay']);
  });

  it('@DR-070 war nur die Torschützenliste gemerkt, gilt im Kindermodus die Kinder-Vorauswahl', () => {
    writeChapterSelection('bambini', ['scorers']);
    expect(readChapterSelection('bambini', true)).toEqual(['numbers', 'placement', 'fairPlay']);
  });
});
