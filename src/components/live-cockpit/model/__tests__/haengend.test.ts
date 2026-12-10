/**
 * Hängendes Spiel, rein (@SL-264, @SL-276): je Beispielzeile der Anforderung ein Test, Ebene `[Rein]` im Titel.
 * Spiel 9 um 14:40, Spiel 11 um 15:05 angepfiffen (Engine-Zeiten in ms, gleichartig verglichen).
 */
import { describe, it, expect } from 'vitest';
import type { FeldSpiel } from '../fortsetzen';
import { anzeigeSpielBeiHaengend, haengendeSpiele } from '../haengend';

const T = (hm: string): number => Date.UTC(2026, 11, 9, ...(hm.split(':').map(Number) as [number, number]));
const angepfiffen = (id: string, hm: string, laeuft: boolean): FeldSpiel => ({ id, laeuft, angepfiffenAm: T(hm), actualStart: null });
const beendet = (id: string, hm: string): FeldSpiel => angepfiffen(id, hm, false);
const nochNicht = (id: string): FeldSpiel => ({ id, laeuft: false, angepfiffenAm: null, actualStart: null });
const ids = (l: readonly FeldSpiel[]): string[] => l.map((s) => s.id);

describe('@SL-264 haengendeSpiele [Rein]', () => {
  it('[Rein] @SL-264 Zeile 1: Spiel 9 angepfiffen 14:40, Uhr angehalten (pausiert), nie beendet; Spiel 11 angepfiffen 15:05 und läuft → Spiel 9 hängt', () => {
    expect(ids(haengendeSpiele([angepfiffen('m09', '14:40', true), angepfiffen('m11', '15:05', true)]))).toEqual(['m09']);
  });
  it('[Rein] @SL-264 Zeile 2: Spiel 9 läuft noch (Abpfiff vergessen); Spiel 11 ist beendet → Spiel 9 hängt', () => {
    expect(ids(haengendeSpiele([angepfiffen('m09', '14:40', true), beendet('m11', '15:05')]))).toEqual(['m09']);
  });
  it('[Rein] @SL-264 Zeile 3: Spiel 9 ist beendet, Spiel 11 läuft → nichts hängt', () => {
    expect(haengendeSpiele([beendet('m09', '14:40'), angepfiffen('m11', '15:05', true)])).toEqual([]);
  });
  it('[Rein] @SL-264 Zeile 4: nach dem Neuladen derselbe Stand (nur aus den Daten, nichts aus der Zeit seit dem Laden) → Spiel 9 hängt weiterhin', () => {
    const feld = [angepfiffen('m09', '14:40', true), angepfiffen('m11', '15:05', true)];
    expect(ids(haengendeSpiele(feld))).toEqual(['m09']);
    expect(ids(haengendeSpiele([...feld]))).toEqual(['m09']);
  });
  it('[Rein] @SL-264 Zeile 5: Spiel 9 wurde beendet → nichts hängt mehr', () => {
    expect(haengendeSpiele([beendet('m09', '14:40'), angepfiffen('m11', '15:05', true)])).toEqual([]);
  });
  it('[Rein] @SL-264 Zeile 6: Spiel 9 wegen Verletzung pausiert, Spiel 11 noch nicht angepfiffen → nichts hängt', () => {
    expect(haengendeSpiele([angepfiffen('m09', '14:40', true), nochNicht('m11')])).toEqual([]);
  });
  it('[Rein] @SL-264 Gegenprobe: ein ausgefallenes Spiel macht kein anderes zum hängenden; unvergleichbare Anpfiffe (Mischfall) zeigen keine Zeile', () => {
    expect(haengendeSpiele([angepfiffen('m09', '14:40', true), { ...angepfiffen('m11', '15:05', true), ausgefallen: true }])).toEqual([]);
    expect(haengendeSpiele([angepfiffen('m09', '14:40', true), { id: 'm11', laeuft: true, angepfiffenAm: null, actualStart: T('15:05') }])).toEqual([]);
  });
});

describe('@SL-276 anzeigeSpielBeiHaengend [Rein]', () => {
  it('[Rein] @SL-276 Zeile 1: Spiel 9 angehalten, nie beendet; Spiel 11 läuft → das Cockpit zeigt Spiel 11, nicht Spiel 9', () => {
    expect(anzeigeSpielBeiHaengend([angepfiffen('m09', '14:40', true), angepfiffen('m11', '15:05', true)])?.id).toBe('m11');
  });
  it('[Rein] @SL-276 Zeile 2: Spiel 9 läuft vergessen noch; Spiel 11 läuft → Spiel 11 (nicht Spiel 9)', () => {
    expect(anzeigeSpielBeiHaengend([angepfiffen('m09', '14:40', true), angepfiffen('m11', '15:05', true), nochNicht('m12')])?.id).toBe('m11');
  });
  it('[Rein] @SL-276 Zeile 3: Spiel 9 läuft vergessen noch; Spiel 11 ist beendet → Spiel 11 mit dem Endstand', () => {
    expect(anzeigeSpielBeiHaengend([angepfiffen('m09', '14:40', true), beendet('m11', '15:05')])?.id).toBe('m11');
  });
  it('[Rein] @SL-276 Zeile 4 (Gegenfall): Spiel 9 pausiert (Verletzung), Spiel 11 noch nicht angepfiffen → keine Ersatzanzeige, Spiel 9 bleibt das geleitete', () => {
    expect(anzeigeSpielBeiHaengend([angepfiffen('m09', '14:40', true), nochNicht('m11')])).toBeNull();
  });
  it('[Rein] @SL-276 mehrere später angepfiffene Spiele: das jüngste wird gezeigt', () => {
    expect(anzeigeSpielBeiHaengend([angepfiffen('m09', '14:40', true), beendet('m11', '15:05'), angepfiffen('m12', '15:30', true)])?.id).toBe('m12');
  });
});
