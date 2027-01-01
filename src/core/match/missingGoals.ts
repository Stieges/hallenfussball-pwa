/**
 * Fehlende Tore „ohne Nummer“ (hf-9ld9, Regel N1 aus `REVIEW-PLAN-TORSCHUETZEN.md`): Zum geltenden Stand fehlen Tore, die
 * niemand gebucht hat (@EK-010, @ET-065). Alles aus EINEM Spielzustand: Stand, gebuchte Tore und Überschreibungen.
 *
 * `d` = geltender Stand minus zählende gebuchte Tore, nie unter 0. `n0` = „ohne Nummer“ unmittelbar vor dem ersten
 * Spielabbruch bzw. der Wertung seit dem letzten Direkteintrag (bei einer Wertung 0).
 * 1. Kein Abbruch und keine Wertung seit dem letzten Direkteintrag: n = d.
 * 2. Abbruch oder Wertung ist die letzte Überschreibung: n = n0 (die Liste bleibt, wie sie war).
 * 3. Danach noch eine Korrektur: n = min(n0, d).
 * Nur beendete Spiele werden aufgefüllt. Rein, ohne React.
 */
import { countedScoreFor, removedGoalIds } from './removedGoals';
import { effectiveScoreFor, type MatchContext, type MatchState, type OverrideRecord } from './types';

/** Fester, gespeicherter Freitext der Taste „Spielabbruch“ (nie übersetzt; Grund `other: Spielabbruch`, @EK-072). */
export const ABANDONMENT_NOTE = 'Spielabbruch';

const OTHER_PREFIX = 'other:';

/** Beginnt der Freitext zum Grund „Sonstiges“ mit „Spielabbruch“ (Groß/Klein und Rand-Leerzeichen egal)? */
export function isAbandonmentReason(reason: string | undefined): boolean {
  if (!reason?.startsWith(OTHER_PREFIX)) {
    return false;
  }
  return reason.slice(OTHER_PREFIX.length).trim().toLowerCase().startsWith(ABANDONMENT_NOTE.toLowerCase());
}

/** Was die Torschützenliste je Spiel aus dem Spielzustand braucht. */
export interface MatchGoalFacts {
  /** Reine Nichtantritts-Wertung: das Spiel bleibt ganz draußen (@ET-035). */
  forfeit: boolean;
  skipped: boolean;
  /** Tore „ohne Nummer“ je Team-ID. */
  missing: Readonly<Record<string, number>>;
}

const stopsFilling = (override: OverrideRecord): boolean =>
  override.kind === 'forfeit' || (override.kind === 'correction' && isAbandonmentReason(override.reason));

/** Tore „ohne Nummer“ eines Teams; entfallene Tore (`removedGoalIds`) zählen nicht als gebucht. */
export function missingFor(state: MatchState, teamId: string): number {
  const gap = Math.max(0, effectiveScoreFor(state, teamId) - countedScoreFor(state, teamId));
  const { overrides } = state;
  const sinceDirect = overrides.map((override) => override.kind).lastIndexOf('direct') + 1;
  const first = overrides.findIndex((override, index) => index >= sinceDirect && stopsFilling(override));
  if (first < 0) {
    return gap;
  }
  // Stand davor minus damals gebuchte Tore = Überschreibung davor minus deren Schnappschuss.
  const before = first > 0 ? overrides[first - 1] : undefined;
  const earlier = before === undefined || overrides[first].kind === 'forfeit'
    ? 0
    : Math.max(0, (before.scores[teamId] ?? 0) - (before.snapshot[teamId] ?? 0) + removedCount(state, teamId, first));
  return stopsFilling(overrides[overrides.length - 1]) ? earlier : Math.min(earlier, gap);
}

/** Wie viele Tore des Teams nach den ersten `count` Überschreibungen entfallen sind. */
function removedCount(state: MatchState, teamId: string, count: number): number {
  const removed = removedGoalIds(state, count);
  return state.goals.filter((goal) => goal.scoringTeamId === teamId && removed.has(goal.id.toLowerCase())).length;
}

export function goalFactsFor(state: MatchState, ctx: Pick<MatchContext, 'teamAId' | 'teamBId'>): MatchGoalFacts {
  const finished = state.status === 'finished';
  return {
    forfeit: state.decidedBy === 'forfeit',
    skipped: state.status === 'skipped',
    missing: {
      [ctx.teamAId]: finished ? missingFor(state, ctx.teamAId) : 0,
      [ctx.teamBId]: finished ? missingFor(state, ctx.teamBId) : 0,
    },
  };
}
