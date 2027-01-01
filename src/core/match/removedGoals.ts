/**
 * Durch Korrektur entfallene Tore (hf-9ld9 PR3, @EK-011, @EK-039, @EK-074, @EK-075). Eine CORRECTION trägt in
 * `payload.removedGoals` die vollständige Menge der nicht zählenden Tore; es gilt nur die letzte aktive Korrektur
 * (gleiche Regel wie der Server, `public_view.match_events`, Migration 20261231_001). Nicht im Zod-Schema und ohne
 * Wirkung auf den Stand: Listen lassen die Tore weg. Rein, ohne React.
 */
import { computedScoreFor, type MatchState, type OverrideRecord } from './types';

type RemovedState = Pick<MatchState, 'overrides' | 'accepted' | 'goals' | 'retracted'>;

/**
 * Die Menge nach den ersten `count` Überschreibungen (klein geschrieben, nur aktive Tore dieses Spiels). Tolerant wie der
 * Server: keine Liste oder ein Eintrag, der kein Text ist, schließt nichts aus.
 */
export function removedGoalIds(state: RemovedState, count: number = state.overrides.length): ReadonlySet<string> {
  let correction: OverrideRecord | undefined;
  for (let i = count - 1; i >= 0 && correction === undefined; i -= 1) {
    if (state.overrides[i].kind === 'correction') {
      correction = state.overrides[i];
    }
  }
  const raw: unknown = correction === undefined ? undefined : state.accepted[correction.id]?.payload.removedGoals;
  if (!Array.isArray(raw)) {
    return new Set();
  }
  const named = new Set(raw.filter((id): id is string => typeof id === 'string').map((id) => id.toLowerCase()));
  return new Set(state.goals.filter((goal) => !state.retracted.includes(goal.id) && named.has(goal.id.toLowerCase())).map((goal) => goal.id.toLowerCase()));
}

/** Zählende gebuchte Tore eines Teams: gebucht minus entfallen (Stand der ersten `count` Überschreibungen). */
export function countedScoreFor(state: MatchState, teamId: string, count?: number): number {
  const removed = removedGoalIds(state, count);
  return computedScoreFor(state, teamId) - state.goals.filter((goal) => goal.scoringTeamId === teamId && removed.has(goal.id.toLowerCase())).length;
}
