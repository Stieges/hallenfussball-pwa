/**
 * LT-6 „Spiel fortsetzen“ – reine Regeln (model/fortsetzen.ts). Werte aus @SL-074 (zwei Abschnitte zu 6 Minuten, Restzeit 0:40 →
 * Spielzeit 5:20 im zweiten Abschnitt) und @SL-075 (nur in den 30 Sekunden, nicht nach „Weiter“).
 */
import { describe, expect, it } from 'vitest';
import { folgespielAmFeld, fortsetzenMoeglich, fortsetzenUhrMs, restGrenzenOf, type FeldSpiel, type FortsetzenAnsicht } from '../fortsetzen';

/** Spiel 11 mit Ablauf beendet: zweiter Abschnitt 6:00–12:00 auf der Spieluhr, letztes Tor bei 1:00 im Abschnitt. */
const BEENDET: FortsetzenAnsicht = {
  status: 'finished', quittungRestMs: 10_000, fortsetzenSperre: null, sectionLimitMs: 360_000, fortsetzenFruehestMs: 60_000, limitClockMs: 720_000,
};
const LAGE = { kannSteuern: true, endstandSteht: true };

describe('LT-6 fortsetzenMoeglich', () => {
  it('@SL-074 beendet durch Ablauf, Endstand steht, Steuer: angeboten', () => {
    expect(fortsetzenMoeglich(BEENDET, LAGE)).toBe(true);
  });

  it.each([
    ['@SL-075 Z. 1 nach „Weiter“', BEENDET, { ...LAGE, endstandSteht: false }],
    ['@SL-075 Z. 2 nach 30 Sekunden', { ...BEENDET, quittungRestMs: 0 }, LAGE],
    ['@SL-075 Z. 3 schon einmal fortgesetzt', { ...BEENDET, fortsetzenSperre: 'ALREADY_CONTINUED' as const }, LAGE],
    ['@SL-146 Abpfiff von Hand', { ...BEENDET, fortsetzenSperre: 'NOT_ENDED_BY_CLOCK' as const }, LAGE],
    ['@SL-104 nach dem Strafstoßschießen', { ...BEENDET, fortsetzenSperre: 'SHOOTOUT_FINISHED' as const }, LAGE],
    ['ohne Steuer', BEENDET, { ...LAGE, kannSteuern: false }],
    ['Spiel läuft', { ...BEENDET, status: 'running' as const }, LAGE],
    ['Ersatz-Ansicht ohne Engine (keine Sperre bekannt)', { ...BEENDET, fortsetzenSperre: undefined }, LAGE],
    ['letzter Eintrag genau beim Abpfiff (keine Restzeit möglich)', { ...BEENDET, fortsetzenFruehestMs: 360_000 }, LAGE],
  ])('nicht angeboten: %s', (_name, ansicht, lage) => {
    expect(fortsetzenMoeglich(ansicht, lage)).toBe(false);
  });

  it('ohne Ansicht nie', () => {
    expect(fortsetzenMoeglich(null, LAGE)).toBe(false);
  });
});

describe('LT-6 Restzeit und Uhrstand', () => {
  it('@SL-074 Restzeit 0:40 → Spieluhr 11:20 (Spielzeit 5:20 im zweiten Abschnitt)', () => {
    expect(fortsetzenUhrMs(BEENDET, 40)).toBe(680_000);
  });

  it('Grenzen: höchstens bis zum letzten Eintrag des Abschnitts (5:00), Vorbelegung 1:00, kleinster Schritt 0:10', () => {
    expect(restGrenzenOf(BEENDET)).toEqual({ min: 10, max: 300, start: 60 });
  });

  it('Grenzen: Eintrag 5 Sekunden vor Schluss → höchstens 0:05, Vorbelegung und Minimum ebenso', () => {
    expect(restGrenzenOf({ sectionLimitMs: 360_000, fortsetzenFruehestMs: 355_000 })).toEqual({ min: 5, max: 5, start: 5 });
  });
});

/**
 * @SL-075 Z. 1 („das nächste Spiel 12 auf demselben Feld ist schon angepfiffen“), @AP-015 („längstens bis zum Anpfiff des nächsten Spiels“):
 * gleiche Regel wie die Datenbank (@SL-258, @SL-146 Z. 2): ein anderes Spiel desselben Felds, das läuft, pausiert ist oder NACH diesem
 * angepfiffen und schon beendet ist. Spiel 11 ist bei 1000 beendet; die Spiele der Liste sind alle auf diesem Feld (andere Felder gibt es hier nicht).
 */
describe('@SL-075 Z. 1 / @AP-015 Folgespiel am Feld', () => {
  const SPIEL_11: FeldSpiel = { id: 'm11', laeuft: false, beendetAm: 1_000 };
  const spiel = (id: string, laeuft: boolean, beendetAm: number | null): FeldSpiel => ({ id, laeuft, beendetAm });

  it.each([
    ['@SL-075 Z. 1 das nächste Spiel 12 läuft', [spiel('m12', true, null)]],
    ['@SL-146 Z. 2 Spiel 12 wurde nach Spiel 11 angepfiffen und ist schon beendet', [spiel('m12', false, 2_000)]],
  ])('Taste gesperrt: %s', (_name, andere) => {
    expect(folgespielAmFeld(SPIEL_11, andere)).toBe(true);
    expect(fortsetzenMoeglich(BEENDET, { ...LAGE, folgespielAmFeld: folgespielAmFeld(SPIEL_11, andere) })).toBe(false);
  });

  it.each([
    ['ein noch nicht angepfiffenes Folgespiel (@AP-015: erst der Anpfiff beendet das Fenster)', [spiel('m12', false, null)]],
    ['ein Spiel desselben Felds, das VOR Spiel 11 beendet wurde', [spiel('m10', false, 500)]],
    ['kein anderes Spiel auf dem Feld (andere Felder gehören nicht in die Liste)', []],
    ['nur Spiel 11 selbst in der Liste', [SPIEL_11]],
  ])('Gegenbeispiel, Taste bleibt: %s', (_name, andere) => {
    expect(folgespielAmFeld(SPIEL_11, andere)).toBe(false);
    expect(fortsetzenMoeglich(BEENDET, { ...LAGE, folgespielAmFeld: folgespielAmFeld(SPIEL_11, andere) })).toBe(true);
  });

  it('Gegenbeispiel: Kennt das Gerät das Ende von Spiel 11 nicht, sperrt nur ein laufendes Spiel, kein beendetes', () => {
    const unbekannt = { ...SPIEL_11, beendetAm: null };
    expect(folgespielAmFeld(unbekannt, [spiel('m12', false, 2_000)])).toBe(false);
    expect(folgespielAmFeld(unbekannt, [spiel('m12', true, null)])).toBe(true);
  });

  it('ohne Angabe „Folgespiel am Feld“ bleibt alles wie bisher (Taste da)', () => {
    expect(fortsetzenMoeglich(BEENDET, LAGE)).toBe(true);
    expect(fortsetzenMoeglich(BEENDET, { ...LAGE, folgespielAmFeld: false })).toBe(true);
  });
});
