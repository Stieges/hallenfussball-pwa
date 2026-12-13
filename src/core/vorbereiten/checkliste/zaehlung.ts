/**
 * Zählregel und Stand der Punkte (Kopf der Funktionalität „Übersicht“, @VS-011, @VS-029, @VS-036).
 * Zeilen, Zahl und Punktstand gehören zusammen: eine Zeile zählt, wenn sie offen, Warnung oder nicht prüfbar ist
 * und für alle gilt.
 */
import type { ChecklistenZeile, PunktStand, ZielPunkt } from './zeile';

/** Punkte mit Pflichtangaben: Stehen sie, steht der Punkt „erledigt“; alle anderen „nichts zu tun“. */
const PUNKTE_MIT_PFLICHTANGABEN: ReadonlySet<ZielPunkt> = new Set(['grunddaten', 'teams', 'spielplan']);

/**
 * Zählt die Zeile in der Zahl für alle? „Nicht prüfbar“ zählt als offen, damit die Zahl ohne Netz nicht sinkt.
 * Hinweis, erledigt und „nur dieses Gerät“ zählen nie.
 */
export function zaehltMit(zeile: ChecklistenZeile): boolean {
  return zeile.sichtbarFuer === 'berechtigte' && ['offen', 'warnung', 'nichtPruefbar'].includes(zeile.stand);
}

export function zaehleOffene(zeilen: readonly ChecklistenZeile[]): { offen: number; davonWarnung: number } {
  const zaehlende = zeilen.filter(zaehltMit);
  return { offen: zaehlende.length, davonWarnung: zaehlende.filter((z) => z.stand === 'warnung').length };
}

/**
 * Stand eines Punktes oder eines Bereichs unter „Turniertag“. Offene oder nicht prüfbare Zeile → „offen“;
 * nur Warnung → „Warnung“ (zählt offen). Ohne zählende Zeile: Pflichtangaben stehen → „erledigt“, sonst „nichts zu tun“
 * (Regel „Stand ohne Zeile“). Fehlt eine Pflichtangabe, gibt es dafür die Zeile „Pflichtangabe fehlt“, der Punkt ist dann offen.
 */
export function punktStand(punkt: Exclude<ZielPunkt, 'geraet'>, zeilen: readonly ChecklistenZeile[]): PunktStand {
  const zaehlende = zeilen.filter((z) => z.ziel.punkt === punkt && zaehltMit(z));
  if (zaehlende.some((z) => z.stand !== 'warnung')) {
    return 'offen';
  }
  if (zaehlende.length > 0) {
    return 'warnung';
  }
  return PUNKTE_MIT_PFLICHTANGABEN.has(punkt) ? 'erledigt' : 'nichtsZuTun';
}
