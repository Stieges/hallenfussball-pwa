/**
 * Sperrgrund-Reihenfolge der Ereignis-Befehle (Review PR-601, C4; Plan 4d, F-17).
 *
 * - `veralteterStandVorPhase`: `anbieten` meldet in Halbzeitpause, offener Entscheidung und Strafstoßschießen
 *   jede Ablehnung als Phasengrund, auch `STALE_BASE`. Der Befehl fragt die Engine noch einmal und nennt
 *   `veralteterStand`, wenn genau das der Grund ist (ohne `anbieten.ts` zu ändern).
 * - `verlaengerungGesperrt` (F-17, Review 3 R3-15): Verlängerung, Pause davor und Strafstoßschießen
 *   sperren Nachtragen und Wiederherstellen mit „Frage F-17 offen“; nach dem Abpfiff gilt der Grund von `anbieten`.
 */
import { applyEvent } from '../../applyEvent';
import { ERROR_CODES } from '../../types';
import type { EngineEvent, MatchContext, MatchState } from '../../types';
import type { BefehlGrund } from './befehlTypen';

export function veralteterStandVorPhase(state: MatchState, ctx: MatchContext, ereignis: EngineEvent, grund: BefehlGrund): BefehlGrund {
  const ergebnis = applyEvent(state, ereignis, ctx);
  return ergebnis.status === 'rejected' && ergebnis.code === ERROR_CODES.STALE_BASE ? 'veralteterStand' : grund;
}

export function verlaengerungGesperrt(state: MatchState): boolean {
  return state.status !== 'finished' && (state.phase === 'overtime' || state.phase === 'shootout' || state.status === 'shootout');
}
