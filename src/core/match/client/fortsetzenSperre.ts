/**
 * „Spiel fortsetzen“ am Gerät: warum die Taste nicht steht (Fortsetzen PR-6; @AP-015, @SL-074, @SL-146, @SL-268, @SL-279).
 *
 * Seit PR-6 und der Einspielung der Datenbank-Änderung 20261210_001 gilt am Gerät dieselbe Regel wie in der Engine: ein Abpfiff von Hand zählt wie
 * der Ablauf der Spielzeit, und es gibt keine Grenze „nur einmal“ (@AP-015, 04.12.). Die alte Sperre (`endedByClock`, `ALREADY_CONTINUED`) ist entfernt.
 * Bleibt eine einzige Sperre, die nur das Gerät kennt: nach einem Golden Goal bietet das Cockpit die Taste erst an, wenn die Datenbank das Fortsetzen
 * mit Rücknahme des beendenden Tors kann (@SL-279, Befund C-GOLDEN-GOAL-RUECKNAHME; Datenbank-Änderung 20261212_001). Die Engine kann es mit diesem Stand;
 * ein alter Server nähme das Fortsetzen an und ließe das Tor stehen (das Spiel liefe mit 1:0 weiter). Deshalb gilt der Schalter
 * `VITE_FF_GOLDEN_GOAL_FORTSETZEN` (Bau-Umgebung, Vorgabe aus): erst nach dem Einspielen der Datenbank-Änderung auf `true` setzen und neu ausliefern.
 */
import type { MatchState } from '../types';
import { continueBlockReason, type ContinueBlockReason } from '../handlers/reopen';
import { goldenGoalFortsetzenFreigegeben } from '../../../config/featureFlags';

/** Gründe, aus denen das Gerät die Taste nicht anbietet: die der Engine, dazu der Gerätegrund `GOLDEN_GOAL_OFFEN` (Datenbank kann @SL-279 noch nicht, Schalter aus). */
export type FortsetzenSperre = ContinueBlockReason | 'SHOOTOUT_FINISHED' | 'GOLDEN_GOAL_OFFEN';

/**
 * Sperre für „Spiel fortsetzen“ am Gerät (`PhaseView.fortsetzenSperre`): die Engine-Gründe (Strafstoßschießen, kein Abpfiff-Ende, 30 Sekunden um), dazu das
 * Golden Goal. `null` = die Taste dürfte stehen.
 */
export function fortsetzenSperreAmGeraet(state: MatchState, serverNow: number): FortsetzenSperre | null {
  const engine = continueBlockReason(state, serverNow);
  if (engine !== null) { return engine; }
  return state.baseDecidedBy === 'goldenGoal' && !goldenGoalFortsetzenFreigegeben() ? 'GOLDEN_GOAL_OFFEN' : null;
}

/**
 * Das Spiel endete durch Ablauf der Spielzeit des Abschnitts (die Uhr hat die Grenze erreicht), nicht von Hand: dann stellt Tom beim Fortsetzen die Restzeit ein
 * (sonst stünde die Uhr auf 0:00 und das Spiel endete sofort wieder, @AP-015 Z. 2); nach einem Abpfiff von Hand läuft es mit der Restzeit von vorher weiter.
 */
export function endeDurchAblaufOf(state: MatchState): boolean {
  if (state.rules === null) {
    return false;
  }
  const seconds = state.phase === 'overtime' ? state.rules.overtimeSeconds : state.rules.sectionSeconds;
  return state.clock.elapsedMs >= state.sectionStartMs + seconds * 1000;
}
