/**
 * Aufbau nach Fenster (rein, ohne React): @AB-002 (Breite und Drehung), @AB-013 (Start der Seitenleisten).
 *
 * Scheibe 1 kennt nur den Laptop-Aufbau (Laptop, Tablet quer, Handy quer ab 768 Breite). Alles andere (Handy hoch, Tablet hoch,
 * sehr schmale Querfenster) liefert `'hinweis'`; der Hinweis ersetzt den Handy-Aufbau (Scheibe 3) und gilt NICHT als dessen
 * Erfüllung. Die Schranke "Laptop-Aufbau nur ab Breite 1024" (PR-A) steht bewusst nicht hier, sondern in der Ansicht.
 */
import type { SeitenleistenZustand } from './seitenleisten';

export interface FensterMasse {
  breite: number;
  hoehe: number;
  /** Querformat (Breite größer als Höhe). */
  quer: boolean;
}

export interface AufbauErgebnis {
  aufbau: 'laptop' | 'hinweis';
  /** Start der Seitenleisten, wenn das Gerät noch nichts gemerkt hat. */
  start: SeitenleistenZustand;
}

/** Unter dieser Breite gilt der Handy-Aufbau (Mockup 3f: "unter 768 Breite Handy"). */
const MIN_BREITE_LAPTOP = 768;
/** Ab dieser Breite und Höhe ist Platz für beide Seitenleisten (@AB-013: 1024 × 768 offen, 768 × 540 zu). */
const MIN_BREITE_BEIDE_OFFEN = 1024;
const MIN_HOEHE_BEIDE_OFFEN = 600;

export function aufbauFuer({ breite, hoehe, quer }: FensterMasse): AufbauErgebnis {
  const aufbau = quer && breite >= MIN_BREITE_LAPTOP ? 'laptop' : 'hinweis';
  const platz = breite >= MIN_BREITE_BEIDE_OFFEN && hoehe >= MIN_HOEHE_BEIDE_OFFEN;
  return { aufbau, start: { links: platz, rechts: platz } };
}
