/**
 * A-25a (@FU-094, Ruling R-A25a-1), @EK-018/@EK-064: Regel „ein K.-o.-Unentschieden braucht beim Direkteintrag und bei der
 * Korrektur ein Strafstoßergebnis, ein Gruppenspiel darf keins haben“. Die Rechenfunktion prüft nur die Form
 * (payloadValidation.ts); ob ein Spiel K.-o. ist, weiß sie bei einem Direkteintrag ohne Anpfiff nicht.
 * Deshalb prüfen zwei Stellen aus derselben Quelle (`knockout` aus `serverRules`/`server_rules`, also
 * `matches.phase`): der Server in `append_match_events` (SQL-Zwilling, Migration 20261028_003) und
 * das Gerät vor dem Senden. Ablehnung als INVALID_PAYLOAD mit diesem Grund.
 * A-25n (R-A25b-2, Migration 20261110_005): eine Nichtantritt-Wertung (`forfeit`) ist von SHOOTOUT_REQUIRED ausgenommen
 * („beide fehlen“ im K.-o. ist 0:0 ohne Sieger, @TM-062 legt das Weiterkommen später fest).
 */
import { ERROR_CODES, effectiveScoreFor, type MatchContext, type MatchState } from './types';
import type { CommandSpec } from './client/matchCommandTypes';

export type ShootoutRuleViolation = 'SHOOTOUT_REQUIRED' | 'SHOOTOUT_NOT_ALLOWED';

export interface ResultEntryScores {
  scores: Record<string, number>;
  shootout?: Record<string, number>;
  /** A-25n: eine Nichtantritt-Wertung braucht nie ein Strafstoßergebnis (auch „beide fehlen“ im K.-o., 0:0). */
  forfeit?: { absent: 'A' | 'B' | 'both' };
}

export function shootoutRuleViolation(knockout: boolean, payload: ResultEntryScores): ShootoutRuleViolation | null {
  const hasShootout = payload.shootout !== undefined;
  if (!knockout) {
    return hasShootout ? 'SHOOTOUT_NOT_ALLOWED' : null;
  }
  const [first, second] = Object.values(payload.scores);
  return first === second && !hasShootout && payload.forfeit === undefined ? 'SHOOTOUT_REQUIRED' : null;
}

/** A-25a Schritt 3b: Befehl für `MatchCommands.enterResult` -- Regel lokal wie am Server, sonst der Eintrag. */
export type ResultEntryCommand =
  | { ok: true; spec: CommandSpec }
  | { ok: false; code: typeof ERROR_CODES.INVALID_PAYLOAD; detail: { reason: ShootoutRuleViolation } };

export function resultEntryCommand(knockout: boolean, scores: Record<string, number>, shootout?: Record<string, number>): ResultEntryCommand {
  const reason = shootoutRuleViolation(knockout, { scores, shootout });
  if (reason !== null) {
    return { ok: false, code: ERROR_CODES.INVALID_PAYLOAD, detail: { reason } };
  }
  const payload = shootout === undefined ? { scores: { ...scores } } : { scores: { ...scores }, shootout: { ...shootout } };
  return { ok: true, spec: { type: 'RESULT_ENTRY', teamId: null, payload } };
}

/**
 * R9: steht das Spiel 0:0, weil beide nicht angetreten sind (Wertung, ggf. danach ohne Standänderung korrigiert), verlangt
 * die Korrektur auf 0:0 kein Strafstoßergebnis -- wie der Eintrag der Wertung selbst (A-25n). SQL-Zwilling: Block e3 in
 * `append_match_events`.
 */
export function doubleForfeitStands(state: MatchState, ctx: MatchContext): boolean {
  const entered = [...state.overrides].reverse().find((override) => override.kind !== 'correction');
  return entered?.kind === 'forfeit' && entered.absent === 'both'
    && effectiveScoreFor(state, ctx.teamAId) === 0 && effectiveScoreFor(state, ctx.teamBId) === 0;
}

/** @EK-018/@EK-064: Befehl für `MatchCommands.correct` -- Regel lokal wie am Server, sonst die Korrektur. */
export function correctionCommand(
  knockout: boolean,
  scores: Record<string, number>,
  reason: string,
  basedOn: string | null,
  shootout?: Record<string, number>,
  doubleForfeit = false,
  removedGoals: readonly string[] = [],
): ResultEntryCommand {
  const goalless = Object.values(scores).every((value) => value === 0);
  const violation = shootoutRuleViolation(knockout, { scores, shootout, ...(doubleForfeit && goalless ? { forfeit: { absent: 'both' as const } } : {}) });
  if (violation !== null) {
    return { ok: false, code: ERROR_CODES.INVALID_PAYLOAD, detail: { reason: violation } };
  }
  // hf-9ld9 (@EK-011): die vollständige Menge der nicht zählenden Tore; leer = kein Feld.
  const payload = {
    scores: { ...scores }, reason, basedOn,
    ...(shootout === undefined ? {} : { shootout: { ...shootout } }),
    ...(removedGoals.length === 0 ? {} : { removedGoals: removedGoals.map((id) => id.toLowerCase()) }),
  };
  return { ok: true, spec: { type: 'CORRECTION', teamId: null, payload } };
}

/**
 * B-12 (@W2A-022, @W2A-024): Befehl „nicht angetreten“ -- ein Ergebniseintrag mit `forfeit.absent`. Die Tore je Seite
 * (`result`, aus `forfeitResultFor`: Einstellung des Turniers, bei „beide“ 0:0) werden den Team-IDs des Spiels zugeordnet.
 * Nie mit Strafstoßergebnis, auch im K.-o. nicht (A-25n).
 */
export function forfeitEntrySpec(ctx: { teamAId: string; teamBId: string }, absent: 'A' | 'B' | 'both', result: { a: number; b: number }): CommandSpec {
  return {
    type: 'RESULT_ENTRY',
    teamId: null,
    payload: { scores: { [ctx.teamAId]: result.a, [ctx.teamBId]: result.b }, forfeit: { absent } },
  };
}
