/**
 * „Spiel fortsetzen“ nach dem Abpfiff (LT-6, Befund C-FORTSETZEN-NICHT-GEBUNDEN). Rein, ohne React.
 *
 * Angeboten nur, solange der Endstand als Quittung steht (höchstens 30 Sekunden nach dem Abpfiff, nicht nach „Weiter“,
 * @SL-075, @SL-162), solange auf demselben Feld kein später angepfiffenes Spiel steht (Regel D, @SL-075, @SL-263, @AP-015), mit Steuerrecht, und wenn die Engine es zuließe (Ende durch Ablauf, einmal, nicht nach dem
 * Strafstoßschießen – `fortsetzenSperre`, @SL-074, @SL-146, @SL-104). Tom stellt die Restzeit ein (@SL-074: „die Restzeit auf
 * 0:40“); daraus wird der Uhrstand des REOPEN: Grenze des Abschnitts minus Restzeit (`limitClockMs - rest`).
 * Grenzen der Restzeit wie bei „Uhr korrigieren“ (@SL-012, @SL-077): die Spielzeit liegt vor dem Ende des Abschnitts und nicht
 * vor dem jüngsten Eintrag des Abschnitts.
 */
import type { PhaseView } from '../../../core/match/client/phaseView';

/** Schritt des Reglers in Sekunden (wie „Uhr korrigieren“). */
export const FORTSETZEN_SCHRITT_S = 10;
/** Vorbelegung der Restzeit beim Öffnen: eine Minute (vergessenes Anhalten in der letzten Minute, Zone 1 B1.1). */
export const FORTSETZEN_VORGABE_S = 60;

export type FortsetzenAnsicht = Pick<PhaseView, 'status' | 'quittungRestMs' | 'fortsetzenSperre' | 'sectionLimitMs' | 'fortsetzenFruehestMs' | 'limitClockMs'>;

export interface FortsetzenLage {
  /** Dieses Gerät steuert das Feld (`kannSteuern`). */
  kannSteuern: boolean;
  /** Der Endstand dieses Spiels steht noch als Quittung (nicht nach „Weiter“). */
  endstandSteht: boolean;
  /**
   * Auf demselben Feld steht ein später angepfiffenes Spiel (`folgespielAmFeld`, Regel D): „Spiel fortsetzen“ steht dann nicht mehr da (@SL-075 Z. 1,
   * @AP-015). Ohne Angabe gilt: kein Folgespiel bekannt; kommt die Meldung dennoch spät an, parkt der Server sie (@SL-146, @ZM-180).
   */
  folgespielAmFeld?: boolean;
}

/**
 * Ein Spiel des Felds, wie dieses Gerät es kennt: läuft oder pausiert es, und wann wurde es angepfiffen. Zwei Quellen für den Anpfiff,
 * nie gegeneinander verglichen (N5): `actualStart` = Anpfiff laut Server (`matches.actual_start`, ms), `angepfiffenAm` = Zeit des
 * angenommenen `MATCH_START` in der Engine (Serverzeit in ms). `null`: unbekannt (nie angepfiffen, auch nicht nach Wertung oder
 * Direkteintrag, oder dem Gerät nicht bekannt). `ausgefallen`: das Spiel ist ausgefallen (übersprungen).
 */
export interface FeldSpiel {
  id: string;
  laeuft: boolean;
  angepfiffenAm: number | null;
  actualStart?: number | null;
  ausgefallen?: boolean;
}

/**
 * Wurde `andere` NACH `dieses` angepfiffen? `true`/`false` nur aus gleichartigen Zeiten: beide Server-Anpfiffe, sonst beide
 * Engine-Anpfiffe. Passt keine gleiche Quelle (ein Anpfiff unbekannt oder Mischfall), `null` = nicht zu entscheiden (Rückfall).
 */
export function spaeterAngepfiffen(dieses: FeldSpiel, andere: FeldSpiel): boolean | null {
  if (typeof dieses.actualStart === 'number' && typeof andere.actualStart === 'number') { return andere.actualStart > dieses.actualStart; }
  if (dieses.angepfiffenAm !== null && andere.angepfiffenAm !== null) { return andere.angepfiffenAm > dieses.angepfiffenAm; }
  return null;
}

/**
 * Regel D (@SL-263, @SL-258, @SL-075, @AP-015; gleiche Regel wie die Datenbank in `append_match_events`, Migration 20261204_001):
 * Steht auf dem Feld ein anderes, nicht ausgefallenes Spiel im Weg? Ja, wenn es SPÄTER angepfiffen wurde als dieses (läuft, ruht oder
 * ist beendet). Ein früher angepfiffenes Spiel sperrt nie, auch wenn es noch läuft („hängend“). Rückfall, wenn sich die Anpfiffe nicht
 * gleichartig vergleichen lassen (einer unbekannt oder Mischfall): es sperrt, wenn das andere Spiel läuft oder pausiert (sicher: der Server
 * parkt ein falsches Fortsetzen in der Klärungsliste, @SL-146, @ZM-180).
 * Mischfall ausdrücklich so gewollt (Plan N5): X nur mit Engine-Zeit, Y nur mit Server-Zeit, Y beendet → keine gleichartigen Zeiten, Y läuft nicht → die Taste
 * bleibt; kennt der Server beide Zeiten, parkt er das Fortsetzen mit `FOLLOW_MATCH_STARTED` in der Klärungsliste. Das ist kein Fehler. Kein Folgespiel: ein noch nicht angepfiffenes, ein gewertetes
 * oder direkt eingetragenes Spiel (kein Anpfiff), ein ausgefallenes, ein anderes Feld.
 */
export function folgespielAmFeld(dieses: FeldSpiel, andere: readonly FeldSpiel[]): boolean {
  return andere.some((a) => a.id !== dieses.id && a.ausgefallen !== true && (spaeterAngepfiffen(dieses, a) ?? a.laeuft));
}

export interface RestGrenzen {
  /** Kleinste Restzeit in Sekunden (ein Schritt, sonst die größte). */
  min: number;
  /** Größte Restzeit: bis zum jüngsten Eintrag des Abschnitts. */
  max: number;
  /** Vorbelegung beim Öffnen. */
  start: number;
}

export function restGrenzenOf(view: Pick<FortsetzenAnsicht, 'sectionLimitMs' | 'fortsetzenFruehestMs'>): RestGrenzen {
  const max = Math.max(0, Math.floor((view.sectionLimitMs - (view.fortsetzenFruehestMs ?? view.sectionLimitMs)) / 1000));
  return { min: Math.min(FORTSETZEN_SCHRITT_S, max), max, start: Math.min(FORTSETZEN_VORGABE_S, max) };
}

/** Bietet das Cockpit „Spiel fortsetzen“ jetzt an? */
export function fortsetzenMoeglich(view: FortsetzenAnsicht | null, lage: FortsetzenLage): boolean {
  if (view === null || !lage.kannSteuern || !lage.endstandSteht || lage.folgespielAmFeld === true || view.status !== 'finished') {
    return false;
  }
  return (view.quittungRestMs ?? 0) > 0 && view.fortsetzenSperre === null && restGrenzenOf(view).max > 0;
}

/** Uhrstand (absolute Spieluhr, ms) für das REOPEN aus der eingestellten Restzeit. */
export function fortsetzenUhrMs(view: Pick<FortsetzenAnsicht, 'limitClockMs'>, restSekunden: number): number {
  return view.limitClockMs - restSekunden * 1000;
}
