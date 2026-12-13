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
import { zaehleOffene } from './zaehlung';
import type { ChecklistenEingabe, ChecklistenZeile, Lage } from './zeile';

const QUELLEN: readonly ZeilenQuelle[] = [pflichtangaben, teamnamen, trikotfarben, onlineGeteilt, helfer, unversendet];

export interface Checkliste {
  lage: Lage;
  zeilen: ChecklistenZeile[];
  zahl: { offen: number; davonWarnung: number };
}

/** Lage, Zeilen und Zahl aus einer Rechnung, damit die Lage nicht doppelt bestimmt wird. */
export function berechneCheckliste(eingabe: ChecklistenEingabe): Checkliste {
  const lage = bestimmeLage(eingabe.turnier, eingabe.jetzt, eingabe.zeitzone);
  // Nur Turnierleitung und Co-Admin sehen die Liste (@VS-031); alle anderen bekommen keine Zeile.
  const berechtigt = eingabe.rolle === 'turnierleitung' || eingabe.rolle === 'coAdmin';
  const zeilen = berechtigt ? QUELLEN.flatMap((quelle) => quelle({ eingabe, lage })) : [];
  return { lage, zeilen, zahl: zaehleOffene(zeilen) };
}

export function berechneZeilen(eingabe: ChecklistenEingabe): ChecklistenZeile[] {
  return berechneCheckliste(eingabe).zeilen;
}
