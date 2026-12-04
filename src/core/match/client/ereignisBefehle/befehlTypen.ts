/**
 * Gemeinsame Typen der Ereignis-Befehle (Plan PR-11a, Abschnitt 4d): Ergebnis und Sperrgründe.
 *
 * Ein Befehl baut das Engine-Ereignis, probiert es mit `applyEvent` aus und gibt es nur zurück, wenn die
 * Engine es annimmt; sonst steht ein Sperrgrund da. Die Befehle entscheiden nichts: offene Fragen
 * (F-17, F-18) erscheinen als Sperrgrund, nie als eigene Regel. Kein Aufrufer in der Oberfläche.
 */
import type { EngineEvent } from '../../types';
import type { AnbietenGrund } from '../anbieten';

export type BefehlGrund =
  | AnbietenGrund
  /** Rückennummer außerhalb von 1 bis 99 oder keine ganze Zahl (@SL-172). */
  | 'ungueltigeNummer'
  /** Minute keine ganze Zahl ab 1. */
  | 'ungueltigeMinute'
  /** Minute liegt hinter dem Spielende (z. B. 21 bei 2 mal 10 Minuten, @AE-050). */
  | 'minuteNachSpielende'
  /** Minute liegt in der Zukunft (@AE-073). */
  | 'liegtInDerZukunft'
  /** Verlängerung, Pause davor, Strafstoßschießen: Frage F-17 offen, keine eigene Regel. */
  | 'f17Offen';

export type BefehlErgebnis = { ok: true; ereignis: EngineEvent } | { ok: false; grund: BefehlGrund };

/** Rückennummer: ganze Zahl von 1 bis 99 (@SL-172). */
export const NUMMER_MIN = 1;
export const NUMMER_MAX = 99;

export function nummerGueltig(nummer: number): boolean {
  return Number.isInteger(nummer) && nummer >= NUMMER_MIN && nummer <= NUMMER_MAX;
}

export function gesperrt(grund: BefehlGrund): BefehlErgebnis {
  return { ok: false, grund };
}
