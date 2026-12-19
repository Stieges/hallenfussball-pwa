/**
 * LiveMatch Mappers - Supabase ↔ LiveMatch Type Conversion
 *
 * Converts between Supabase database rows and LiveMatch frontend types.
 * Used by SupabaseLiveMatchRepository for real-time match state sync.
 */

import type { Tables } from '../../types/supabase';
import type {
  LiveMatch,
  LiveTeamInfo,
  MatchEvent,
  MatchEventType,
  MatchStatus,
  PlayPhase,
  ShootoutKickEntry,
  TournamentPhase,
  TiebreakerMode,
} from '../models/LiveMatch';
import type { TeamLogo, TeamColors } from '../../types/tournament';
import { reduceMatch, type EngineEvent } from '../match';
import { rowToEngineEvent } from '../match/client/catchUp';

// ============================================================================
// TYPE ALIASES
// ============================================================================

type MatchRow = Tables<'matches'>;
type MatchEventRow = Tables<'match_events'>;
type TeamRow = Tables<'teams'>;


// ============================================================================
// STATUS MAPPING
// ============================================================================

// C-NSTART (Sofort-Fix 2026-09-25): 'not_started' verletzt matches_match_status_check
// (erlaubt sind nur scheduled/waiting/running/paused/finished/skipped) — jeder Insert/Update
// mit diesem Wert scheiterte, ein nie geöffnetes Spiel konnte in der Cloud nie angelegt
// werden. NOT_STARTED wird jetzt als 'scheduled' geschrieben; 'not_started' wird beim
// Lesen weiter toleriert (Alt-Zeilen aus der Zeit vor diesem Fix, falls es sie je gab).
const STATUS_TO_FRONTEND: Record<string, MatchStatus> = {
  not_started: 'NOT_STARTED',
  scheduled: 'NOT_STARTED',
  running: 'RUNNING',
  paused: 'PAUSED',
  finished: 'FINISHED',
};

const PHASE_TO_FRONTEND: Record<string, TournamentPhase> = {
  groupStage: 'groupStage',
  roundOf16: 'roundOf16',
  quarterfinal: 'quarterfinal',
  semifinal: 'semifinal',
  final: 'final',
};

// ============================================================================
// TEAM INFO MAPPER
// ============================================================================

/**
 * Maps a TeamRow to LiveTeamInfo
 */
export function mapTeamToLiveTeamInfo(team: TeamRow | null): LiveTeamInfo {
  if (!team) {
    return {
      id: '',
      name: 'TBD',
    };
  }

  const logo: TeamLogo | undefined = team.logo_path
    ? {
        type: 'url',
        value: team.logo_path,
        backgroundColor: team.logo_background_color ?? undefined,
      }
    : undefined;

  const colors: TeamColors | undefined =
    team.color_primary || team.color_secondary
      ? {
          primary: team.color_primary ?? '#333333',
          secondary: team.color_secondary ?? '#ffffff',
        }
      : undefined;

  return {
    id: team.id,
    name: team.name,
    logo,
    colors,
  };
}

// ============================================================================
// EVENT MAPPERS
// ============================================================================

/**
 * Maps a Supabase match_events row to MatchEvent
 */
export function mapMatchEventFromSupabase(row: MatchEventRow): MatchEvent {
  const payload = row.payload as Record<string, unknown> | null;

  return {
    id: row.id,
    matchId: row.match_id,
    timestampSeconds: row.timestamp_seconds,
    type: row.type as MatchEventType,
    payload: {
      team: payload?.team as 'home' | 'away' | undefined,
      delta: payload?.delta as number | undefined,
      playerNumber: payload?.playerNumber as number | undefined,
      assists: payload?.assists as number[] | undefined,
      cardType: payload?.cardType as 'YELLOW' | 'YELLOW_RED' | 'RED' | undefined,
      toStatus: payload?.toStatus as MatchStatus | undefined,
      durationSeconds: payload?.durationSeconds as number | undefined,
      playersIn: payload?.playersIn as number[] | undefined,
      playersOut: payload?.playersOut as number[] | undefined,
    },
    scoreAfter: {
      home: row.score_home,
      away: row.score_away,
    },
  };
}

