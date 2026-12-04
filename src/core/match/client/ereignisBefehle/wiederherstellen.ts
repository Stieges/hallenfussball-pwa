/**
 * Befehl „Wiederherstellen“ (Plan PR-11a Task 11a.3, Abschnitt 4d, @AE-027).
 *
 * Neues Ereignis gleichen Typs mit fester ID (`wiederherstellenId`), Rechenzeit und Abschnitt des Ziels, Nummer
 * aus `state.details`; zwei Geräte bauen dieselbe ID, der Server nimmt das zweite als Wiederholung (Fixture 72b).
 * Die 45 Sekunden prüft `wiederherstellenOffen` (`fenster.ts`), nicht dieser Befehl: die Oberfläche verknüpft beides.
 *
 * Verlängerung, Pause davor, Strafstoßschießen: gesperrt mit „Frage F-17 offen“; fällt dort ein Tor der
 * regulären Zeit an, steht `zaehltInVerlaengerung` (die Engine zählte es als Verlängerungstor): Information, keine Entscheidung.
 *
 * Randfall (Review PR-601, C5): zwei Geräte mit unterschiedlichem `state.details` desselben Ziels (etwa die
 * Nummer nur auf einem Gerät nachgetragen) bauen die gleiche ID mit anderem Inhalt; der Server antwortet dann
 * `ID_CONFLICT` statt `duplicate`. Hier nicht gelöst, nur bekannt und getestet.
 */
import { anbieten, anbietenEreignis } from '../anbieten';
import type { Actor, EngineEvent, MatchContext, MatchState } from '../../types';
import type { BefehlGrund } from './befehlTypen';
import { veralteterStandVorPhase, verlaengerungGesperrt } from './sperrgrund';

export interface WiederherstellenEingabe {
  /** ID des RETRACT-Ereignisses, das wiederhergestellt wird. */
  rueckgaengigId: string;
  akteur: Actor;
  jetzt: number;
}

export type WiederherstellenErgebnis =
  | { ok: true; ereignis: EngineEvent }
  | { ok: false; grund: BefehlGrund; zaehltInVerlaengerung?: true };

const TOR_TYPEN: ReadonlySet<string> = new Set(['GOAL', 'OWN_GOAL']);

export function wiederherstellen(state: MatchState, ctx: MatchContext, eingabe: WiederherstellenEingabe): WiederherstellenErgebnis {
  const aktion = { art: 'wiederherstellen', rueckgaengigId: eingabe.rueckgaengigId } as const;
  const probe = anbietenEreignis(state, aktion, eingabe.akteur, eingabe.jetzt);
  if ('ok' in probe) {
    return { ok: false, grund: probe.ok ? 'nichtErlaubt' : probe.grund };
  }
  if (verlaengerungGesperrt(state)) {
    const tor = probe.ziel !== null && TOR_TYPEN.has(probe.ziel.type) ? state.goals.find((eintrag) => eintrag.id === probe.ziel?.id) : undefined;
    const laeuftVerlaengerung = state.phase === 'overtime' && (state.status === 'running' || state.status === 'paused');
    const regulaer = laeuftVerlaengerung && tor?.phase === 'regular';
    return regulaer ? { ok: false, grund: 'f17Offen', zaehltInVerlaengerung: true } : { ok: false, grund: 'f17Offen' };
  }
  const angebot = anbieten(state, ctx, aktion, eingabe.akteur, eingabe.jetzt);
  if (!angebot.ok) {
    return { ok: false, grund: veralteterStandVorPhase(state, ctx, probe.ereignis, angebot.grund) };
  }
  return { ok: true, ereignis: probe.ereignis };
}
