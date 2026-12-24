/**
 * REOPEN -- Wiedereröffnen (Turnierleitung, ohne Frist) bzw. „Spiel fortsetzen“ (Helfer, ZA-3).
 *
 * Reihenfolge (verbindlich, auch für den SQL-Zwilling match_engine.apply_effect):
 * 1. Ruling B-U11: nach einem gültigen Strafstoßschießen nie (INVALID_TRANSITION `SHOOTOUT_FINISHED`, für alle). Hat eine
 *    Korrektur das Schießen abgelöst (@EK-053, `shootoutCounts`), gilt die Sperre nicht (@SL-075); das Wiedereröffnen
 *    räumt das alte Schießen dann aus dem Zustand (Schüsse stehen schon in `retracted`).
 * 2. Helfer (@SL-074/@SL-075, @AP-015, @HE-042), sonst FORBIDDEN_ACTOR mit Grund:
 *    a. Das Spiel wurde angepfiffen und durch einen Abpfiff beendet: Spielende-Prüfung (`baseDecidedBy` und
 *       `finishedAt` gesetzt, Regeln da; kein Direkteintrag) -> sonst `NOT_ENDED_BY_CLOCK` (Name bleibt, steht in
 *       Antworten und Fixtures). Ab Fortsetzen PR-5 zählt der Abpfiff von Hand wie der Ablauf der Spielzeit (@AP-015, 04.12.);
 *    b. kein „einmal“ mehr: das Spiel lässt sich nach jedem Ende wieder fortsetzen (@AP-015, 04.12.; `ALREADY_CONTINUED`
 *       wird nicht mehr vergeben);
 *    c. `at − finishedAt ≤ 30 000` (30 Sekunden Tippzeit am Gerät, Frage 3 Weg a) -> `CONTINUE_WINDOW_EXPIRED`.
 * 3. A-25n (@W2A-026, R-GA4-4): ist die letzte Überschreibung eine Nichtantritt-Wertung, nimmt REOPEN sie zurück --
 *    Spiel wieder `scheduled`, Wertung vom Stapel, kein Abpfiff, Uhr unverändert (nie angepfiffen: eine Wertung entsteht
 *    nur aus `scheduled`). Helfer scheitern vorher an 2a (eine Wertung hat keine Spielende-Prüfung).
 * 4. Wirkung sonst: `running`, Uhr läuft ab `clockMs` (Restzeit, die das Gerät gestellt hat) bzw. weiter. Endete das Spiel durch ein Golden Goal
 *    (`baseDecidedBy = 'goldenGoal'`), nimmt das Fortsetzen das beendende Tor zurück (@SL-279, Befund C-GOLDEN-GOAL-RUECKNAHME): der Stand sinkt um das
 *    Tor, das Tor steht in `retracted`, `lastScoreEventId` ist das REOPEN; die Uhr stand seit dem Tor und läuft mit der Restzeit von vorher weiter.
 *    Die Frist (2c) misst ab `finishedAt`, beim Golden Goal die Zeit des Tors -- ein Golden Goal zählt wie ein Abpfiff (@SL-082, @SL-279).
 * Den Zielzustand setzt diese Wirkung selbst (Übergangszeile `finished → @reopen`).
 */
import { ERROR_CODES, type EngineEvent, type ErrorCode, type MatchState } from '../types';
import { resumeClock } from './clock';
import { reverseGoal } from './records';
import { shootoutCounts } from '../shootoutStatus';

/** „Spiel fortsetzen“ höchstens 30 Sekunden nach dem Abpfiff, gemessen am Moment des Tippens (@SL-075, @SL-147, @AP-015). */
export const CONTINUE_WINDOW_MS = 30_000;

/**
 * Ankunftsfenster am Server (`append_match_events`, `c_continue_window_ms`; @SL-147 Z. 1/2, Frage 3 Weg a): ein Fortsetzen, das
 * später als das als Tippzeit am Gerät gestempelt ankommt, aber höchstens so lange nach dem Abpfiff, wird noch angenommen; danach
 * legt der Server es in die Klärungsliste (`CONTINUE_LATE`), über die Toleranz hinaus lehnt er es ab. Die Rechenfunktion
 * (`CONTINUE_WINDOW_MS`, 30 s) prüft dagegen die Tippzeit.
 */
export const CONTINUE_ARRIVAL_WINDOW_MS = 120_000;

/**
 * Fixrunde 1 (W1): Toleranz für das Nachsenden ohne Netz, wenn der Server die Fristen
 * (Spielregel „Fortsetzen“ 30 s Tippzeit, am Server mit dieser Toleranz gemessen; Anpfiff zurücknehmen 30 s) zusätzlich an SEINER Uhr misst
 * (`append_match_events`, Konstante `c_server_clock_tolerance_ms`). Die Rechenfunktion selbst
 * kennt keine Serverzeit -- diese Prüfung gilt nur am Server.
 */
export const SERVER_CLOCK_TOLERANCE_MS = 600_000;

export type ContinueBlockReason = 'NOT_ENDED_BY_CLOCK' | 'ALREADY_CONTINUED' | 'CONTINUE_WINDOW_EXPIRED';

