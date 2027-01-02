/**
 * LiveMatch Model
 * 
 * Represents the runtime state of a match during live execution.
 * This is separate from the persisted Match in tournament.matches[].
 */

import { TeamLogo, TeamColors, CardType } from '../../types/tournament';
import type { MinutenRegeln } from '../match/spielminute';

// ============================================================================
// STATUS TYPES
// ============================================================================

/**
 * Live execution status of a match (NOT_STARTED → RUNNING → PAUSED → FINISHED).
 * Note: This is different from tournament.ts MatchStatus ('scheduled'|'waiting'|'running'|'paused'|'finished'|'skipped')
 * which tracks the scheduling/persistence status.
 */
export type MatchStatus = 'NOT_STARTED' | 'RUNNING' | 'PAUSED' | 'FINISHED';

/** Alias for clarity when both MatchStatus types are in scope */
export type LiveExecutionStatus = MatchStatus;

export type PlayPhase = 'regular' | 'overtime' | 'goldenGoal' | 'penalty';

export type TournamentPhase = 'groupStage' | 'roundOf16' | 'quarterfinal' | 'semifinal' | 'final';

export type TiebreakerMode = 'shootout' | 'overtime-then-shootout' | 'goldenGoal';

// ============================================================================
// EVENT TYPES
// ============================================================================

export type MatchEventType =
    | 'GOAL'
    | 'YELLOW_CARD'
    | 'RED_CARD'
    | 'SUBSTITUTION'
    | 'FOUL'
    | 'STATUS_CHANGE'
    | 'TIME_PENALTY'
    | 'RESULT_EDIT';

export interface MatchEvent {
    id: string;
    matchId: string;
    timestampSeconds: number;
    type: MatchEventType;
    payload: {
        team?: 'home' | 'away';
        delta?: number;
        playerNumber?: number;
        assists?: number[];
        cardType?: CardType;
        toStatus?: MatchStatus;
        durationSeconds?: number;
        playersIn?: number[];
        playersOut?: number[];
    };
    scoreAfter: {
        home: number;
        away: number;
    };
}

// ============================================================================
// TEAM INFO (Runtime)
// ============================================================================

export interface LiveTeamInfo {
    id: string;
    name: string;
    logo?: TeamLogo;
    colors?: TeamColors;
}

// ============================================================================
// LIVE MATCH
// ============================================================================

export interface LiveMatch {
    // Identity
    id: string;
    number: number;
    phaseLabel: string;
    fieldId: string;
    scheduledKickoff: string; // ISO string
    refereeName?: string;
    refereeTeamName?: string;

    // Optimistic Locking (BUG-002)
    version: number;

    // Teams
    homeTeam: LiveTeamInfo;
    awayTeam: LiveTeamInfo;

    // Scores
    homeScore: number;
    awayScore: number;

    // Status
    status: MatchStatus;
    elapsedSeconds: number;
    durationSeconds: number;

    // Timer Persistence (DEF-005)
    timerStartTime?: string;      // ISO timestamp when timer was started
    timerPausedAt?: string;       // ISO timestamp when timer was paused
    timerElapsedSeconds?: number; // Elapsed seconds before current run

    // Events
    events: MatchEvent[];
    /**
     * C3b-1 (G6): zurueckgenommene Eintraege eines Engine-Spiels -- NUR fuer die Protokoll-Anzeige
     * (EventLog, Sidebar, EventLogBottomSheet). `events` bleibt ohne Zurueckgenommenes.
     */
    retractedEvents?: MatchEvent[];
    /**
     * @SL-280: Schüsse des Strafstoßschießens in Reihenfolge der Erfassung (ohne zurückgenommene) – NUR für die Ereignisliste.
     * Bewusst getrennt von `events`: ein Schuss ist kein Tor, keine Karte, kein Foul der Spielzeit und zählt dort nirgends.
     */
    shootoutKicks?: ShootoutKickEntry[];

    /**
     * Abschnitte und reguläre Spielzeit laut Spielregeln (erst nach dem Anpfiff bekannt): Der Spielverlauf rechnet damit
     * die Spielminute am Abschnittsende genau und erkennt Ereignisse der Verlängerung (@AE-021, @AE-022, @AE-023).
     */
    minutenRegeln?: MinutenRegeln;

    // Tournament Context
    tournamentPhase?: TournamentPhase;

    /**
     * Ob diese Spielphase laut Sport-Konfiguration mit einem Unentschieden enden darf
     * (rules.canDrawInGroupPhase / rules.canDrawInFinals, aufgelöst bei initializeMatch).
     * `undefined` bei älteren/mock-erzeugten Matches wird von needsTiebreaker() wie das
     * bisherige Default behandelt (Gruppenphase: Unentschieden erlaubt; Finale: über
     * tiebreakerMode gesteuert) — siehe die Entscheidungsregel in `core/match/tiebreakDecision.ts`.
     */
    canEndInDraw?: boolean;

    /**
     * Dauer einer Zeitstrafe in Sekunden — Schnitt der Spielregel beim Anpfiff
     * (startMatch, @W2A-029). Vor dem Anpfiff nur Vorbelegung aus initializeMatch;
     * ein laufendes Spiel rechnet weiter mit diesem Stand, auch wenn die
     * Turnierleitung die Regel danach ändert.
     */
    timePenaltyDurationSeconds?: number;

    // Tiebreaker
    playPhase?: PlayPhase;
    tiebreakerMode?: TiebreakerMode;
    overtimeDurationSeconds?: number;
    overtimeElapsedSeconds?: number;
    awaitingTiebreakerChoice?: boolean;

    // Tiebreaker Scores
    overtimeScoreA?: number;
    overtimeScoreB?: number;
    penaltyScoreA?: number;
    penaltyScoreB?: number;
}

// ============================================================================
// FINISH RESULT
// ============================================================================

export interface FinishResult {
    success: boolean;
    needsTiebreaker: boolean;
    decidedBy: 'regular' | 'overtime' | 'goldenGoal' | 'penalty';
}

/** @SL-280: ein Schuss des Strafstoßschießens für die Ereignisliste. */
export interface ShootoutKickEntry {
  id: string;
  teamId: string;
  scored: boolean;
  shooterNumber?: number;
  /** @EK-053: das Schießen ist durch eine Korrektur abgelöst; der Schuss zählt nicht und steht als zurückgenommen. */
  retracted?: true;
}
