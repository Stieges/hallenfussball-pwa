/**
 * Berechnet die Zeilen von „Was fehlt noch“ aus Turnierdaten, Messwerten, Zeit und Netz (@VS-022).
 * Keine Register: die Liste der Quellen ist einfach (N5); V2 bis V7 hängen ihre Funktionen später ein.
 */
import { bestimmeLage } from './lage';
import { helfer } from './quellen/helfer';
import type { ZeilenQuelle } from './quellen/kontext';
import { onlineGeteilt } from './quellen/onlineGeteilt';
import { pflichtangaben } from './quellen/pflichtangaben';
import { teamnamen } from './quellen/teamnamen';
import { trikotfarben } from './quellen/trikotfarben';
import { unversendet } from './quellen/unversendet';
import type { ChecklistenEingabe, ChecklistenZeile } from './zeile';

const QUELLEN: readonly ZeilenQuelle[] = [pflichtangaben, teamnamen, trikotfarben, onlineGeteilt, helfer, unversendet];

/** Nur Turnierleitung und Co-Admin sehen die Liste (@VS-031); alle anderen bekommen keine Zeile. */
export function berechneZeilen(eingabe: ChecklistenEingabe): ChecklistenZeile[] {
  if (eingabe.rolle !== 'turnierleitung' && eingabe.rolle !== 'coAdmin') {return [];}
  const lage = bestimmeLage(eingabe.turnier, eingabe.jetzt, eingabe.zeitzone);
  return QUELLEN.flatMap((quelle) => quelle({ eingabe, lage }));
}
