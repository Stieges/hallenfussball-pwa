/**
 * Regel "Welches Feld zeigt der Arbeitsplatz beim Öffnen" (reine Funktion, Ebene "Regel"), aus dem Gherkin von @AB-036
 * (docs/anforderungen/2026-12-03_arbeitsplatz-aufbau-und-wege.md): das "Hallencup Süd" hat zwei Felder.
 */
import { describe, expect, it } from 'vitest';
import { feldBeimOeffnen, feldDesSpiels } from '../feldBeimOeffnen';

const zweiFelder = { anzahlFelder: 2 };

describe('@AB-036 Beim Öffnen zeigt der Arbeitsplatz das Feld, das Olli am wahrscheinlichsten meint [Regel]', () => {
  it('@AB-036 Zeile 1 [Regel] die Adresse nennt Feld 2: Feld 2', () => {
    expect(feldBeimOeffnen({ ...zweiFelder, adresseFeld: '2', felderMitLaufendemSpiel: [1], zuletztGesehen: 1 })).toBe(2);
  });

  it('@AB-036 Zeile 2 [Regel] die Adresse nennt kein Feld, auf Feld 2 läuft ein Spiel, auf Feld 1 keins: Feld 2', () => {
    expect(feldBeimOeffnen({ ...zweiFelder, adresseFeld: null, felderMitLaufendemSpiel: [2], zuletztGesehen: null })).toBe(2);
  });

  it('@AB-036 Zeile 3 [Regel] die Adresse nennt kein Feld, auf beiden läuft ein Spiel, Olli hat zuletzt Feld 2 gesehen: Feld 2', () => {
    expect(feldBeimOeffnen({ ...zweiFelder, adresseFeld: null, felderMitLaufendemSpiel: [1, 2], zuletztGesehen: 2 })).toBe(2);
  });

  it('@AB-036 Zeile 4 [Regel] die Adresse nennt kein Feld, auf keinem läuft ein Spiel: Feld 1', () => {
    expect(feldBeimOeffnen({ ...zweiFelder, adresseFeld: null, felderMitLaufendemSpiel: [], zuletztGesehen: null })).toBe(1);
  });
});

describe('Festlegung ohne Kennung zu @AB-036 [Regel]', () => {
  it('Festlegung (ohne Kennung) [Regel] eine ungültige Adresse (abc, 9, 0, leer) gilt als „nennt kein Feld“', () => {
    for (const adresseFeld of ['abc', '9', '0', '']) {
      expect(feldBeimOeffnen({ ...zweiFelder, adresseFeld, felderMitLaufendemSpiel: [2], zuletztGesehen: null })).toBe(2);
      expect(feldBeimOeffnen({ ...zweiFelder, adresseFeld, felderMitLaufendemSpiel: [], zuletztGesehen: null })).toBe(1);
    }
  });
});

describe('Zusatz (ohne Kennung) zu @AB-051: die Tafel nennt das Feld des gezeigten Spiels [Regel]', () => {
  it('Zusatz (ohne Kennung) [Regel] nach Abschluss zeigt die Tafel das letzte Spiel des Turniers: lief es auf Feld 2, steht dort „Feld 2“, nicht das gewählte Feld 1', () => {
    expect(feldDesSpiels({ field: 2 }, 1)).toBe(2);
  });

  it('Zusatz (ohne Kennung) [Regel] ohne Spiel gilt das gewählte Feld', () => {
    expect(feldDesSpiels(undefined, 3)).toBe(3);
  });
});
