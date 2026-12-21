/**
 * „Wieder öffnen“ der Turnierleitung nach dem Abpfiff, rein, ohne React (@SL-075 Schlusssatz, @FU-133, @AP-015; Abgrenzung @EK-061, @EK-066).
 *
 * Ohne Frist, solange auf demselben Feld kein NACH dem Spiel angepfiffenes Spiel steht (Regel D, `folgespielAmFeld`; dort steckt auch die Sperre durch ein
 * angepfiffenes K.-o.-Folgespiel, @SL-266, wie am Server); ein hängendes älteres Spiel sperrt nicht (@SL-263). Danach bleibt der Leitung „Korrigieren“.
 * Nur die Turnierleitung (`istLeitung`) mit Steuerrecht dieses Geräts (sonst „Übernehmen“, @FU-070); nie nach gültigem Strafstoßschießen (B-U11, Engine
 * `SHOOTOUT_FINISHED`). Innerhalb der 30 Sekunden Endstand steht an demselben Platz „Spiel fortsetzen“ (`fortsetzenMoeglich`): dann wird nicht doppelt angeboten.
 * Die Rechte und die Regel D prüft zusätzlich der Server (`append_match_events`, Migration 20261204_001 und 20261213_001, auch für die Turnierleitung).
 */
import { fortsetzenMoeglich, restGrenzenOf, type FortsetzenAnsicht, type FortsetzenLage } from './fortsetzen';

export interface WiederOeffnenLage extends FortsetzenLage {
  /** Turnierleitung (`leadMatches`); nur sie öffnet ein beendetes Spiel ohne Frist wieder. */
  istLeitung: boolean;
}

/** Bietet das Cockpit „Wieder öffnen“ jetzt an? */
export function wiederOeffnenMoeglich(view: FortsetzenAnsicht | null, lage: WiederOeffnenLage): boolean {
  if (view === null || !lage.istLeitung || !lage.kannSteuern || lage.folgespielAmFeld === true || view.status !== 'finished') {
    return false;
  }
  if (view.fortsetzenSperre === 'SHOOTOUT_FINISHED' || fortsetzenMoeglich(view, lage)) {
    return false;
  }
  // wie bei „Spiel fortsetzen“: eine Restzeit, mit der das Spiel nicht sofort wieder endet, muss einstellbar sein
  return restGrenzenOf(view).max > 0;
}
