/**
 * Referee Assignment System
 *
 * Handles automatic and manual assignment of referees to matches
 * Supports two modes:
 * - Organizer provides referees (SR1, SR2, SR3...)
 * - Teams provide referees (team referees after their own match)
 */

import { Match, RefereeConfig, Team } from '../../types/tournament';
import { matchSideTeamId, matchInvolvesTeam, type MatchSides } from '../models/matchSlot';

// Generic match interface that works with both Match and ScheduledMatch
// Die Seiten kommen aus den Slots (Team-ID), nie aus Namen (A-03).
interface MatchLike extends MatchSides {
  id: string;
  field: number;
  slot?: number;
  referee?: number;
  /** nur an geplanten Spielen; ohne sie zählt der gleiche Slot als gleichzeitig */
  startTime?: Date;
  endTime?: Date;
}

/** Laufen beide Spiele zur selben Zeit? */
const sameTime = (a: MatchLike, b: MatchLike): boolean =>
  a.startTime && a.endTime && b.startTime && b.endTime
    ? a.startTime < b.endTime && b.startTime < a.endTime
    : a.slot !== undefined && a.slot === b.slot;

interface MatchWithMetadata extends MatchLike {
  matchIndex: number;
  timeSlot: number; // Sortierbare Zeiteinheit für Aufeinanderfolge-Checks
}

/**
 * Assigns referees to all matches based on the tournament configuration
 * Works with both Match and ScheduledMatch types
 */
export function assignReferees<T extends MatchLike>(
  matches: T[],
  teams: Team[],
  config: RefereeConfig
): T[] {
  if (config.mode === 'none') {
    return matches;
  }

  // Apply manual assignments first
  const matchesWithManual = applyManualAssignments(matches, config);

  if (config.mode === 'organizer') {
    return assignOrganizerReferees(matchesWithManual, config);
  }
  // config.mode === 'teams' at this point (only remaining option)
  return assignTeamReferees(matchesWithManual, teams);
}

/**
 * Apply manual referee assignments
 */
function applyManualAssignments<T extends MatchLike>(matches: T[], config: RefereeConfig): T[] {
  const manualAssignments = config.manualAssignments;
  if (!manualAssignments) {
    return matches;
  }

  return matches.map(match => {
    if (match.id in manualAssignments) {
      return { ...match, referee: manualAssignments[match.id] };
    }
    return match;
  });
}

/**
 * Organizer Mode: Fair distribution of referees
 *
 * Algorithm:
 * 1. Group matches by time slots (to detect consecutive matches)
 * 2. Assign referees round-robin style
 * 3. Respect maxConsecutiveMatches constraint
 * 4. Balance total matches per referee
 */
function assignOrganizerReferees<T extends MatchLike>(matches: T[], config: RefereeConfig): T[] {
  const numberOfReferees = config.numberOfReferees ?? 2;
  const maxConsecutive = config.maxConsecutiveMatches ?? 1;

  // @W3-036: Hand-Zuteilungen zählen als belegt, in der Belastung und bei den Pausen. Ohne Handwahl ändert sich nichts.
  const isHand = (m: T): boolean => m.referee !== undefined && config.manualAssignments?.[m.id] !== undefined;

  // Create metadata for matches (with index and time slot); Hand-Spiele zählen beim Index mit (Ersatz für Slot 0)
  const matchesWithMeta: MatchWithMetadata[] = matches.filter(m => m.referee === undefined || isHand(m)).map((match, index) => ({
    ...match,
    matchIndex: index,
    // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing -- Slot 0 is valid first slot, use index as fallback only for undefined
    timeSlot: match.slot || index, // Use slot for time-based ordering
  }));

  // Sort by time slot
  matchesWithMeta.sort((a, b) => a.timeSlot - b.timeSlot);

  const handIds = new Set(matches.filter(isHand).map(m => m.id));
  const handMatches = matchesWithMeta.filter(m => handIds.has(m.id));

  // Track referee assignments
  const refereeWorkload: number[] = new Array<number>(numberOfReferees).fill(0);
  const refereeLastSlots: number[] = new Array<number>(numberOfReferees).fill(-100); // Last time slot each referee worked
  const assignments = new Map<string, number>();
  const busy: Array<{ match: MatchWithMetadata; referee: number }> = [];
  for (const match of handMatches) {
    const referee = match.referee ?? 0;
    if (referee >= 1 && referee <= numberOfReferees) {
      refereeWorkload[referee - 1]++;
      busy.push({ match, referee });
    }
  }

  // Assign referees
  for (const match of matchesWithMeta) {
    if (handIds.has(match.id)) {
      if (match.referee !== undefined) {
        refereeLastSlots[match.referee - 1] = match.timeSlot;
      }
      continue;
    }

    // Try referees in order of least workload
    const sortedRefs = Array.from({ length: numberOfReferees }, (_, i) => i + 1)
      .sort((a, b) => {
        // Primary: least workload
        if (refereeWorkload[a - 1] !== refereeWorkload[b - 1]) {
          return refereeWorkload[a - 1] - refereeWorkload[b - 1];
        }
        // Secondary: longest rest
        return refereeLastSlots[a - 1] - refereeLastSlots[b - 1];
      });

    // Neben einer Handwahl: wer zur selben Zeit schon pfeift, scheidet aus, solange ein anderer frei ist
    const free = handMatches.length === 0
      ? sortedRefs
      : sortedRefs.filter(ref => !busy.some(b => b.referee === ref && sameTime(b.match, match)));
    const candidates = free.length > 0 ? free : sortedRefs;

    // Check if this referee can work (respecting maxConsecutive constraint)
    // If maxConsecutive = 1, referee needs at least 1 slot break
    // If maxConsecutive = 2, referee can work 2 consecutive slots before needing break
    // Die Pause gilt auch vor einem späteren Spiel, das von Hand vergeben ist.
    const rested = (ref: number): boolean =>
      match.timeSlot - refereeLastSlots[ref - 1] >= maxConsecutive &&
      !handMatches.some(h => h.referee === ref && h.timeSlot > match.timeSlot && h.timeSlot - match.timeSlot < maxConsecutive);

    // Fallback: all violated maxConsecutive -> referee with least workload / longest rest
    const assignedRef = candidates.find(rested) ?? candidates[0];
    refereeWorkload[assignedRef - 1]++;
    refereeLastSlots[assignedRef - 1] = match.timeSlot;
    assignments.set(match.id, assignedRef);
    busy.push({ match, referee: assignedRef });
  }

  // Apply assignments
  const result = matches.map(match => {
    if (match.referee !== undefined) {
      return match; // Keep manual assignments
    }
    const assignedRef = assignments.get(match.id);
    if (assignedRef !== undefined) {
      return { ...match, referee: assignedRef };
    }
    return match;
  });

  return result;
}

