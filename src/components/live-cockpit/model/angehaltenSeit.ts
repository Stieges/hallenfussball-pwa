/**
 * angehaltenSeit – seit wann steht die Uhr (@AP-018, @AP-020): der Zeitpunkt kommt aus dem letzten PAUSE-Ereignis des laufenden
 * Abschnitts (Serverzeit-Achse, `at`), nie aus dem Engine-Zustand (`anchorAt` ist beim Anhalten `null`) und nie ab dem Neuladen.
 * Rein, ohne React.
 */
import type { EngineEvent, MatchState } from '../../../core/match';

/** Ereignisse, nach denen die Uhr läuft oder der Abschnitt wechselt: ein früheres PAUSE gilt dann nicht mehr. */
const BEENDET_PAUSE: ReadonlySet<EngineEvent['type']> = new Set([
  'MATCH_START', 'RESUME', 'SECTION_START', 'SECTION_END', 'MATCH_END', 'REOPEN',
]);

/** Zeitpunkt (Serverzeit, ms) des letzten Anhaltens im laufenden Abschnitt; `null`, wenn die Uhr nicht von einem PAUSE-Ereignis steht. */
export function angehaltenAtOf(state: Pick<MatchState, 'accepted' | 'retracted'>): number | null {
  const ereignisse = Object.values(state.accepted).sort((a, b) => a.at - b.at);
  let pauseAt: number | null = null;
  for (const ereignis of ereignisse) {
    if (state.retracted.includes(ereignis.id)) { continue; }
    if (ereignis.type === 'PAUSE') { pauseAt = ereignis.at; } else if (BEENDET_PAUSE.has(ereignis.type)) { pauseAt = null; }
  }
  return pauseAt;
}

/** Ganze Sekunden seit dem Anhalten, nie negativ (eine fremde Geräteuhr darf keine Zukunft zeigen). */
export function angehaltenSekunden(pauseAt: number, jetzt: number): number {
  return Math.max(0, Math.floor((jetzt - pauseAt) / 1000));
}