// ============================================================================
// LIVE MATCH MAPPERS
// ============================================================================

/**
 * Live state stored in JSONB column - fields not in main match row
 */
interface LiveStateJson {
  elapsedSeconds?: number;
  durationSeconds?: number;
  playPhase?: PlayPhase;
  tiebreakerMode?: TiebreakerMode;
  overtimeDurationSeconds?: number;
  overtimeElapsedSeconds?: number;
  awaitingTiebreakerChoice?: boolean;
  refereeName?: string;
}

/**
 * @SL-280: die wirksamen Schüsse des Strafstoßschießens aus den match_events-Zeilen eines Spiels, in Reihenfolge der Erfassung.
 * Der Engine-Log (Zeilen mit `event_format`, ohne Klärungsliste) läuft durch dieselbe Engine wie im Cockpit: zurückgenommene
 * Schüsse und abgelehnte Ereignisse fallen so heraus. Fehlerhafte Zeilen ergeben „keine Schüsse“, nie einen Absturz der Liste.
 */
export function shootoutKicksFromRows(
  rows: readonly MatchEventRow[],
  ctx: { matchId: string; teamAId: string; teamBId: string },
): ShootoutKickEntry[] {
  if (!rows.some((row) => row.type === 'SHOOTOUT_KICK')) {
    return [];
  }
  try {
    const log: EngineEvent[] = rows
      .filter((row) => !row.is_deleted && row.event_format !== null && (row.review_state ?? null) === null)
      .sort((a, b) => a.seq - b.seq)
      .map((row) => rowToEngineEvent({
        ...row,
        payload: typeof row.payload === 'object' && !Array.isArray(row.payload) ? row.payload : {},
      }));
    const state = reduceMatch(log, {
      matchId: ctx.matchId.toLowerCase(),
      teamAId: ctx.teamAId.toLowerCase(),
      teamBId: ctx.teamBId.toLowerCase(),
    }).state;
    return state.shootoutKicks.map((kick) => ({
      id: kick.id,
      teamId: kick.teamId,
      scored: kick.scored,
      ...(kick.shooterNumber !== undefined ? { shooterNumber: kick.shooterNumber } : {}),
    }));
  } catch {
    return [];
  }
}

const withKicks = (kicks: ShootoutKickEntry[]): { shootoutKicks?: ShootoutKickEntry[] } => (kicks.length === 0 ? {} : { shootoutKicks: kicks });

/**
 * Maps Supabase match row + events to LiveMatch
 *
 * @param matchRow - The match row from Supabase
 * @param events - Array of match events
 * @param teamsMap - Map of team ID to TeamRow for lookup
 */