/**
 * Teams Mode: Teams referee after their own match
 *
 * Algorithm:
 * 1. After team plays, they referee the next match on the same field
 * 2. Map team IDs to team numbers (1, 2, 3...)
 * 3. Assign team number as referee number
 */
function assignTeamReferees<T extends MatchLike>(matches: T[], teams: Team[]): T[] {
  // Team-ID (nicht Name) -> Team-Nummer (Position in der Teamliste, 1, 2, 3...)
  const teamToNumber = new Map<string, number>();
  teams.forEach((team, index) => {
    teamToNumber.set(team.id, index + 1);
  });

  // Group matches by field
  const matchesByField = new Map<number, T[]>();
  matches.forEach(match => {
    const fieldMatches = matchesByField.get(match.field) ?? [];
    fieldMatches.push(match);
    matchesByField.set(match.field, fieldMatches);
  });

  // Assign referees field by field
  const result: T[] = [];

  matchesByField.forEach((fieldMatches) => {
    // Sort by time slot
    const sortedMatches = [...fieldMatches].sort((a, b) => (a.slot ?? 0) - (b.slot ?? 0));

    for (let i = 0; i < sortedMatches.length; i++) {
      const match = sortedMatches[i];

      // Skip if manually assigned
      if (match.referee !== undefined) {
        result.push(match);
        continue;
      }

      // Look at previous match on same field
      if (i > 0) {
        const previousMatch = sortedMatches[i - 1];

        // Use home team from previous match as referee
        // (offene Seite oder fehlender Slot ergibt keine Team-ID und damit keinen Schiri)
        const refereeTeamId = matchSideTeamId(previousMatch, 'A');
        const refereeNumber = refereeTeamId ? teamToNumber.get(refereeTeamId) : undefined;

        if (refereeNumber) {
          result.push({ ...match, referee: refereeNumber });
        } else {
          result.push(match);
        }
      } else {
        // First match on field has no referee
        result.push(match);
      }
    }
  });

  return result;
}

/**
 * Get referee display name
 * For organizer mode: "SR1", "SR2", etc.
 * For teams mode: "Team 3", "Team 5", etc.
 * With names configured: actual name
 */
export function getRefereeDisplayName(
  refereeNumber: number | undefined,
  config: RefereeConfig | undefined,
  teams?: Team[]
): string {
  if (refereeNumber === undefined) {
    return '-';
  }

  // Check for custom name (organizer mode)
  if (config?.refereeNames?.[refereeNumber]) {
    return config.refereeNames[refereeNumber];
  }

  // Teams mode: show team name if available
  if (config?.mode === 'teams' && teams) {
    const team = teams[refereeNumber - 1];
    // team may be undefined if refereeNumber > teams.length, but TS doesn't know
    // (noUncheckedIndexedAccess is disabled)
    return team.name;
  }

  // Default: show number only
  return refereeNumber.toString();
}

/**
 * Check if a referee assignment is valid for finals
 */
export function isValidFinalsReferee(
  match: Match,
  refereeNumber: number,
  config: RefereeConfig,
  teams: Team[]
): boolean {
  if (!config.finalsRefereeMode || config.finalsRefereeMode === 'none') {
    return false;
  }

  // Team for this referee number
  const refereeTeam = teams[refereeNumber - 1];

  // Check if team is participating in this match
  // Note: TS thinks refereeTeam is always defined (noUncheckedIndexedAccess disabled)
  if (matchInvolvesTeam(match, refereeTeam.id)) {
    return false; // Can't referee own match
  }

  // TODO: Implement neutralTeams check (needs tournament state/standings)
  // For now, allow non-participating teams

  return true;
}
