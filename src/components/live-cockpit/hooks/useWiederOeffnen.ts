/**
 * useWiederOeffnen (@SL-075 Schlusssatz, @FU-133, @AP-015): das späte „Wieder öffnen“ der Turnierleitung nach dem Abpfiff – ob die Taste steht, das Blatt mit
 * Grund (und Restzeit, wenn das Spiel durch Ablauf endete) und das Senden. Gleiches Muster wie `useFortsetzen`, aber ohne Frist: die Taste steht, solange
 * `wiederOeffnenMoeglich` gilt (Leitung mit Steuerrecht, auf dem Feld kein nach dem Spiel angepfiffenes Spiel, nicht nach gültigem Strafstoßschießen).
 * Fällt das während das Blatt offen ist (ein Folgespiel wird angepfiffen, Steuerrecht verloren), schließt es ohne Befehl. Gesendet wird ein REOPEN
 * mit dem Uhrstand (nach einem Abpfiff von Hand: Uhr beim Abpfiff; sonst aus der eingestellten Restzeit) und dem Grund (`reason` in der Payload).
 * Die Taste „Wieder öffnen“ im Korrektur-Dialog (@EK-066) navigiert nur hierher; sie sendet selbst nichts.
 */
import { useCallback, useEffect, useState } from 'react';
import { useMatchEngineContextOptional } from '../../../features/match-engine/useMatchEngineContext';
import type { PhaseView } from '../../../core/match/client/phaseView';
import { fortsetzenUhrMs, restGrenzenOf, type RestGrenzen } from '../model/fortsetzen';
import { wiederOeffnenMoeglich } from '../model/wiederOeffnen';
import { merkeWiederOffen } from '../model/wiederOffenMerker';

export interface WiederOeffnenArgs {
  matchId: string;
  engineView: PhaseView | null;
  kannSteuern: boolean;
  istLeitung: boolean;
  /** „Spiel fortsetzen“ steht (30 Sekunden Endstand): dann steht „Wieder öffnen“ nicht zusätzlich da. */
  endstandSteht: boolean;
  /** Regel D plus K.-o.-Folgespiel (@SL-266), wie für „Spiel fortsetzen“. */
  folgespielAmFeld?: boolean;
  /** REOPEN mit Uhrstand und Grund; ID des Eintrags oder `null` bei Ablehnung. */
  reopen: (clockMs: number, reason: string) => Promise<string | null>;
  melde: (stufe: 2 | 3, text: string) => void;
  meldung: string;
}

export interface WiederOeffnen {
  moeglich: boolean;
  offen: boolean;
  grenzen: RestGrenzen | null;
  oeffne: () => void;
  schliesse: () => void;
  bestaetige: (restSekunden: number, grund?: string) => void;
}

export function useWiederOeffnen({ matchId, engineView, kannSteuern, istLeitung, endstandSteht, folgespielAmFeld, reopen, melde, meldung }: WiederOeffnenArgs): WiederOeffnen {
  // @SL-147: solange „Spiel fortsetzen“ auf die Datenbank wartet, nimmt das Gerät keinen Eintrag an – auch kein „Wieder öffnen“
  const wartet = useMatchEngineContextOptional()?.engine.view(matchId)?.result.fortsetzenPruefung?.art === 'wartet';
  const moeglich = !wartet && wiederOeffnenMoeglich(engineView, { kannSteuern, istLeitung, endstandSteht, folgespielAmFeld });
  const [offen, setOffen] = useState(false);
  useEffect(() => { if (!moeglich) { setOffen(false); } }, [moeglich]);

  const bestaetige = useCallback((restSekunden: number, grund?: string) => {
    setOffen(false);
    if (!moeglich || engineView === null || grund === undefined) { return; }
    void reopen(fortsetzenUhrMs(engineView, restSekunden), grund).then((id) => { if (id !== null) { merkeWiederOffen(matchId, Date.now()); melde(3, meldung); } });
  }, [moeglich, engineView, reopen, melde, meldung, matchId]);

  const oeffne = useCallback(() => { setOffen(true); }, []);
  const schliesse = useCallback(() => { setOffen(false); }, []);

  return { moeglich, offen: offen && moeglich, grenzen: moeglich && engineView ? restGrenzenOf(engineView) : null, oeffne, schliesse, bestaetige };
}
