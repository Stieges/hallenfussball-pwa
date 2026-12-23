/**
 * Was bewirkt ein Abpfiff (MATCH_END) jetzt? Rein, speichert nichts: dieselbe Prüfung wie beim Befehl (`buildEvents`), ohne Ausgang.
 * `beendet`: das Spiel ist danach beendet. `offen`: es bliebe offen (K.-o.-Gleichstand: Verlängerung, Strafstoßschießen, Entscheidung;
 * in der Halbzeit, Entscheidung und im Strafstoßschießen wirkt der Abpfiff gar nicht). `schonBeendet`: nichts zu tun.
 * Eine Ablehnung zählt als `beendet`: den Grund meldet dann der Befehl selbst.
 */
import { applyEvent } from '../applyEvent';
import type { Actor, MatchContext } from '../types';
import type { MatchEngineView } from './MatchEngine';
import { buildEvents } from './matchCommandsSkip';
import { timingClock } from './matchCommandStamp';
import type { CommandTiming } from './matchCommandTypes';

export type AbpfiffWirkung = 'schonBeendet' | 'beendet' | 'offen';

export function abpfiffWirkung(view: MatchEngineView, serverNow: number, ctx: MatchContext, actor: Actor, timing?: CommandTiming): AbpfiffWirkung {
  const { state } = view.result;
  if (state.status === 'finished' || state.status === 'skipped') { return 'schonBeendet'; }
  if (state.status !== 'running' && state.status !== 'paused') { return 'offen'; }
  const built = buildEvents(view, serverNow, ctx, actor, [{ type: 'MATCH_END', teamId: null, payload: {}, clock: timingClock(timing) }]);
  const [event] = built.ok ? built.events : [];
  if (!event) { return 'beendet'; }
  const danach = applyEvent(state, event, ctx);
  return danach.status === 'accepted' && danach.state.status !== 'finished' ? 'offen' : 'beendet';
}
