/**
 * Regeln „Feld fertig, anderes läuft“ (reine Funktion, Ebene „Regel“), Beispielzeilen wörtlich aus dem Gherkin von @AB-070 bis @AB-073,
 * @AB-071 (Gegenfall) und @AB-045 Zeile 1 (docs/anforderungen/2026-12-03_arbeitsplatz-aufbau-und-wege.md), nicht aus dem Code abgelesen.
 * Anpfiffzeiten als Minuten nach Mitternacht, damit „früher“ und „später“ lesbar bleiben (14:10 = 850).
 */
import { describe, expect, it } from 'vitest';
import { leerHinweis, type FeldLage } from '../leerHinweis';

const uhr = (std: number, min: number): number => std * 60 + min;
/** Ein Feld, auf dem alles beendet ist. */
const fertig = (feld: number): FeldLage => ({ feld, offen: 0, laufend: null });
/** Ein Feld, auf dem Spiel `nummer` seit `anpfiff` läuft. */
const laeuft = (feld: number, nummer: number, anpfiff: number): FeldLage => ({ feld, offen: 1, laufend: { nummer, anpfiffMs: anpfiff } });
/** Ein Feld, auf dem noch Spiele anstehen, aber keins läuft. */
const steht = (feld: number, offen = 1): FeldLage => ({ feld, offen, laufend: null });

describe('@AB-070 Sind auf einem Feld alle Spiele beendet und läuft auf einem anderen noch eins, sagt die App das und führt dorthin [Regel]', () => {
  it.each([
    ['Zeile 1', 'Feld 2 ist fertig, auf Feld 1 läuft das Finale (Spiel 24)', 2, [laeuft(1, 24, uhr(14, 0)), fertig(2)], 1, 24],
    ['Zeile 2', 'Feld 1 ist fertig, auf Feld 2 läuft Spiel 23', 1, [fertig(1), laeuft(2, 23, uhr(14, 0))], 2, 23],
    ['Zeile 3', 'Feld 3 ist fertig, auf Feld 1 läuft Spiel 18, Feld 2 ist fertig', 3, [laeuft(1, 18, uhr(14, 0)), fertig(2), fertig(3)], 1, 18],
  ] as const)('@AB-070 %s [Regel] %s: der Hinweis nennt das andere Feld und die Nummer, die Taste führt dorthin', (_zeile, _lage, feld, felder, anderes, nummer) => {
    expect(leerHinweis({ feld, felder })).toEqual({ art: 'andereLaeuft', haupt: { feld: anderes, nummer }, weitere: [], mitTaste: true });
  });
});

describe('@AB-072 Laufen auf mehreren anderen Feldern Spiele, nennt der Hinweis das Spiel, das am längsten läuft [Regel]', () => {
  it('@AB-072 Zeile 1 [Regel] 14:40, Feld 2 fertig; Feld 1: Spiel 24 (Anpfiff 14:10), Feld 3: Spiel 25 (Anpfiff 14:25): Hauptsatz Feld 1, Spiel 24; darunter Feld 3: Spiel 25', () => {
    expect(leerHinweis({ feld: 2, felder: [laeuft(1, 24, uhr(14, 10)), fertig(2), laeuft(3, 25, uhr(14, 25))] })).toEqual({
      art: 'andereLaeuft', haupt: { feld: 1, nummer: 24 }, weitere: [{ feld: 3, nummer: 25 }], mitTaste: true,
    });
  });

  it('@AB-072 Zeile 2 [Regel] 14:40, Feld 2 fertig; Feld 1: Spiel 26 (Anpfiff 14:30), Feld 3: Spiel 21 (Anpfiff 14:05): Hauptsatz Feld 3, Spiel 21 (nicht das jüngste); darunter Feld 1: Spiel 26', () => {
    expect(leerHinweis({ feld: 2, felder: [laeuft(1, 26, uhr(14, 30)), fertig(2), laeuft(3, 21, uhr(14, 5))] })).toEqual({
      art: 'andereLaeuft', haupt: { feld: 3, nummer: 21 }, weitere: [{ feld: 1, nummer: 26 }], mitTaste: true,
    });
  });

  it('@AB-072 Zeile 3 [Regel] 14:40, Feld 3 fertig; Feld 1: Spiel 18 (14:20), Feld 2: Spiel 19 (14:15), Feld 4: Spiel 20 (14:35): Hauptsatz Feld 2, Spiel 19; darunter „Feld 1: Spiel 18, dann Feld 4: Spiel 20“ in dieser Reihenfolge', () => {
    const r = leerHinweis({ feld: 3, felder: [laeuft(1, 18, uhr(14, 20)), laeuft(2, 19, uhr(14, 15)), fertig(3), laeuft(4, 20, uhr(14, 35))] });
    expect(r).toEqual({ art: 'andereLaeuft', haupt: { feld: 2, nummer: 19 }, weitere: [{ feld: 1, nummer: 18 }, { feld: 4, nummer: 20 }], mitTaste: true });
  });

  it('Zusatz (ohne Kennung, „Vorschlag, nicht vorgelegt“ im Record) zu @AB-072 [Regel] bei gleicher Anpfiffzeit gilt das Feld mit der kleineren Nummer', () => {
    const r = leerHinweis({ feld: 1, felder: [fertig(1), laeuft(3, 26, uhr(14, 0)), laeuft(2, 25, uhr(14, 0))] });
    expect(r).toMatchObject({ haupt: { feld: 2, nummer: 25 }, weitere: [{ feld: 3, nummer: 26 }] });
  });
});

