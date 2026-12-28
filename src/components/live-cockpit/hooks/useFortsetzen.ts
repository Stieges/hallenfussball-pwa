/**
 * useFortsetzen (LT-6): „Spiel fortsetzen“ nach dem Abpfiff – ob die Taste steht, das Blatt mit der Restzeit und das Senden.
 *
 * Die Taste steht nur, solange `fortsetzenMoeglich` gilt (30 Sekunden Endstand, nicht nach „Weiter“, Steuerrecht, Engine lässt es
 * zu, kein anderes Spiel des Felds angepfiffen; @SL-074, @SL-075, @SL-162). Endet das während das Blatt offen ist (30 Sekunden um, „Weiter“, Steuer verloren, Anpfiff des Folgespiels), schließt es
 * ohne Befehl – ein Fortsetzen nach der Frist schickt das Gerät nie. Gesendet wird ein REOPEN mit dem Uhrstand aus der
 * Restzeit (nach einem Abpfiff von Hand ohne Regler: Uhr beim Abpfiff); kommt es erst spät am Server an, legt der Server es zur Klärung (@SL-147, Migration 20261118_009).
 * Nach einem angenommenen Fortsetzen merkt `merkeWiederOffen` den Hinweis „Halle informieren“ (@AP-045).
 */
import { useCallback, useEffect, useState } from 'react';
import { useMatchEngineContextOptional } from '../../../features/match-engine/useMatchEngineContext';
import type { PhaseView } from '../../../core/match/client/phaseView';
import { merkeWiederOffen } from '../model/wiederOffenMerker';
import { fortsetzenMoeglich, fortsetzenUhrMs, restGrenzenOf, type RestGrenzen } from '../model/fortsetzen';

export interface FortsetzenArgs {
  /** Das Spiel, das fortgesetzt wird (für den Hinweis „Halle informieren“, @AP-045). */
  matchId: string;
  engineView: PhaseView | null;
  kannSteuern: boolean;
  endstandSteht: boolean;
  /** Auf demselben Feld ist ein anderes Spiel angepfiffen: die Taste entfällt (@SL-075 Z. 1, @AP-015). */
  folgespielAmFeld?: boolean;
  /** REOPEN mit Uhrstand (absolute Spieluhr, ms); ID des Eintrags oder `null` bei Ablehnung. */
  reopen: (clockMs: number) => Promise<string | null>;
  melde: (stufe: 2 | 3, text: string) => void;
  /** Bestätigung in der Meldezeile nach dem Senden („Spiel fortgesetzt“). */
  meldung: string;
}

export interface Fortsetzen {
  moeglich: boolean;
  offen: boolean;
  /** Grenzen der Restzeit; `null`, solange nicht angeboten. */
  grenzen: RestGrenzen | null;
  oeffne: () => void;
  schliesse: () => void;
  /** Restzeit in Sekunden übernehmen: Spiel läuft weiter. */
  bestaetige: (restSekunden: number) => void;
}

export function useFortsetzen({ matchId, engineView, kannSteuern, endstandSteht, folgespielAmFeld, reopen, melde, meldung }: FortsetzenArgs): Fortsetzen {
  // @SL-147: wartet oder abgewiesen – die Taste entfällt, die Zeile darüber sagt warum (`FortsetzenPruefungArea`)
  const engine = useMatchEngineContextOptional()?.engine ?? null;
  const pruefung = engine?.view(matchId)?.result.fortsetzenPruefung;
  const moeglich = pruefung === undefined && fortsetzenMoeglich(engineView, { kannSteuern, endstandSteht, folgespielAmFeld });
  const [offen, setOffen] = useState(false);
  useEffect(() => { if (!moeglich) { setOffen(false); } }, [moeglich]);

  const bestaetige = useCallback((restSekunden: number) => {
    setOffen(false);
    if (!moeglich || engineView === null) { return; }
    void reopen(fortsetzenUhrMs(engineView, restSekunden)).then((id) => {
      // @SL-147: wartet das Fortsetzen noch auf die Datenbank, meldet erst die Annahme „fortgesetzt“
      if (id !== null && engine?.view(matchId)?.result.fortsetzenPruefung === undefined) { merkeWiederOffen(matchId, Date.now()); melde(3, meldung); }
    });
  }, [moeglich, engineView, reopen, melde, meldung, matchId, engine]);

  const oeffne = useCallback(() => { setOffen(true); }, []);
  const schliesse = useCallback(() => { setOffen(false); }, []);

  return {
    moeglich,
    offen: offen && moeglich,
    grenzen: moeglich && engineView ? restGrenzenOf(engineView) : null,
    oeffne,
    schliesse,
    bestaetige,
  };
}
