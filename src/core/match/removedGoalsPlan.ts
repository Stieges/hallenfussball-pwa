/**
 * Was eine Korrektur auf einen neuen Stand mit den gebuchten Toren macht (hf-9ld9 PR3, @EK-011, @EK-039, @EK-040,
 * @EK-074–@EK-076). Sinkt der Stand eines Teams, entfallen zuerst seine Tore „ohne Nummer“, dann gebuchte; steigt er,
 * kommen früher entfallene zurück. Zur Wahl steht nur, was nicht schon feststeht. Beim Spielabbruch bleibt die Menge
 * unverändert. Rein, ohne React.
 */
import { missingFor } from './missingGoals';
import { removedGoalIds } from './removedGoals';
import { computedScoreFor, effectiveScoreFor, type GoalRecord, type MatchContext, type MatchState } from './types';

export interface GoalChoice {
  /** So viele Tore sind zu wählen. */
  count: number;
  /** In Erfassungsreihenfolge. */
  candidates: GoalRecord[];
}

export interface TeamGoalPlan {
  teamId: string;
  /** Zählende gebuchte Tore vor der Korrektur. */
  booked: number;
  /** Diese Tore entfallen ohne Wahl (es gibt nichts zu wählen). */
  forcedRemove: GoalRecord[];
  removeChoice?: GoalChoice;
  /** Alle entfallenen Tore des Teams, die wieder passen. */
  restoreAll: GoalRecord[];
  restoreChoice?: GoalChoice;
  /** So viele Tore „ohne Nummer“ entfallen. */
  missingDropped: number;
}

export interface GoalPicks {
  /** Gewählte Tor-IDs, die entfallen. */
  remove: readonly string[];
  /** Gewählte Tor-IDs, die wieder zählen. */
  restore: readonly string[];
  /** Teams, für die „Stattdessen Tor ohne Nummer“ gewählt ist. */
  keepRemoved: readonly string[];
}

const orderedGoals = (state: MatchState, teamId: string): GoalRecord[] =>
  state.goals.filter((goal) => goal.scoringTeamId === teamId && !state.retracted.includes(goal.id)).sort((a, b) => a.seq - b.seq);

/** Wie viele „ohne Nummer“ durch die Korrektur wegfallen (Stand nach ihr gedacht; Grund ohne Abbruch). */
function droppedMissing(state: MatchState, scores: Readonly<Record<string, number>>, removed: ReadonlySet<string>, teamId: string): number {
  const id = 'correction-preview';
  const snapshot = Object.fromEntries(Object.keys(scores).map((team) => [team, computedScoreFor(state, team)]));
  const after: MatchState = {
    ...state,
    overrides: [...state.overrides, { id, kind: 'correction', scores: { ...scores }, snapshot, reason: 'input_error', basedOn: state.lastScoreEventId, at: 0, seq: state.nextSeq }],
    accepted: { ...state.accepted, [id]: { id, type: 'CORRECTION', actor: 'leitung', at: 0, section: null, clockMs: null, payload: { removedGoals: [...removed] } } },
  };
  return Math.max(0, missingFor(state, teamId) - missingFor(after, teamId));
}

export function planRemovedGoals(state: MatchState, ctx: Pick<MatchContext, 'teamAId' | 'teamBId'>, scores: Readonly<Record<string, number>>): TeamGoalPlan[] {
  const removed = removedGoalIds(state);
  const teams = [ctx.teamAId, ctx.teamBId].map((teamId) => {
    const goals = orderedGoals(state, teamId);
    const counted = goals.filter((goal) => !removed.has(goal.id.toLowerCase()));
    const gone = goals.filter((goal) => removed.has(goal.id.toLowerCase()));
    const next = scores[teamId] ?? 0;
    const current = effectiveScoreFor(state, teamId);
    const tooMany = next < current ? Math.max(0, counted.length - next) : 0;
    const room = next > current ? Math.max(0, next - counted.length) : 0;
    const plan: TeamGoalPlan = { teamId, booked: counted.length, forcedRemove: [], restoreAll: [], missingDropped: 0 };
    if (tooMany > 0 && tooMany < counted.length) {
      plan.removeChoice = { count: tooMany, candidates: counted };
    } else if (tooMany > 0) {
      plan.forcedRemove = counted;
    }
    if (gone.length > 0 && room >= gone.length) {
      plan.restoreAll = gone;
    } else if (gone.length > 0 && room > 0) {
      plan.restoreChoice = { count: room, candidates: gone };
    }
    return { plan, goals, removeCount: tooMany };
  });
  // Die Zahl „ohne Nummer“ hängt nur an der Anzahl, nicht an der Wahl: beliebige passende Tore genügen.
  const assumed = new Set(removed);
  for (const { plan, removeCount } of teams) {
    [...plan.forcedRemove, ...(plan.removeChoice?.candidates.slice(0, removeCount) ?? [])].forEach((goal) => assumed.add(goal.id.toLowerCase()));
    [...plan.restoreAll, ...(plan.restoreChoice?.candidates.slice(0, plan.restoreChoice.count) ?? [])].forEach((goal) => assumed.delete(goal.id.toLowerCase()));
  }
  return teams.map(({ plan }) => ({ ...plan, missingDropped: droppedMissing(state, scores, assumed, plan.teamId) }));
}

/** Die vollständige Menge, die die Korrektur mitschreibt (klein, in Erfassungsreihenfolge; leer = kein Feld). */
export function nextRemovedGoals(state: MatchState, plan: readonly TeamGoalPlan[], picks: GoalPicks, abandoned: boolean): string[] {
  const next = new Set(removedGoalIds(state));
  if (!abandoned) {
    const add = [...plan.flatMap((team) => team.forcedRemove.map((goal) => goal.id)), ...picks.remove];
    const back = [...plan.flatMap((team) => (picks.keepRemoved.includes(team.teamId) ? [] : team.restoreAll.map((goal) => goal.id))), ...picks.restore];
    add.forEach((id) => next.add(id.toLowerCase()));
    back.forEach((id) => next.delete(id.toLowerCase()));
  }
  return [...state.goals].sort((a, b) => a.seq - b.seq).map((goal) => goal.id.toLowerCase()).filter((id) => next.has(id));
}