describe('@AB-073 Ein Helfer, der nur seinem Feld zugeteilt ist, sieht nur den Satz, wo noch gespielt wird, ohne Taste [Regel]', () => {
  const felder = [laeuft(1, 24, uhr(14, 0)), fertig(2)];

  it('@AB-073 Zeile 1 [Regel] Olli (Turnierleitung), Feld 2 offen, auf Feld 1 läuft Spiel 24: mit Taste „Zu Feld 1“', () => {
    expect(leerHinweis({ feld: 2, felder })).toMatchObject({ art: 'andereLaeuft', haupt: { feld: 1, nummer: 24 }, mitTaste: true });
  });

  it('@AB-073 Zeile 2 [Regel] Tom (Helfer, nur Feld 2 zugeteilt): derselbe Hinweis ohne Taste', () => {
    expect(leerHinweis({ feld: 2, felder, nurEigenesFeld: true })).toMatchObject({ art: 'andereLaeuft', haupt: { feld: 1, nummer: 24 }, mitTaste: false });
  });
});

describe('@AB-071 Läuft auf keinem anderen Feld ein Spiel, gilt der schon geregelte Hinweis und nicht „läuft noch“ [Regel]', () => {
  it('@AB-071 Zeile 1 [Regel] auf Feld 2 sind alle Spiele beendet, auf Feld 1 steht eins an, aber keins läuft: „Auf Feld 2 steht kein Spiel an“, kein „läuft noch“', () => {
    expect(leerHinweis({ feld: 2, felder: [steht(1), fertig(2)] })).toEqual({ art: 'keinSpielAnFeld' });
  });

  it('@AB-071 Zeile 2 [Regel] auf Feld 2 und auf Feld 1 sind alle Spiele beendet, im Turnier steht kein Spiel mehr an: „Kein Spiel mehr“ mit dem Weg zum Abschluss', () => {
    expect(leerHinweis({ feld: 2, felder: [fertig(1), fertig(2)] })).toEqual({ art: 'keinSpielMehr' });
  });

  it('Zusatz (ohne Kennung) [Regel] Notzweig zu @AB-071 Zeile 3: steht auf dem Feld noch ein Spiel an und läuft auf Feld 1 eins, gilt neutral der Hinweis aus @AB-045, nie „läuft noch“', () => {
    // Zeile 3 selbst (Stand des letzten Spiels und „beendet“, @AP-047) prüfen `useArbeitsplatzZwischenSpielen.test.tsx` [App] und `ArbeitsplatzZwischenSpielen.test.tsx` [UI]
    const r = leerHinweis({ feld: 2, felder: [laeuft(1, 24, uhr(14, 0)), steht(2)] });
    expect(r).toEqual({ art: 'keinSpielAnFeld' });
  });
});

describe('@AB-045 Eine Ansicht ohne Inhalt sagt, warum sie leer ist, und nennt den Weg weiter [Regel]', () => {
  it('@AB-045 Zeile 1 [Regel] das Cockpit von Feld 2, auf Feld 2 steht noch kein Spiel an, auf keinem anderen läuft eins: „Auf Feld 2 steht kein Spiel an“ (Weg zum Spielplan)', () => {
    expect(leerHinweis({ feld: 2, felder: [steht(1, 2), fertig(2)] })).toEqual({ art: 'keinSpielAnFeld' });
  });
});
