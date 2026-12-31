/**
 * teamHelpers.ts - Helper functions for TOUR-EDIT-TEAMS
 *
 * Provides utilities for:
 * - Counting matches with/without results per team
 * - Safe team deletion with result preservation
 * - Team renaming with cascading updates
 */

import { Match, Team, Tournament, RefereeConfig } from '../types/tournament';
import { releaseTeamReferee, renumberTeamReferees } from './teamRefereeRenumber';
import { matchInvolvesTeam } from '../core/models/matchSlot';

/**
 * Check if a match has a result (score entered)
 */
export function matchHasResult(match: Match): boolean {
  return (
    match.scoreA !== undefined &&
    match.scoreB !== undefined
  );
}

/**
 * „Spiel mit Ereignissen" (@W5-009): Ergebnis (auch halb), Laufzeit-Events oder Status ungleich geplant.
 * Ein geschütztes Spiel bleibt beim Entfernen eines Teams und bei der Neuplanung erhalten.
 */
export function matchHasEvents(match: Match): boolean {
  return (
    match.scoreA !== undefined ||
    match.scoreB !== undefined ||
    matchHasResult(match) ||
    (match.events?.length ?? 0) > 0 ||
    (match.matchStatus !== undefined && match.matchStatus !== 'scheduled')
  );
}

/**
 * Get all matches involving a specific team
 */
export function getTeamMatches(matches: Match[], teamId: string): Match[] {
  return matches.filter(m => matchInvolvesTeam(m, teamId));
}

/**
 * Analyze a team's match statistics
 */
export interface TeamMatchAnalysis {
  teamId: string;
  teamName: string;
  totalMatches: number;
  matchesWithResults: number;
  matchesWithoutResults: number;
  matchesWithResultsIds: string[];
  matchesWithoutResultsIds: string[];
  /** @W5-009: geschützt = matchHasEvents (Ergebnis auch halb, Ereignisse oder Status ungleich geplant). */
  matchesProtected: number;
  matchesProtectedIds: string[];
  matchesUnprotected: number;
  matchesUnprotectedIds: string[];
}

export function analyzeTeamMatches(
  team: Team,
  matches: Match[]
): TeamMatchAnalysis {
  const teamMatches = getTeamMatches(matches, team.id);

  const withResults = teamMatches.filter(matchHasResult);
  const withoutResults = teamMatches.filter(m => !matchHasResult(m));
  const protectedMatches = teamMatches.filter(matchHasEvents);
  const unprotectedMatches = teamMatches.filter(m => !matchHasEvents(m));

  return {
    teamId: team.id,
    teamName: team.name,
    totalMatches: teamMatches.length,
    matchesWithResults: withResults.length,
    matchesWithoutResults: withoutResults.length,
    matchesWithResultsIds: withResults.map(m => m.id),
    matchesWithoutResultsIds: withoutResults.map(m => m.id),
    matchesProtected: protectedMatches.length,
    matchesProtectedIds: protectedMatches.map(m => m.id),
    matchesUnprotected: unprotectedMatches.length,
    matchesUnprotectedIds: unprotectedMatches.map(m => m.id),
  };
}

/** @ET-073: Stand der Finalrunden-Spiele eines Teams, das deshalb nicht entfernt werden darf. */
export type FinalRoundRemovalBlock = 'open' | 'running' | 'done';

/** @ET-073/@ET-074: gesperrt ist, wer auf einer Seite eines Spiels der Finalrunde steht (Platzhalter sperren niemanden). */
export function finalRoundRemovalBlock(matches: readonly Match[], teamId: string): FinalRoundRemovalBlock | null {
  const own = matches.filter((m) => m.isFinal === true && matchInvolvesTeam(m, teamId));
  if (own.length === 0) {
    return null;
  }
  if (own.some((m) => m.matchStatus === 'running' || m.matchStatus === 'paused')) {
    return 'running';
  }
  const isDone = (m: Match) => m.matchStatus === 'finished' || m.matchStatus === 'skipped'
    || (m.matchStatus === undefined && matchHasResult(m));
  return own.every(isDone) ? 'done' : 'open';
}

