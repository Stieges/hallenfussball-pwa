/**
 * useArbeitsplatzZugang – wer die Seite `/tournament/<id>/turniertag` öffnen darf (@AB-067, @AB-051 Zeilen 1 und 2, @AB-061).
 *
 * Die EINE Stelle des Arbeitsplatzes, die per `openAfterClose` ein Recht nach dem Abschluss offen lässt (Inventar-Test
 * `abschlussSperreInventar.test.ts`): die Leitung muss die Seite nach Abschluss und Abbruch öffnen und den Endstand sehen
 * (@AB-051 Zeilen 1 und 2, @AB-067 Zeilen 2 und 3). Die Seite ist nur lesend, sie schreibt nichts.
 *
 * Rolle aus Rechten: `leadMatches` (offen auch nach dem Abschluss) = Leitung; sonst `writeMatchData` (nach dem Abschluss zu) = Helfer;
 * sonst keine. `unbekannt` kommt aus der Leitungsfrage MIT `openAfterClose`: `useCanState` lässt `isUnknown` bei geschlossenem Turnier ohne
 * diese Option weg (Review PR #636, K-6).
 */
import { useCanState } from '../../auth/hooks/useCan';
import { turnierZustandVon, zugang, type TurnierZustand, type ZugangErgebnis, type ZugangRolle } from '../model/zugang';
import type { Tournament } from '../../../types/tournament';

export interface ArbeitsplatzZugang {
  ergebnis: ZugangErgebnis;
  turnierZustand: TurnierZustand;
}

/**
 * `turnierGeladen`: erst wenn das Turnier geladen ist (oder das Laden zu Ende ist), steht der Turnierzustand fest. Vorher gilt `laedt`:
 * sonst läse `turnierZustandVon(undefined)` „läuft“ und ein Helfer würde bei einem abgeschlossenen Turnier umgeleitet und sähe den Namen
 * (@AB-067 Zeile 7, Plan R-8).
 */
export function useArbeitsplatzZugang(
  turnierId: string,
  lifecycleStatus: Tournament['lifecycleStatus'] | undefined,
  turnierGeladen: boolean,
): ArbeitsplatzZugang {
  const leitung = useCanState('leadMatches', turnierId, { openAfterClose: true });
  const spielbetrieb = useCanState('writeMatchData', turnierId);
  const rolle: ZugangRolle = leitung.allowed ? 'leitung' : spielbetrieb.allowed ? 'helfer' : 'keine';
  const turnierZustand = turnierZustandVon(lifecycleStatus);
  return {
    ergebnis: zugang({ rolle, laedt: leitung.isLoading || !turnierGeladen, unbekannt: leitung.isUnknown === true, turnierZustand }),
    turnierZustand,
  };
}
