/**
 * „Spiel fortsetzen“ nach dem Abpfiff (LT-6, Befund C-FORTSETZEN-NICHT-GEBUNDEN). Rein, ohne React.
 *
 * Angeboten nur, solange der Endstand als Quittung steht (höchstens 30 Sekunden nach dem Abpfiff, nicht nach „Weiter“,
 * @SL-075, @SL-162), solange auf demselben Feld kein später angepfiffenes Spiel steht (Regel D, @SL-075, @SL-263, @AP-015), mit Steuerrecht, und wenn die Engine es zuließe (Ende durch Ablauf, einmal, nicht nach dem
 * Strafstoßschießen – `fortsetzenSperre`, @SL-074, @SL-146, @SL-104); nach einem Abpfiff von Hand genauso wie nach dem Ablauf, mehrfach (@AP-015). Nach dem Ablauf
 * stellt Tom die Restzeit ein (@SL-074: „die Restzeit auf 0:40“); daraus wird der Uhrstand des REOPEN: Grenze des Abschnitts minus Restzeit
 * (`limitClockMs - rest`). Nach einem Abpfiff von Hand gibt es keinen Regler: das Spiel läuft mit der Restzeit von vorher weiter (Uhrstand = Uhr beim Abpfiff).
 * Grenzen der Restzeit wie bei „Uhr korrigieren“ (@SL-012, @SL-077): die Spielzeit liegt vor dem Ende des Abschnitts und nicht
 * vor dem jüngsten Eintrag des Abschnitts.
 */
import type { PhaseView } from '../../../core/match/client/phaseView';

/** Schritt des Reglers in Sekunden (wie „Uhr korrigieren“). */
export const FORTSETZEN_SCHRITT_S = 10;
/** Vorbelegung der Restzeit beim Öffnen: eine Minute (vergessenes Anhalten in der letzten Minute, Zone 1 B1.1). */
export const FORTSETZEN_VORGABE_S = 60;

export type FortsetzenAnsicht = Pick<PhaseView, 'status' | 'quittungRestMs' | 'fortsetzenSperre' | 'sectionLimitMs' | 'fortsetzenFruehestMs' | 'limitClockMs' | 'fortsetzenDurchAblauf' | 'fortsetzenAbpfiffUhrMs' | 'fortsetzenTor'>;

/**
 * Das beendete Spiel des Felds, dessen „Spiel fortsetzen“ noch offen ist (30 Sekunden ab dem Abpfiff, @AP-015) – auch nachdem „Nächstes Spiel“
 * getippt wurde (Entscheidung B, @SL-162, @SL-269). Es endet mit dem Fristende, dem Anpfiff eines später angepfiffenen Spiels desselben Felds,
 * einer Korrektur der Turnierleitung und dem Fortsetzen selbst (@SL-271, @EK-061).
 */
export interface FortsetzbaresSpiel {
  matchId: string;
  /** Spielnummer, wie sie im Spielplan steht („Spiel 11“). */
  spielNummer: number;
  /** Endstand als „2:1“ (Heimteam zuerst). */
  stand: string;
  homeTeamId: string;
  awayTeamId: string;
  /** Namen der Teams (für die zweite Zeile des Dialogs nach einem Golden Goal, @SL-279). */
  homeTeamName: string;
  awayTeamName: string;
  /** Zeitpunkt des Abpfiffs auf der Serverzeit (ms). */
  abpfiffAt: number;
  /** `null`: dieses Gerät darf fortsetzen; `'turnierleitung'`: Helfer ohne Steuerrecht, der Weg geht über die Turnierleitung (@SL-045, @SL-265 Z. 5). */
  weg: 'turnierleitung' | null;
}

