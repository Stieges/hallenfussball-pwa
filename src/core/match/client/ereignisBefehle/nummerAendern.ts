/**
 * Befehl „Rückennummer ändern“ (Plan PR-11a Task 11a.1, @AE-004, @AE-005, @SL-172, @AE-032).
 *
 * Ein AMEND mit der neuen Nummer; es gilt sofort, der Stand bleibt. Die Nummer ist eine ganze Zahl von 1 bis 99.
 * Wer das ändern darf (Helfer nach dem Abpfiff nur ein leeres Feld), entscheidet `applyEvent` (`handlers/amend.ts`).
 */
import { applyEvent } from '../../applyEvent';
import { ERROR_CODES } from '../../types';
import type { Actor, EngineEvent, ErrorCode, MatchContext, MatchState } from '../../types';
import { gesperrt, nummerGueltig, type BefehlGrund, type BefehlErgebnis } from './befehlTypen';

export interface NummerAendernEingabe {
  zielId: string;
  nummer: number;
  akteur: Actor;
  jetzt: number;
  /** ID des neuen AMEND-Ereignisses (vom Aufrufer, eine UUID). */
  ereignisId: string;
}

function grundFuer(code: ErrorCode): BefehlGrund {
  switch (code) {
    case ERROR_CODES.UNKNOWN_TARGET:
      return 'unbekanntesZiel';
    case ERROR_CODES.ALREADY_RETRACTED:
      return 'schonZurueckgenommen';
    case ERROR_CODES.FORBIDDEN_ACTOR:
      return 'nurTurnierleitung';
    default:
      return 'nichtErlaubt';
  }
}

export function nummerAendern(state: MatchState, ctx: MatchContext, eingabe: NummerAendernEingabe): BefehlErgebnis {
  if (!nummerGueltig(eingabe.nummer)) {
    return gesperrt('ungueltigeNummer');
  }
  const ereignis: EngineEvent = {
    id: eingabe.ereignisId,
    type: 'AMEND',
    actor: eingabe.akteur,
    at: eingabe.jetzt,
    section: state.section,
    clockMs: null,
    teamId: null,
    targetId: eingabe.zielId,
    payload: { playerNumber: eingabe.nummer },
  };
  const probe = applyEvent(state, ereignis, ctx);
  if (probe.status === 'rejected') {
    return gesperrt(grundFuer(probe.code));
  }
  return probe.status === 'noop' ? gesperrt('nichtErlaubt') : { ok: true, ereignis };
}