export type ReopenOutcome =
  | { status: 'ok'; state: MatchState }
  | { status: 'rejected'; code: ErrorCode; detail: { reason: 'SHOOTOUT_FINISHED' | ContinueBlockReason } };

/** Zahl der angenommenen REOPEN im Log (Grundlage für `undo.reopensBeforeStart`, SQL zählt dieselben Einträge). */
export function acceptedReopenCount(state: MatchState): number {
  return Object.values(state.accepted).filter((accepted) => accepted.type === 'REOPEN').length;
}

function helperContinueBlock(state: MatchState, at: number): ContinueBlockReason | null {
  if (state.baseDecidedBy === null || state.finishedAt === null || state.rules === null) {
    return 'NOT_ENDED_BY_CLOCK';
  }
  if (at - state.finishedAt > CONTINUE_WINDOW_MS) {
    return 'CONTINUE_WINDOW_EXPIRED';
  }
  return null;
}

/**
 * R-LT2 (Plan Cockpit Scheibe 3, LT-6): warum ein Helfer das Spiel zum Zeitpunkt `at` NICHT fortsetzen dürfte -- dieselben
 * Gründe und dieselbe Reihenfolge wie `applyReopen` (Strafstoßschießen, dann 2a–2c); `null` = „Spiel fortsetzen“ ginge.
 * Das Cockpit bietet die Taste nur bei `null` an (@SL-074, @SL-075, @SL-146); die Frist von 30 Sekunden kommt dort aus der
 * Quittung. Ein Eintrag der Status-Prüfung (Spiel beendet?) gehört nicht hierher -- das prüft der Übergang.
 */
export function continueBlockReason(state: MatchState, at: number): ContinueBlockReason | 'SHOOTOUT_FINISHED' | null {
  if (shootoutCounts(state)) {
    return 'SHOOTOUT_FINISHED';
  }
  return helperContinueBlock(state, at);
}

/**
 * @SL-279: das beendende Tor eines Golden Goals zurücknehmen -- das letzte noch nicht zurückgenommene Tor (es hat das Spiel beendet; danach nimmt die
 * Rechenfunktion kein Tor mehr an). SQL-Zwilling: `match_engine.apply_effect`, Zweig REOPEN.
 */
function takeBackEndingGoal(state: MatchState, event: EngineEvent): MatchState {
  if (state.baseDecidedBy !== 'goldenGoal') {
    return state;
  }
  const goal = [...state.goals].reverse().find((candidate) => !state.retracted.includes(candidate.id));
  if (!goal) {
    return state;
  }
  return { ...reverseGoal(state, goal.id), retracted: [...state.retracted, goal.id], lastScoreEventId: event.id };
}

/**
 * Ein abgelöstes Strafstoßschießen verlassen: zurück in die Phase davor, ohne alte Schüsse, damit ein neues Schießen bei null
 * beginnt. SQL-Zwilling: `match_engine.apply_effect`, Zweig REOPEN.
 */
function leaveSupersededShootout(state: MatchState): MatchState {
  if (state.phase !== 'shootout') {
    return state;
  }
  const scores = Object.fromEntries(Object.entries(state.scores).map(([teamId, value]) => [teamId, { ...value, shootout: 0 }]));
  return {
    ...state,
    phase: state.section > (state.rules?.sections ?? 1) ? 'overtime' : 'regular',
    shootoutKicks: [],
    scores,
    overrides: state.overrides.map((override) => {
      const rest = { ...override };
      delete rest.afterShootout;
      return rest;
    }),
  };
}

export function applyReopen(state: MatchState, event: EngineEvent): ReopenOutcome {
  if (shootoutCounts(state)) {
    return { status: 'rejected', code: ERROR_CODES.INVALID_TRANSITION, detail: { reason: 'SHOOTOUT_FINISHED' } };
  }
  if (event.actor !== 'leitung') {
    const reason = helperContinueBlock(state, event.at);
    if (reason !== null) {
      return { status: 'rejected', code: ERROR_CODES.FORBIDDEN_ACTOR, detail: { reason } };
    }
  }
  if (state.overrides[state.overrides.length - 1]?.kind === 'forfeit') {
    // A-25n (@W2A-026): Wertung zurücknehmen -- der Stand ändert sich (lastScoreEventId wie RETRACT einer Korrektur).
    return {
      status: 'ok',
      state: {
        ...state,
        status: 'scheduled',
        overrides: state.overrides.slice(0, -1),
        finishedAt: null,
        baseDecidedBy: null,
        breakStartedAt: null,
        lastScoreEventId: event.id,
      },
    };
  }
  // Ruling K1: baseDecidedBy zurücksetzen, nicht decidedBy direkt -- eine noch aktive
  // Überschreibung (Korrektur/Direkteintrag) bleibt bestehen und bestimmt weiter decidedBy.
  // C0a (V2): sectionStartMs bleibt, eine Pause ist nach REOPEN nicht offen.
  return {
    status: 'ok',
    state: {
      ...takeBackEndingGoal(leaveSupersededShootout(state), event),
      status: 'running',
      clock: resumeClock(state.clock, event),
      finishedAt: null,
      baseDecidedBy: null,
      breakStartedAt: null,
    },
  };
}