export interface FortsetzenLage {
  /** Dieses Gerät steuert das Feld (`kannSteuern`). */
  kannSteuern: boolean;
  /** Der Endstand dieses Spiels steht noch als Quittung (nicht nach „Weiter“). */
  endstandSteht: boolean;
  /**
   * Auf demselben Feld steht ein später angepfiffenes Spiel (`folgespielAmFeld`, Regel D) oder ein K.-o.-Folgespiel dieses Spiels ist auf irgendeinem Feld angepfiffen (@SL-266): „Spiel fortsetzen“ steht dann nicht mehr da (@SL-075 Z. 1,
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
  /** Abpfiff eines beendeten Spiels (ms, Zeit am Gerät) – nur für „hängt“ (@SL-295); Regel D liest ihn nicht. */
  abgepfiffenAm?: number | null;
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
  /** Vorbelegung beim Öffnen; ohne Regler die Restzeit von vorher. */
  start: number;
  /** Nach einem Abpfiff von Hand: der Dialog hat keinen Regler, das Spiel läuft mit der Restzeit von vorher weiter (@AP-015 Z. 1). */
  ohneRegler: boolean;
  /** @SL-279: nach einem Golden Goal das Tor, das mit dem Fortsetzen zurückgenommen wird (Team, Spieluhr in ms); sonst fehlt es. */
  tor?: { teamId: string; atMs: number };
}

/** @SL-279: das Tor eines Golden Goals nur dann in die Grenzen aufnehmen, wenn es eins gibt. */
function torVon(view: Partial<Pick<FortsetzenAnsicht, 'fortsetzenTor'>>): Pick<RestGrenzen, 'tor'> {
  return view.fortsetzenTor ? { tor: view.fortsetzenTor } : {};
}

export function restGrenzenOf(view: Pick<FortsetzenAnsicht, 'sectionLimitMs' | 'fortsetzenFruehestMs'> & Partial<Pick<FortsetzenAnsicht, 'limitClockMs' | 'fortsetzenDurchAblauf' | 'fortsetzenAbpfiffUhrMs' | 'fortsetzenTor'>>): RestGrenzen {
  if (view.fortsetzenDurchAblauf === false && view.fortsetzenAbpfiffUhrMs !== undefined && view.limitClockMs !== undefined) {
    // Aufgerundet wie die Restzeit der Tafel (`restzeitText`): Dialog und Uhr zeigen denselben Wert; jede Restzeit über 0 ms ist „möglich“.
    const vorher = Math.max(0, Math.ceil((view.limitClockMs - view.fortsetzenAbpfiffUhrMs) / 1000));
    return { min: vorher, max: vorher, start: vorher, ohneRegler: true, ...torVon(view) };
  }
  const max = Math.max(0, Math.floor((view.sectionLimitMs - (view.fortsetzenFruehestMs ?? view.sectionLimitMs)) / 1000));
  return { min: Math.min(FORTSETZEN_SCHRITT_S, max), max, start: Math.min(FORTSETZEN_VORGABE_S, max), ohneRegler: false, ...torVon(view) };
}

/** Bietet das Cockpit „Spiel fortsetzen“ jetzt an? */
export function fortsetzenMoeglich(view: FortsetzenAnsicht | null, lage: FortsetzenLage): boolean {
  if (view === null || !lage.kannSteuern || !lage.endstandSteht || lage.folgespielAmFeld === true || view.status !== 'finished') {
    return false;
  }
  return (view.quittungRestMs ?? 0) > 0 && view.fortsetzenSperre === null && restGrenzenOf(view).max > 0;
}

/** Uhrstand (absolute Spieluhr, ms) für das REOPEN: aus der eingestellten Restzeit; nach einem Abpfiff von Hand die Uhr beim Abpfiff (Restzeit von vorher, ohne Rundung). */
export function fortsetzenUhrMs(view: Pick<FortsetzenAnsicht, 'limitClockMs' | 'fortsetzenDurchAblauf' | 'fortsetzenAbpfiffUhrMs'>, restSekunden: number): number {
  if (view.fortsetzenDurchAblauf === false && view.fortsetzenAbpfiffUhrMs !== undefined) {
    return view.fortsetzenAbpfiffUhrMs;
  }
  return view.limitClockMs - restSekunden * 1000;
}
