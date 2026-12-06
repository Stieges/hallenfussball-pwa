/**
 * Befehl „Wiederherstellen“ (Plan PR-11a Task 11a.3, Abschnitt 4d, @AE-027).
 *
 * Neues Ereignis gleichen Typs mit fester ID (`wiederherstellenId`), Rechenzeit und Abschnitt des Ziels, Nummer
 * aus `state.details`; zwei Geräte bauen dieselbe ID, der Server nimmt das zweite als Wiederholung (Fixture 72b).
 * Die 45 Sekunden prüft `wiederherstellenOffen` (`fenster.ts`), nicht dieser Befehl: die Oberfläche verknüpft beides.
 *
 * Laufende Verlängerung: ein Tor oder Eigentor der REGULÄREN Zeit ist gesperrt (@AE-075, Hinweis „über die Korrektur“) und trägt den Hinweis
 * `zaehltInVerlaengerung` (die Engine zählte es als Verlängerungstor). Alles andere entscheidet `anbieten`; Pause vor der
 * Verlängerung und Strafstoßschießen nennen ihren echten Phasengrund.
 *
 * Randfall (Review PR-601, C5): zwei Geräte mit unterschiedlichem `state.details` desselben Ziels (etwa die
 * Nummer nur auf einem Gerät nachgetragen) bauen die gleiche ID mit anderem Inhalt; der Server antwortet dann
 * `ID_CONFLICT` statt `duplicate`. Hier nicht gelöst, nur bekannt und getestet.
 */
import { anbieten, anbietenEreignis } from '../anbieten';
import type { Actor, EngineEvent, MatchContext, MatchState } from '../../types';
import type { BefehlGrund } from './befehlTypen';
import { veralteterStandVorPhase, verlaengerungLaeuft } from './sperrgrund';

export interface WiederherstellenEingabe {
  /** ID des RETRACT-Ereignisses, das wiederhergestellt wird. */
  rueckgaengigId: string;
  akteur: Actor;
  jetzt: number;
}

export type WiederherstellenErgebnis =
  | { ok: true; ereignis: EngineEvent }
  | { ok: false; grund: BefehlGrund; zaehltInVerlaengerung?: true };

export function wiederherstellen(state: MatchState, ctx: MatchContext, eingabe: WiederherstellenEingabe): WiederherstellenErgebnis {
  const aktion = { art: 'wiederherstellen', rueckgaengigId: eingabe.rueckgaengigId } as const;
  const probe = anbietenEreignis(state, aktion, eingabe.akteur, eingabe.jetzt);
  if ('ok' in probe) {
    return { ok: false, grund: probe.ok ? 'nichtErlaubt' : probe.grund };
  }
  const angebot = anbieten(state, ctx, aktion, eingabe.akteur, eingabe.jetzt);
  if (!angebot.ok) {
    return { ok: false, grund: veralteterStandVorPhase(state, ctx, probe.ereignis, angebot.grund) };
  }
  // `state.goals` enthält nur Tore und Eigentore, auch zurückgenommene (mit ihrer Phase)
  const tor = state.goals.find((eintrag) => eintrag.id === probe.ziel?.id);
  if (verlaengerungLaeuft(state) && tor?.phase === 'regular') {
    return { ok: false, grund: 'regulaeresTorInVerlaengerung', zaehltInVerlaengerung: true };
  }
  return { ok: true, ereignis: probe.ereignis };
}
