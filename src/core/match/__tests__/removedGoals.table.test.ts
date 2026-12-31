/**
 * Gemeinsame Falltabelle mit dem Server (hf-9ld9, @EK-011, @EK-039): welche Tore nach Korrekturen sichtbar sind. Die
 * Server-Regel (`public_view.match_events`) läuft über dieselbe Datei: `scripts/removed-goals-parity.sh`.
 */
import { describe, expect, it } from 'vitest';
import table from '../__contracts__/removed-goals.json';
import { reduceMatch, removedGoalIds, type EngineEvent } from '../';
import { ctx, ev, goal, start } from '../client/__tests__/fixtures';

interface Step { step: string; removed?: string[]; raw?: unknown; of?: number }
const goals = table.goals as Record<string, { id: string; type: string; team: string; number: number }>;

/** „$n7“ → Kennung, „$N7“ → dieselbe in Großbuchstaben; auch als Objektschlüssel. */
function resolve(value: unknown): unknown {
  if (typeof value === 'string' && value.startsWith('$')) {
    const name = value.slice(1);
    const id = goals[name.toLowerCase()].id;
    return name === name.toLowerCase() ? id : id.toUpperCase();
  }
  if (Array.isArray(value)) { return value.map(resolve); }
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, entry]) => [String(resolve(key)), entry]));
  }
  return value;
}

function play(steps: Step[]): ReturnType<typeof reduceMatch> {
  const log: EngineEvent[] = [start()];
  Object.values(goals).forEach((g, index) => {
    const team = g.team === 'A' ? ctx.teamAId : ctx.teamBId;
    const base = goal(g.id, team, 2000 + index, 1000 * (index + 1), { playerNumber: g.number });
    log.push(g.type === 'OWN_GOAL' ? { ...base, type: 'OWN_GOAL' } : base);
  });
  log.push(ev({ id: 'end', type: 'MATCH_END', actor: 'leitung', at: 3000, clockMs: 600_000 }));
  const corrections: string[] = [];
  steps.forEach((step, index) => {
    const at = 4000 + index;
    if (step.step === 'retract') {
      log.push(ev({ id: `r${String(index)}`, type: 'RETRACT', actor: 'leitung', at, targetId: corrections[step.of ?? 0] }));
      return;
    }
    const state = reduceMatch(log, ctx).state;
    const removed = 'raw' in step ? { removedGoals: resolve(step.raw) } : step.removed === undefined ? {} : { removedGoals: step.removed.map((name) => goals[name].id) };
    corrections.push(`c${String(index)}`);
    log.push(ev({ id: `c${String(index)}`, type: 'CORRECTION', actor: 'leitung', at, payload: { scores: { [ctx.teamAId]: 1, [ctx.teamBId]: 1 }, reason: 'input_error', basedOn: state.lastScoreEventId, ...removed } }));
  });
  return reduceMatch(log, ctx);
}

describe('entfallene Tore: Gerät und Server nach derselben Falltabelle', () => {
  it.each(table.cases.map((c) => [c.name, c] as const))('%s', (_name, fall) => {
    const { state, results } = play(fall.steps);
    expect(results.filter((result) => result.status !== 'accepted')).toEqual([]);
    const removed = removedGoalIds(state);
    const visible = Object.entries(goals).filter(([, g]) => !removed.has(g.id)).map(([name]) => name);
    expect(visible).toEqual(fall.visible);
  });
});
