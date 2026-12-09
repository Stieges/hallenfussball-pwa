/**
 * Regeln „Feld fertig, anderes läuft“ (reine Funktion, Ebene „Regel“), aus dem Gherkin von @AB-070 bis @AB-073 und @AB-045/@AB-071
 * (docs/anforderungen/2026-12-03_arbeitsplatz-aufbau-und-wege.md), nicht aus dem Code abgelesen.
 */
import { describe, expect, it } from 'vitest';
import { leerHinweis, type FeldLage } from '../leerHinweis';

const lage = (feld: number, offen: number, laufend: FeldLage['laufend'] = null): FeldLage => ({ feld, offen, laufend });

describe('@AB-070 Feld fertig, auf einem anderen läuft noch ein Spiel [Regel]', () => {
  it('@AB-070 Zeile 1 [Regel] Feld 1 fertig, auf Feld 2 läuft Spiel 24: Hinweis mit Taste „Zu Feld 2“', () => {
    expect(leerHinweis({ feld: 1, felder: [lage(1, 0), lage(2, 1, { nummer: 24, anpfiffMs: 1000 })] })).toEqual({
      art: 'andereLaeuft', haupt: { feld: 2, nummer: 24 }, weitere: [], mitTaste: true,
    });
  });
});

describe('@AB-072 Hauptfeld und weitere laufende Felder [Regel]', () => {
  it('@AB-072 Zeile 1 [Regel] Haupt ist das früheste Anpfiff, die übrigen stehen als weitere dahinter', () => {
    const r = leerHinweis({ feld: 1, felder: [lage(1, 0), lage(2, 1, { nummer: 25, anpfiffMs: 2000 }), lage(3, 1, { nummer: 24, anpfiffMs: 1000 })] });
    expect(r).toEqual({ art: 'andereLaeuft', haupt: { feld: 3, nummer: 24 }, weitere: [{ feld: 2, nummer: 25 }], mitTaste: true });
  });

  it('@AB-072 Zeile 2 [Regel] Gleicher Anpfiff: das Feld mit der kleineren Nummer ist Haupt', () => {
    const r = leerHinweis({ feld: 1, felder: [lage(1, 0), lage(3, 1, { nummer: 26, anpfiffMs: 1000 }), lage(2, 1, { nummer: 25, anpfiffMs: 1000 })] });
    expect(r).toMatchObject({ art: 'andereLaeuft', haupt: { feld: 2, nummer: 25 }, weitere: [{ feld: 3, nummer: 26 }] });
  });

  it('@AB-072 Zeile 3 [Regel] Das gezeigte Feld selbst zählt nie als „anderes“', () => {
    const r = leerHinweis({ feld: 1, felder: [lage(1, 1, { nummer: 3, anpfiffMs: 1 }), lage(2, 0)] });
    expect(r.art).not.toBe('andereLaeuft');
  });
});

describe('@AB-073 Wer nur ein Feld hat, sieht nur den Satz [Regel]', () => {
  it('@AB-073 Zeile 2 [Regel] Helfer nur für Feld 1: Satz „läuft noch Spiel 24“, ohne Taste', () => {
    const r = leerHinweis({ feld: 1, felder: [lage(1, 0), lage(2, 1, { nummer: 24, anpfiffMs: 1 })], nurEigenesFeld: true });
    expect(r).toMatchObject({ art: 'andereLaeuft', haupt: { feld: 2, nummer: 24 }, mitTaste: false });
  });
});

describe('@AB-071 / @AB-045 Nirgends läuft ein Spiel [Regel]', () => {
  it('@AB-071 Zeile 1 [Regel] Nirgends läuft eins, es steht noch etwas an: „kein Spiel an diesem Feld“', () => {
    expect(leerHinweis({ feld: 1, felder: [lage(1, 0), lage(2, 2)] })).toEqual({ art: 'keinSpielAnFeld' });
  });

  it('@AB-071 Zeile 2 [Regel] Im ganzen Turnier steht nichts mehr an: „kein Spiel mehr“', () => {
    expect(leerHinweis({ feld: 1, felder: [lage(1, 0), lage(2, 0)] })).toEqual({ art: 'keinSpielMehr' });
  });
});