/**
 * Result of a team deletion operation
 */
export interface TeamDeletionResult {
  success: boolean;
  team: Team;
  /** @ET-073: gesetzt, wenn nichts entfernt wurde, weil das Team in der Finalrunde steht. */
  blocked: FinalRoundRemovalBlock | null;

  // Stats
  matchesRemoved: number;
  matchesPreserved: number;

  // Updated data
  updatedTeams: Team[];
  updatedMatches: Match[];
  /** @W3-057: Wahlen von Hand, nach dem Entfernen oder Löschen nachgezogen. */
  updatedRefereeConfig?: RefereeConfig;

  // For undo capability
  removedMatchIds: string[];
}

/**
 * Delete a team with intelligent handling of matches with/without results
 *
 * Rules:
 * - Matches WITHOUT results: Remove from schedule completely
 * - Matches WITH results: Keep in schedule, mark team as removed
 * - @ET-073: a team in the final round is not removed at all
 */
export function deleteTeamSafely(
  tournament: Pick<Tournament, 'teams' | 'matches' | 'refereeConfig'>,
  teamId: string
): TeamDeletionResult {
  const team = tournament.teams.find(t => t.id === teamId);

  if (!team) {
    throw new Error(`Team with ID ${teamId} not found`);
  }

  const blocked = finalRoundRemovalBlock(tournament.matches, teamId);
  if (blocked) {
    return {
      success: false,
      team,
      blocked,
      matchesRemoved: 0,
      matchesPreserved: 0,
      updatedTeams: tournament.teams,
      updatedMatches: tournament.matches,
      updatedRefereeConfig: tournament.refereeConfig,
      removedMatchIds: [],
    };
  }

  // @W5-009: dieselbe Aufteilung wie die Warnung im Dialog (analyzeTeamMatches, matchHasEvents).
  const analysis = analyzeTeamMatches(team, tournament.matches);
  const protectedIds = analysis.matchesProtectedIds;
  const unprotectedIds = analysis.matchesUnprotectedIds;

  // If team has protected matches, mark as removed instead of deleting
  if (protectedIds.length > 0) {
    // Mark team as removed
    const updatedTeams = tournament.teams.map(t =>
      t.id === teamId
        ? { ...t, isRemoved: true, removedAt: new Date().toISOString() }
        : t
    );

    // Remove only unprotected matches; @W3-057: das entfernte Team pfeift kein offenes Spiel mehr
    const referees = releaseTeamReferee(
      tournament.matches.filter(m => !unprotectedIds.includes(m.id)),
      tournament.refereeConfig,
      tournament.teams.findIndex(t => t.id === teamId),
    );

    return {
      success: true,
      team,
      blocked: null,
      matchesRemoved: unprotectedIds.length,
      matchesPreserved: protectedIds.length,
      updatedTeams,
      updatedMatches: referees.matches,
      updatedRefereeConfig: referees.refereeConfig,
      removedMatchIds: unprotectedIds,
    };
  }

  // Team has NO protected matches - fully delete
  const updatedTeams = tournament.teams.filter(t => t.id !== teamId);
  const referees = renumberTeamReferees(
    tournament.matches.filter(m => !matchInvolvesTeam(m, teamId)),
    tournament.refereeConfig,
    tournament.teams.findIndex(t => t.id === teamId),
  );

  return {
    success: true,
    team,
    blocked: null,
    matchesRemoved: unprotectedIds.length,
    matchesPreserved: 0,
    updatedTeams,
    updatedMatches: referees.matches,
    updatedRefereeConfig: referees.refereeConfig,
    removedMatchIds: unprotectedIds,
  };
}

/** Übersetzungsfunktion für die Lösch-Warnung (i18next-kompatibel, Plural über `count`). */
export type TranslateFn = (key: string, values?: Record<string, string | number>) => string;

