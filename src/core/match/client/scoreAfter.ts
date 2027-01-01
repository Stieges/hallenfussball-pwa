/**
 * „Stand danach“ je Ereignis, vorwärts in Log-Reihenfolge (hf-9ld9): Tore zählen laufend, eine Überschreibung (Direkteintrag,
 * Korrektur, Wertung) setzt den Stand ab ihrer Stelle im Log. Ein Ereignis davor zeigt so nie den später eingetragenen
 * Endstand; das letzte Ereignis danach zeigt den geltenden. Rein, ohne React.
 */
import { otherTeamId, removedGoalIds, type EngineEvent, type MatchContext, type MatchState } from '../';

export interface RunningScore {
  home: number;
  away: number;
}

/** Stand nach jedem angenommenen Ereignis, je Ereignis-ID; `home` ist `ctx.teamAId`. Zurückgenommene und durch Korrektur entfallene Tore zählen nicht. */
export function scoresAfter(state: MatchState, log: readonly EngineEvent[], ctx: MatchContext): ReadonlyMap<string, RunningScore> {
  const overrides = new Map(state.overrides.map((override) => [override.id, override]));
  const scores = new Map<string, RunningScore>();
  const removed = removedGoalIds(state);
  let current: RunningScore = { home: 0, away: 0 };
  for (const event of log) {
    if (scores.has(event.id) || !Object.hasOwn(state.accepted, event.id)) {
      continue;
    }
    const source = state.accepted[event.id];
    const override = overrides.get(event.id);
    if (override !== undefined) {
      current = { home: override.scores[ctx.teamAId] ?? 0, away: override.scores[ctx.teamBId] ?? 0 };
    } else if ((source.type === 'GOAL' || source.type === 'OWN_GOAL') && !state.retracted.includes(event.id) && !removed.has(event.id.toLowerCase())) {
      const scorer = source.type === 'OWN_GOAL' ? otherTeamId(ctx, source.teamId ?? '') : source.teamId;
      current = {
        home: current.home + (scorer === ctx.teamAId ? 1 : 0),
        away: current.away + (scorer === ctx.teamBId ? 1 : 0),
      };
    }
    scores.set(event.id, current);
  }
  return scores;
}
