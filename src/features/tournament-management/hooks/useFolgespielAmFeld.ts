/**
 * useFolgespielAmFeld (@SL-075 Z. 1, @AP-015): Ist auf dem Feld ein anderes Spiel angepfiffen als das gezeigte? Dann bietet das Cockpit
 * „Spiel fortsetzen“ nicht mehr an. Die Regel selbst steht rein in `folgespielAmFeld` (live-cockpit/model/fortsetzen.ts); hier nur,
 * was dieses Gerät über die Spiele des Felds weiß: laufend oder pausiert aus der Engine-Sicht (`liveMatches`) oder dem gespeicherten
 * Spielstatus des Turniers (wie `laeuftAufFeld`), das Ende aus `finishedAt` der Engine (Serverzeit, wie `useEndstandHalten`).
 * Kommt der Anpfiff von einem anderen Gerät, ändert sich `liveMatches` und die Taste entfällt, sobald er hier ankommt.
 */
import type { ScheduledMatch } from '../../../core/generators';
import type { MatchEngine } from '../../../core/match/client';
import type { LiveMatch } from '../../../components/live-cockpit/types';
import { folgespielAmFeld, type FeldSpiel } from '../../../components/live-cockpit/model/fortsetzen';
import { useMatchEngineContextOptional } from '../../match-engine/useMatchEngineContext';

const LAUFEND: ReadonlySet<LiveMatch['status']> = new Set(['RUNNING', 'PAUSED']);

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
      beendetAm: engine?.view(m.id)?.result.state.finishedAt ?? null,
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
