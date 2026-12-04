/**
 * Befehl „Nachtragen“ (Plan PR-11a Task 11a.4, @AE-050, @AE-051, @AE-052, @AE-053, @AE-073, @AE-022).
 *
 * Ein nachgetragenes Ereignis ist neu und bekommt als Rechenzeit den Anfang der angegebenen Minute (`minute.ts`),
 * als wäre es damals erfasst worden; Minute leer = aktuelle gespielte Zeit im aktuellen Abschnitt. Stand,
 * Zwischenstände, Foul-Zähler und der Ablauf einer Zeitstrafe rechnet die Engine aus dieser Rechenzeit.
 *
 * Reihenfolge der Sperren: (1) Phase nach
 * `anbieten` (Halbzeitpause: Tor und Foul gesperrt, Karte, Zeitstrafe und Wechsel erlaubt; offene Entscheidung;
 * Pause vor der Verlängerung, Strafstoßschießen, nach dem Abpfiff nichts); (2) @AE-075 regulaeresTorInVerlaengerung: Tor oder Eigentor mit
 * Minute (= reguläre Zeit) in der laufenden Verlängerung; (3) Nummer; (4) Minute ungültig oder nach Spielende; (5) „liegt in der Zukunft“:
 * der Abschnitt der Minute liegt nach dem laufenden Abschnitt oder ihr Anfang nach der gespielten Zeit.
 */
import { applyEvent } from '../../applyEvent';
import { elapsedAt } from '../../penalties';
import type { Actor, EngineEvent, MatchContext, MatchState } from '../../types';
import { anbieten, type NachtragTyp } from '../anbieten';
import { gesperrt, nummerGueltig, type BefehlErgebnis } from './befehlTypen';
import { rechenzeitVonMinute } from './minute';
import { verlaengerungLaeuft } from './sperrgrund';

export interface NachtragenEingabe {
  typ: NachtragTyp;
  teamId: string;
  /** Spielminute, `null` = leer = jetzt. */
  minute: number | null;
  /** Rückennummer 1 bis 99, optional. */
  nummer?: number;
  /** Nur Zeitstrafe: Dauer in Sekunden; ohne Angabe gilt die Regel des Spiels. */
  dauerSekunden?: number;
  /** Nur Zeitstrafe: Regel „endet bei Gegentor“ aus der Turnierregel (@W2A-013/@W2A-015); ohne Angabe gilt „an“ wie in der Engine. */
  endsOnGoal?: boolean;
  akteur: Actor;
  jetzt: number;
  /** ID des neuen Ereignisses (vom Aufrufer, eine UUID). */
  ereignisId: string;
}

export function nachtragen(state: MatchState, ctx: MatchContext, eingabe: NachtragenEingabe): BefehlErgebnis {
  const gespielt = elapsedAt(state.clock, eingabe.jetzt);
  const aktion = { art: 'nachtragen', typ: eingabe.typ, teamId: eingabe.teamId, section: state.section, clockMs: gespielt } as const;
  const angebot = anbieten(state, ctx, aktion, eingabe.akteur, eingabe.jetzt);
  if (!angebot.ok) {
    return gesperrt(angebot.grund);
  }
  // F-17: jede Minute von `minute.ts` ist reguläre Zeit; „leer“ = jetzt wäre ein Verlängerungstor und geht.
  if ((eingabe.typ === 'GOAL' || eingabe.typ === 'OWN_GOAL') && eingabe.minute !== null && verlaengerungLaeuft(state)) {
    return gesperrt('regulaeresTorInVerlaengerung');
  }
  if (eingabe.nummer !== undefined && !nummerGueltig(eingabe.nummer)) {
    return gesperrt('ungueltigeNummer');
  }
  let section = state.section;
  let clockMs = gespielt;
  if (eingabe.minute !== null) {
    const rechenzeit = rechenzeitVonMinute(eingabe.minute, { sections: state.rules?.sections ?? 1, sectionSeconds: state.rules?.sectionSeconds ?? 0 });
    if (!rechenzeit.ok) {
      return gesperrt(rechenzeit.grund);
    }
    if (rechenzeit.section > state.section || rechenzeit.clockMs > gespielt) {
      return gesperrt('liegtInDerZukunft');
    }
    section = rechenzeit.section;
    clockMs = rechenzeit.clockMs;
  }
  const payload: Record<string, unknown> = {};
  if (eingabe.nummer !== undefined) {
    payload.playerNumber = eingabe.nummer;
  }
  if (eingabe.dauerSekunden !== undefined) {
    payload.durationSeconds = eingabe.dauerSekunden;
  }
  if (eingabe.endsOnGoal !== undefined) {
    payload.endsOnGoal = eingabe.endsOnGoal;
  }
  const ereignis: EngineEvent = {
    id: eingabe.ereignisId,
    type: eingabe.typ,
    actor: eingabe.akteur,
    at: eingabe.jetzt,
    section,
    clockMs,
    teamId: eingabe.teamId,
    payload,
  };
  const probe = applyEvent(state, ereignis, ctx);
  if (probe.status !== 'accepted') {
    return gesperrt('nichtErlaubt');
  }
  return { ok: true, ereignis };
}
