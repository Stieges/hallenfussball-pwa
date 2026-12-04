/**
 * Befehl „Ereignis löschen“ = RETRACT mit Probelauf (Plan PR-11a Task 11a.2, Abschnitt 4d, @AE-032, @AE-030).
 *
 * Gesperrt wird nach `anbieten` (Matrix Phase × Aktion): offene K.-o.-Entscheidung, Pause vor der Verlängerung,
 * Strafstoßschießen, Tor der regulären Zeit in der Verlängerung, Tor nach dem Abpfiff, Helfer nach dem Abpfiff;
 * Karte, Zeitstrafe und Wechsel nach dem Abpfiff bis F-18 (`beendetKarteWechselGesperrt`). In der Halbzeitpause
 * ist Löschen erlaubt (Tore der regulären Phase, Review 4 R4-11). Kein Grund wird hier neu entschieden.
 */
import { anbieten, anbietenEreignis } from '../anbieten';
import type { Actor, MatchContext, MatchState } from '../../types';
import { gesperrt, type BefehlErgebnis } from './befehlTypen';
import { veralteterStandVorPhase } from './sperrgrund';

export interface LoeschenEingabe {
  zielId: string;
  akteur: Actor;
  jetzt: number;
  /** ID des neuen RETRACT-Ereignisses (vom Aufrufer, eine UUID). */
  ereignisId: string;
}

export function loeschen(state: MatchState, ctx: MatchContext, eingabe: LoeschenEingabe): BefehlErgebnis {
  const aktion = { art: 'rueckgaengig', zielId: eingabe.zielId } as const;
  const probe = anbietenEreignis(state, aktion, eingabe.akteur, eingabe.jetzt);
  if ('ok' in probe) {
    return gesperrt(probe.ok ? 'nichtErlaubt' : probe.grund);
  }
  const ereignis = { ...probe.ereignis, id: eingabe.ereignisId };
  const angebot = anbieten(state, ctx, aktion, eingabe.akteur, eingabe.jetzt);
  if (!angebot.ok) {
    return gesperrt(veralteterStandVorPhase(state, ctx, ereignis, angebot.grund));
  }
  return { ok: true, ereignis };
}
