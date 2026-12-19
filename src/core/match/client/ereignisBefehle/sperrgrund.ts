/**
 * Sperrgrund-Reihenfolge der Ereignis-Befehle (Review PR-601, C4; Plan 4d, F-17).
 *
 * - `veralteterStandVorPhase`: `anbieten` meldet in Halbzeitpause, offener Entscheidung und Strafstoßschießen
 *   jede Ablehnung als Phasengrund, auch `STALE_BASE`. Der Befehl fragt die Engine noch einmal und nennt
 *   `veralteterStand`, wenn genau das der Grund ist (ohne `anbieten.ts` zu ändern).
 * - `verlaengerungLaeuft` (F-17, Entscheidung des Product Owners „nur Tore der regulären Zeit“): In der laufenden
 *   Verlängerung sperren Nachtragen und Wiederherstellen nur ein Tor oder Eigentor der REGULÄREN Zeit (@AE-075, „über die Korrektur“) (die Engine zählte es als Verlängerungstor). Foul, Karte, Zeitstrafe, Wechsel und Tore der Verlängerung
 *   entscheidet `anbieten`/die Engine; Pause vor der Verlängerung und Strafstoßschießen nennen ihren echten Phasengrund.
 */
import { applyEvent } from '../../applyEvent';
import { ERROR_CODES } from '../../types';
import type { EngineEvent, MatchContext, MatchState } from '../../types';
import type { BefehlGrund } from './befehlTypen';

export function veralteterStandVorPhase(state: MatchState, ctx: MatchContext, ereignis: EngineEvent, grund: BefehlGrund): BefehlGrund {
  const ergebnis = applyEvent(state, ereignis, ctx);
  return ergebnis.status === 'rejected' && ergebnis.code === ERROR_CODES.STALE_BASE ? 'veralteterStand' : grund;
}

/** Die Verlängerung läuft (Uhr läuft oder steht), nicht die Pause davor und nicht das Strafstoßschießen. */
export function verlaengerungLaeuft(state: MatchState): boolean {
  return state.phase === 'overtime' && (state.status === 'running' || state.status === 'paused');
}