/**
 * Text der Rückfrage vor dem Entfernen (@ET-076; tournament.json, teams.deleteDialog, Plural `_one`/`_other`): ein Absatz,
 * nur die zutreffenden Sätze. Die Aufteilung folgt deleteTeamSafely: hat das Team Spiele mit Ereignissen, bleiben diese
 * und das Team lässt sich wiederherstellen; sonst wird es ganz gelöscht.
 */
export function getTeamDeletionWarning(analysis: TeamMatchAnalysis, t: TranslateFn): string {
  const name = analysis.teamName;
  const kept = analysis.matchesProtected;
  const open = analysis.matchesUnprotected;
  const sentences: string[] = [];

  if (kept > 0) {
    sentences.push(t('teams.deleteDialog.kept', { count: kept }));
  }
  if (open > 0) {
    sentences.push(t('teams.deleteDialog.removed', { count: open }));
  }
  if (kept === 0) {
    sentences.push(t('teams.deleteDialog.gone', { name }));
  } else if (open > 0) {
    sentences.push(t('teams.deleteDialog.notBack', { name, count: open }));
  }
  return sentences.join(' ');
}

/**
 * Result of a team rename operation
 */
export interface TeamRenameResult {
  success: boolean;
  oldName: string;
  newName: string;
  affectedMatches: number;
  updatedTeams: Team[];
}

/**
 * Rename a team - updates the team in the teams array
 * Match references use team IDs, so they don't need updating
 */
export function renameTeam(
  tournament: Tournament,
  teamId: string,
  newName: string
): TeamRenameResult {
  const team = tournament.teams.find(t => t.id === teamId);

  if (!team) {
    throw new Error(`Team with ID ${teamId} not found`);
  }

  const oldName = team.name;

  // Check if name is actually changing
  if (oldName === newName) {
    return {
      success: true,
      oldName,
      newName,
      affectedMatches: 0,
      updatedTeams: tournament.teams,
    };
  }

  // Check for duplicate names
  const isDuplicate = tournament.teams.some(
    t => t.id !== teamId && t.name.toLowerCase() === newName.toLowerCase()
  );

  if (isDuplicate) {
    throw new Error(`Ein Team mit dem Namen "${newName}" existiert bereits.`);
  }

  // Update team name
  const updatedTeams = tournament.teams.map(t =>
    t.id === teamId ? { ...t, name: newName } : t
  );

  // Count affected matches (for warning display)
  const affectedMatches = getTeamMatches(tournament.matches, teamId)
    .filter(matchHasResult).length;

  return {
    success: true,
    oldName,
    newName,
    affectedMatches,
    updatedTeams,
  };
}

/**
 * Get active (non-removed) teams
 */
export function getActiveTeams(teams: Team[]): Team[] {
  return teams.filter(t => !t.isRemoved);
}

/**
 * Get removed teams
 */
export function getRemovedTeams(teams: Team[]): Team[] {
  return teams.filter(t => t.isRemoved);
}

/**
 * Check if tournament has any results
 */
export function tournamentHasResults(matches: Match[]): boolean {
  return matches.some(matchHasResult);
}

/**
 * Count total matches with results
 */
export function countMatchesWithResults(matches: Match[]): number {
  return matches.filter(matchHasResult).length;
}

/**
 * Team object with minimal properties for display components
 */
export interface TeamForDisplay {
  id: string;
  name: string;
  logo?: Team['logo'];
  colors?: Team['colors'];
}

/**
 * Find a team by ID and return display-ready team object with logo and colors
 * Falls back to a basic team object if not found
 */
export function getTeamForDisplay(
  teams: Team[] | undefined,
  teamId: string,
  fallbackName: string
): TeamForDisplay {
  const team = teams?.find(t => t.id === teamId);

  if (team) {
    return {
      id: team.id,
      name: team.name,
      logo: team.logo,
      colors: team.colors,
    };
  }

  // Fallback: Create basic team object with the provided name
  return {
    id: teamId,
    name: fallbackName,
  };
}
