/** Adresse der Ansicht „Offene Punkte“ (@TM-110): Parameter, Sprungziele, Umschreiben der alten Adressen. */
import { describe, expect, it } from 'vitest';
import { leseAbschnitt, leseHinweis, migriereAlteParameter, mitAbschnitt, mitOffenePunkte, offenePunkteSuche, ohneOffenePunkte } from '../offenePunkteRoute';

const p = (s: string) => new URLSearchParams(s);

describe('offenePunkteRoute', () => {
  it('Sprungziele für den Abschluss', () => {
    expect(offenePunkteSuche()).toBe('offen=1');
    expect(offenePunkteSuche({ abschnitt: 'klaeren' })).toBe('offen=1&abschnitt=klaeren');
    expect(offenePunkteSuche({ abschnitt: 'folgen', hinweis: 4 })).toBe('offen=1&abschnitt=folgen&hinweis=4');
  });

  it('lesen: unbekannter Abschnitt und ungültige Hinweis-Kennung zählen nicht', () => {
    expect(leseAbschnitt(p('abschnitt=folgen'))).toBe('folgen');
    expect(leseAbschnitt(p('abschnitt=x'))).toBeUndefined();
    expect(leseHinweis(p('hinweis=5'))).toBe(5);
    expect(leseHinweis(p('hinweis=0'))).toBeUndefined();
    expect(leseHinweis(p('hinweis=abc'))).toBeUndefined();
  });

  it('öffnen, springen und schließen lassen fremde Parameter (Feld, Filter) stehen', () => {
    expect(mitOffenePunkte(p('f=2&abschnitt=folgen&hinweis=3')).toString()).toBe('f=2&offen=1');
    expect(mitAbschnitt(p('f=2&offen=1&hinweis=3'), 'klaeren').toString()).toBe('f=2&offen=1&abschnitt=klaeren');
    expect(ohneOffenePunkte(p('f=2&offen=1&abschnitt=folgen&hinweis=3')).toString()).toBe('f=2');
  });

  it('alte Adressen: ?klaerung=1 → Abschnitt klaeren, ?folgen=1 → Abschnitt folgen (Hinweis bleibt); sonst nichts', () => {
    expect(migriereAlteParameter(p('klaerung=1'))?.toString()).toBe('offen=1&abschnitt=klaeren');
    expect(migriereAlteParameter(p('folgen=1&hinweis=5&f=2'))?.toString()).toBe('hinweis=5&f=2&offen=1&abschnitt=folgen');
    expect(migriereAlteParameter(p('f=2&offen=1'))).toBeNull();
    expect(migriereAlteParameter(p('folgen=0'))).toBeNull();
  });
});
