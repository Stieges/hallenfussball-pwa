/**
 * Aktuelles Spiel je Feld für den Hallen-Lautsprecher (H3b-1, Grundlage für @HT-005/@HT-006/@HT-016).
 * Reihenfolge wie das Cockpit (`useFieldMatchSelection`), aber ohne Router, ohne Auswahl und ohne „geladen“:
 * 0. hängt ein Spiel (ein anderes wurde später angepfiffen; Regel des Cockpits, `haengend.ts`, @HT-061, @HT-062), gilt das
 *    später angepfiffene, solange es läuft; danach ein laufendes nicht hängendes, der gehaltene Endstand, das nächste nicht
 *    angepfiffene ohne Ergebnis, sonst das später angepfiffene selbst – nie das hängende
 * 1. angepfiffen (laufend oder angehalten), das erste in der Spielfolge
 * 2. gehaltener Endstand, falls die Quelle ihn kennt (`gehaltenJeFeld`)
 * 3. erstes Spiel ohne Ergebnis (ein Torwert fehlt, und es ist nicht beendet)
 * Spielfolge wie `matchesOfFieldInPlayOrder` (Anstoßzeit, Slot, Spielnummer). Ohne Spiel `null`.
 */
import { anzeigeSpielBeiHaengend, haengendeSpiele } from '../../../components/live-cockpit/model/haengend';
import type { FeldSpiel as CockpitSpiel } from '../../../components/live-cockpit/model/fortsetzen';
import { matchesOfFieldInPlayOrder } from '../../tournament-management/utils/fieldMatchOrder';

export type FeldSpielStatus = 'NOT_STARTED' | 'RUNNING' | 'PAUSED' | 'FINISHED';

export interface FeldSpiel {
  id: string;
  field: number;
  slot?: number;
  matchNumber: number;
  startTime?: Date;
  scoreA?: number;
  scoreB?: number;
  /** Status des Spiels laut Spielplan; fehlt = noch nicht angepfiffen. */
  status?: FeldSpielStatus;
  /** Anpfiff laut Server (`matches.actual_start`, ms); fehlt oder `null` = unbekannt, dann entscheidet die Spielfolge. */
  actualStart?: number | null;
  /** Ausgefallenes Spiel (`skipped`): zählt wie beendet, in der Regel „hängt“ aber gar nicht. */
  ausgefallen?: boolean;
}

/** Kennung eines Felds wie `LiveMatchMeta.fieldId`. */
export type FeldKennung = `field-${number}`;

export function feldKennung(feld: number): FeldKennung {
  return `field-${feld}`;
}

export interface AktuellesSpielOptionen {
  anzahlFelder: number;
  /** Feld → Spiel, dessen Endstand die Quelle gerade hält (Cockpit nach dem Abpfiff). */
  gehaltenJeFeld?: ReadonlyMap<string, string>;
}

const angepfiffen = (spiel: FeldSpiel): boolean => spiel.status === 'RUNNING' || spiel.status === 'PAUSED';
const ohneErgebnis = (spiel: FeldSpiel): boolean =>
  spiel.status !== 'FINISHED' && (spiel.scoreA === undefined || spiel.scoreB === undefined);

const fuerCockpitRegel = (spiel: FeldSpiel): CockpitSpiel =>
  ({ id: spiel.id, laeuft: angepfiffen(spiel), angepfiffenAm: null, actualStart: spiel.actualStart, ausgefallen: spiel.ausgefallen });

/** Regel 0: das Spiel bei hängenden Spielen auf dem Feld; `undefined`, wenn nichts hängt (dann die übliche Reihenfolge). */
function beiHaengendem<T extends FeldSpiel>(imFeld: readonly T[], gehaltenId: string | undefined): T | undefined {
  const sicht = imFeld.map(fuerCockpitRegel);
  const spaeteresId = anzeigeSpielBeiHaengend(sicht)?.id;
  const spaeteres = imFeld.find((s) => s.id === spaeteresId);
  if (spaeteres === undefined || angepfiffen(spaeteres)) {
    return spaeteres;
  }
  const haengend = new Set(haengendeSpiele(sicht).map((s) => s.id));
  return imFeld.find((s) => angepfiffen(s) && !haengend.has(s.id))
    ?? imFeld.find((s) => s.id === gehaltenId && !haengend.has(s.id))
    ?? imFeld.find((s) => !angepfiffen(s) && ohneErgebnis(s))
    ?? spaeteres;
}

/** Je Feld 1 … `anzahlFelder` das aktuelle Spiel; Felder ohne passendes Spiel ergeben `null`. */
export function aktuellesSpielJeFeld<T extends FeldSpiel>(spiele: readonly T[], optionen: AktuellesSpielOptionen): Map<FeldKennung, T | null> {
  const ergebnis = new Map<FeldKennung, T | null>();
  for (let feld = 1; feld <= optionen.anzahlFelder; feld += 1) {
    const kennung = feldKennung(feld);
    const imFeld = matchesOfFieldInPlayOrder(spiele, feld);
    const gehaltenId = optionen.gehaltenJeFeld?.get(kennung);
    const aktuell = beiHaengendem(imFeld, gehaltenId)
      ?? imFeld.find(angepfiffen)
      ?? (gehaltenId !== undefined ? imFeld.find((s) => s.id === gehaltenId) : undefined)
      ?? imFeld.find(ohneErgebnis);
    ergebnis.set(kennung, aktuell ?? null);
  }
  return ergebnis;
}
