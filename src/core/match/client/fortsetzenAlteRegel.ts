/**
 * „Spiel fortsetzen“ am Gerät: die alte Regel bleibt bis Fortsetzen PR-6 (Plan 3.5 Punkt 4, N1; @SL-146, @SL-075, @AP-015).
 *
 * Die Engine (`handlers/reopen.ts`) und ihr Datenbank-Zwilling lassen ab PR-5 ein Fortsetzen nach einem Abpfiff von Hand und mehrfach
 * zu (@AP-015, 04.12.). Das Cockpit bietet die Taste dafür erst mit PR-6 an, nach der Einspielung der Datenbank-Änderung: solange
 * bietet es sie nur, wenn beides gilt – das Spiel endete durch Ablauf der Spielzeit UND ist seit dem letzten Anpfiff noch nicht
 * fortgesetzt. Sonst nähme die lokale Engine ein Fortsetzen an, das der Server bis dahin ablehnt (`NOT_ENDED_BY_CLOCK`,
 * `ALREADY_CONTINUED`). PR-6 löscht diese Datei.
 */
import type { MatchState } from '../types';
import { acceptedReopenCount, continueBlockReason, type ContinueBlockReason } from '../handlers/reopen';

/** Uhr beim Spielende hat das Ende des Abschnitts erreicht (Ende durch Ablauf, nicht von Hand). */
function endedByClock(state: MatchState): boolean {
  if (state.rules === null) {
    return false;
  }
  const seconds = state.phase === 'overtime' ? state.rules.overtimeSeconds : state.rules.sectionSeconds;
  return state.clock.elapsedMs >= state.sectionStartMs + seconds * 1000;
}

/**
 * Grund, aus dem die ALTE Regel das Fortsetzen am Gerät noch nicht anbietet (Abpfiff von Hand, schon einmal fortgesetzt); `null` =
 * die alte Regel ließe es zu. Gleiche Reihenfolge und Namen wie früher in `helperContinueBlock`.
 */
export function fortsetzenAlteRegelSperre(state: MatchState): Extract<ContinueBlockReason, 'NOT_ENDED_BY_CLOCK' | 'ALREADY_CONTINUED'> | null {
  if (state.baseDecidedBy === null || state.finishedAt === null || !endedByClock(state)) {
    return 'NOT_ENDED_BY_CLOCK';
  }
  if (acceptedReopenCount(state) > state.undo.reopensBeforeStart) {
    return 'ALREADY_CONTINUED';
  }
  return null;
}

/**
 * Sperre für „Spiel fortsetzen“ am Gerät (`PhaseView.fortsetzenSperre`): Strafstoßschießen zuerst, dann die alte Regel, dann die
 * Engine-Frist (30 Sekunden nach dem Abpfiff). `null` = die Taste dürfte stehen.
 */
export function fortsetzenSperreAmGeraet(state: MatchState, serverNow: number): ContinueBlockReason | 'SHOOTOUT_FINISHED' | null {
  const engine = continueBlockReason(state, serverNow);
  return engine === 'SHOOTOUT_FINISHED' ? engine : fortsetzenAlteRegelSperre(state) ?? engine;
}
