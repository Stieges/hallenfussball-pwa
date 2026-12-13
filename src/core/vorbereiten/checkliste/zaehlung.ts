/**
 * Zählregel und Stand der Punkte (Kopf der Funktionalität „Übersicht“, @VS-011, @VS-029, @VS-036).
 * Zeilen, Zahl und Punktstand gehören zusammen: eine Zeile zählt, wenn sie offen oder Warnung ist und für alle gilt.
 */
import type { ChecklistenZeile, PunktId, PunktStand } from './zeile';

/** Punkte mit Pflichtangaben: Stehen sie, steht der Punkt „erledigt“; alle anderen „nichts zu tun“. */
const PUNKTE_MIT_PFLICHTANGABEN: ReadonlySet<PunktId> = new Set(['grunddaten', 'teams', 'spielplan']);

/** Zählt die Zeile in der Zahl für alle? Hinweis, Empfehlung, erledigt, nicht prüfbar und „nur dieses Gerät“ zählen nie. */
export function zaehltMit(zeile: ChecklistenZeile): boolean {
  return zeile.sichtbarFuer === 'berechtigte' && (zeile.stand === 'offen' || zeile.stand === 'warnung');
}

export function zaehleOffene(zeilen: readonly ChecklistenZeile[]): { offen: number; davonWarnung: number } {
  const zaehlende = zeilen.filter(zaehltMit);
  return { offen: zaehlende.length, davonWarnung: zaehlende.filter((z) => z.stand === 'warnung').length };
}

/**
 * Stand eines Punktes. Offene Zeile → „offen“; nur Warnung → „Warnung“ (zählt offen).
 * Ohne zählende Zeile: Pflichtangaben stehen → „erledigt“, sonst „nichts zu tun“ (Regel „Stand ohne Zeile“).
 * Fehlt eine Pflichtangabe, gibt es dafür die Zeile „Pflichtangabe fehlt“, der Punkt ist dann offen.
 */
export function punktStand(punkt: PunktId, zeilen: readonly ChecklistenZeile[]): PunktStand {
  const zaehlende = zeilen.filter((z) => z.ziel.punkt === punkt && zaehltMit(z));
  if (zaehlende.some((z) => z.stand === 'offen')) {return 'offen';}
  if (zaehlende.length > 0) {return 'warnung';}
  return PUNKTE_MIT_PFLICHTANGABEN.has(punkt) ? 'erledigt' : 'nichtsZuTun';
}
