/**
 * useFolgespielAmFeld (@SL-075 Z. 1, @AP-015): Ist auf dem Feld ein anderes Spiel angepfiffen als das gezeigte? Dann bietet das Cockpit
 * „Spiel fortsetzen“ nicht mehr an. Die Regel selbst steht rein in `folgespielAmFeld` (live-cockpit/model/fortsetzen.ts); hier nur,
 * was dieses Gerät über die Spiele des Felds weiß: laufend oder pausiert aus der Engine-Sicht (`liveMatches`) oder dem gespeicherten
 * Spielstatus des Turniers (wie `laeuftAufFeld`), den Anpfiff aus dem angenommenen `MATCH_START` der Engine (Serverzeit; Wertung und Direkteintrag haben keinen und sperren nie).
 * Kommt der Anpfiff von einem anderen Gerät, ändert sich `liveMatches` und die Taste entfällt, sobald er hier ankommt.
 */
import type { ScheduledMatch } from '../../../core/generators';
import type { MatchEngine } from '../../../core/match/client';
import type { LiveMatch } from '../../../components/live-cockpit/types';
import { folgespielAmFeld, type FeldSpiel } from '../../../components/live-cockpit/model/fortsetzen';
import type { MatchState } from '../../../core/match/types';
import { useMatchEngineContextOptional } from '../../match-engine/useMatchEngineContext';

const LAUFEND: ReadonlySet<LiveMatch['status']> = new Set(['RUNNING', 'PAUSED']);

/** Zeit des jüngsten nicht zurückgenommenen Anpfiffs (`MATCH_START`) im Engine-Zustand; `null`, wenn das Spiel nie angepfiffen wurde. */
export function anpfiffOf(state: Pick<MatchState, 'accepted' | 'retracted'> | undefined): number | null {
  if (state === undefined) { return null; }
  let juengster: number | null = null;
  for (const e of Object.values(state.accepted)) {
    if (e.type === 'MATCH_START' && !state.retracted.includes(e.id) && (juengster === null || e.at > juengster)) { juengster = e.at; }
  }
  return juengster;
}

/** Rein: `folgespielAmFeld` für das gezeigte Spiel aus dem, was das Gerät über die Spiele des Felds kennt. */
export function folgespielAmFeldOf(
  gezeigteId: string | null,
  fieldMatches: readonly ScheduledMatch[],
  liveMatches: ReadonlyMap<string, Pick<LiveMatch, 'status'>>,
  engine: Pick<MatchEngine, 'view'> | null,
  turnierSpiele: readonly { id: string; matchStatus?: string }[] = [],
): boolean {
  if (gezeigteId === null) { return false; }
  const status = new Map(turnierSpiele.map((m) => [m.id, m.matchStatus]));
  const spiele = fieldMatches.map((m): FeldSpiel => {
    const live = liveMatches.get(m.id)?.status;
    const gespeichert = status.get(m.id);
    return {
      id: m.id,
      laeuft: (live !== undefined && LAUFEND.has(live)) || gespeichert === 'running' || gespeichert === 'paused',
      angepfiffenAm: anpfiffOf(engine?.view(m.id)?.result.state),
    };
  });
  const dieses = spiele.find((s) => s.id === gezeigteId);
  return dieses === undefined ? false : folgespielAmFeld(dieses, spiele);
}

export function useFolgespielAmFeld(
  gezeigteId: string | null,
  fieldMatches: readonly ScheduledMatch[],
  liveMatches: ReadonlyMap<string, LiveMatch>,
  turnierSpiele: readonly { id: string; matchStatus?: string }[],
): boolean {
  const engine = useMatchEngineContextOptional()?.engine ?? null;
  return folgespielAmFeldOf(gezeigteId, fieldMatches, liveMatches, engine, turnierSpiele);
}