export function mapLiveMatchFromSupabase(
  matchRow: MatchRow,
  events: MatchEventRow[],
  teamsMap: Map<string, TeamRow>
): LiveMatch {
  const homeTeam = teamsMap.get(matchRow.team_a_id ?? '');
  const awayTeam = teamsMap.get(matchRow.team_b_id ?? '');

  // Parse live_state JSONB if present (note: not in generated types yet, so we cast)
  const liveState = (matchRow as MatchRow & { live_state?: LiveStateJson }).live_state;

  // Map status
  // Fallback-Default an C-NSTART angeglichen (Review-Fix Minor 6, Fixrunde 1): 'scheduled'
  // ist der tatsächliche DB-Default für match_status, siehe isMatchActive() unten — beide
  // Literale ('not_started'/'scheduled') sind in STATUS_TO_FRONTEND vorhanden und ergeben
  // dasselbe Ergebnis (NOT_STARTED), das hier war nur uneinheitlich.
  const status = STATUS_TO_FRONTEND[matchRow.match_status ?? 'scheduled'] ?? 'NOT_STARTED';

  // Map tournament phase
  const tournamentPhase = matchRow.phase
    ? (PHASE_TO_FRONTEND[matchRow.phase] ?? undefined)
    : undefined;

  // Sort events by timestamp
  // A-35 (@FU-038): ein Eintrag der Klärungsliste (review_state 'pending') zählt nicht und ist kein Eintrag des Spiels.
  const sortedEvents = [...events]
    .filter((e) => !e.is_deleted && (e.review_state ?? null) === null)
    .sort((a, b) => a.timestamp_seconds - b.timestamp_seconds);

  return {
    // Identity
    id: matchRow.id,
    number: matchRow.match_number ?? 0,
    phaseLabel: matchRow.label ?? matchRow.phase ?? 'Gruppe',
    fieldId: String(matchRow.field),
    scheduledKickoff: matchRow.scheduled_start ?? new Date().toISOString(),
    refereeName: liveState?.refereeName,

    // Optimistic Locking (BUG-002)
    version: matchRow.version ?? 1,

    // Teams
    homeTeam: mapTeamToLiveTeamInfo(homeTeam ?? null),
    awayTeam: mapTeamToLiveTeamInfo(awayTeam ?? null),

    // Scores
    homeScore: matchRow.score_a ?? 0,
    awayScore: matchRow.score_b ?? 0,

    // Status
    status,
    elapsedSeconds: liveState?.elapsedSeconds ?? 0,
    durationSeconds: liveState?.durationSeconds ?? (matchRow.duration_minutes ?? 10) * 60,

    // Timer persistence
    timerStartTime: matchRow.timer_start_time ?? undefined,
    timerPausedAt: matchRow.timer_paused_at ?? undefined,
    timerElapsedSeconds: matchRow.timer_elapsed_seconds ?? undefined,

    // Events
    // @SL-280: ein Schuss des Strafstoßschießens ist kein Eintrag der Spielzeit (kein Tor, keine Karte) -- er steht getrennt in `shootoutKicks`
    events: sortedEvents.filter((e) => e.type !== 'SHOOTOUT_KICK').map(mapMatchEventFromSupabase),
    ...withKicks(shootoutKicksFromRows(events, {
      matchId: matchRow.id,
      teamAId: matchRow.team_a_id ?? '',
      teamBId: matchRow.team_b_id ?? '',
    })),

    // Tournament context
    tournamentPhase,

    // Tiebreaker
    playPhase: liveState?.playPhase,
    tiebreakerMode: liveState?.tiebreakerMode,
    overtimeDurationSeconds: liveState?.overtimeDurationSeconds,
    overtimeElapsedSeconds: liveState?.overtimeElapsedSeconds,
    awaitingTiebreakerChoice: liveState?.awaitingTiebreakerChoice,

    // Tiebreaker scores
    overtimeScoreA: matchRow.overtime_score_a ?? undefined,
    overtimeScoreB: matchRow.overtime_score_b ?? undefined,
    penaltyScoreA: matchRow.penalty_score_a ?? undefined,
    penaltyScoreB: matchRow.penalty_score_b ?? undefined,
  };
}

/**
 * Checks if a match is "active" (has live state).
 * Includes running, paused, AND initialized NOT_STARTED matches
 * that have live_state set (created by initializeMatch but not yet started).
 */
export function isMatchActive(matchRow: MatchRow): boolean {
  // Fallback-Default an C-NSTART angeglichen: 'scheduled' ist der tatsächliche DB-Default
  // für match_status (matches_match_status_check erlaubt 'not_started' gar nicht). Ändert
  // das Ergebnis nicht — 'not_started' wie 'scheduled' sind beides "nicht running/paused",
  // die Unterscheidung "aktiv" fällt unten über live_state.
  const status = matchRow.match_status ?? 'scheduled';
  if (status === 'running' || status === 'paused') { return true; }
  // Include initialized NOT_STARTED matches (have live_state set)
  const liveState = (matchRow as MatchRow & { live_state?: unknown }).live_state;
  return liveState !== null && liveState !== undefined;
}

