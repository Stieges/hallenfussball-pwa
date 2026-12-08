/**
 * Aufbau nach Fenster (rein, ohne React): @AB-002 (Breite und Drehung), @AB-013 (Start der Seitenleisten).
 *
 * Scheibe 1 kennt nur den Laptop-Aufbau. Umbruchpunkte laut Record (Kommentar zu @AB-002) und Mockup 3f: Laptop-Aufbau "ab 1024
 * oder ab 768 quer". Alles andere (Handy hoch, Tablet hoch, schmale Querfenster) liefert `'hinweis'`; der Hinweis ersetzt den Handy-Aufbau (Scheibe 3) und gilt NICHT als dessen
 * Erfüllung. Die Schranke "Laptop-Aufbau nur ab Breite 1024" (PR-A) steht bewusst nicht hier, sondern in der Ansicht.
 */
import { breakpointValues, heightBreakpointValues } from '../../../design-tokens';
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

/** Laptop-Aufbau ab dieser Breite in jeder Drehung (Mockup 3f: `min-width:1024px`). */
const MIN_BREITE_LAPTOP = breakpointValues.desktop;
/** Laptop-Aufbau im Querformat schon ab dieser Breite (Mockup 3f: `min-width:768px and orientation:landscape`). */
const MIN_BREITE_LAPTOP_QUER = breakpointValues.tablet;
/**
 * Beide Seitenleisten starten offen ab Breite 1024 und Höhe 600 (@AB-013 Zeilen 1 bis 4). Die 1024 sind eine bewusste Festlegung
 * (das Mockup klappt erst unter rund 1000 zu, Review K-1); die Höhe ist das Token `heightBreakpointValues.sidebarsOpen`.
 */
const MIN_BREITE_BEIDE_OFFEN = breakpointValues.desktop;
const MIN_HOEHE_BEIDE_OFFEN = heightBreakpointValues.sidebarsOpen;

export function aufbauFuer({ breite, hoehe, quer }: FensterMasse): AufbauErgebnis {
  const laptop = breite >= MIN_BREITE_LAPTOP || (quer && breite >= MIN_BREITE_LAPTOP_QUER);
  const aufbau = laptop ? 'laptop' : 'hinweis';
  const platz = breite >= MIN_BREITE_BEIDE_OFFEN && hoehe >= MIN_HOEHE_BEIDE_OFFEN;
  return { aufbau, start: { links: platz, rechts: platz } };
}
