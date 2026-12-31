/**
 * Plan fürs Speichern des ganzen Turniers (Weg 3, PR 4, @FU-140): aus dem gewünschten Endstand (Zeilen aus
 * `mapTournamentToSupabase`) und dem, was am Server liegt, wird bestimmt, was angelegt, geändert, gelöscht und geschützt wird.
 * Nur Lesen (3 Abfragen, bei geänderter Teamreihenfolge eine vierte), geschrieben wird hier nichts. Beide Schreibwege nutzen denselben Plan:
 * der eine Aufruf `save_tournament` (`saveTournamentRpc.ts`) und der alte Weg (`SupabaseRepository.saveTournamentLegacy`).
 *
 * Aus `SupabaseRepository.save` herausgelöst, ohne Verhaltensänderung (die Erläuterungen zu A6/I1/I2 und @FU-086 stehen
 * unverändert dort, wo sie wirken).
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../../types/supabase';
import { RepositoryError, TeamStillReferencedError } from '../errors';
import type { Match } from '../../types/tournament';
import { openAutoResolvedSides } from './supabaseMappers';
import { keepClosedTeamOrder } from './closedTeamOrder';

type MatchInsert = Database['public']['Tables']['matches']['Insert'];
type TeamInsert = Database['public']['Tables']['teams']['Insert'];

/** Bestehendes Spiel am Server (nur die Spalten, die der Plan braucht). */
interface ExistingMatch {
  id: string;
  match_status: string | null;
  match_number: number | null;
  team_a_id: string | null;
  team_b_id: string | null;
}

export interface SaveTournamentPlan {
  /** Spiele, die am Server liegen. */
  existingMatches: ExistingMatch[];
  /** Teams, die am Server liegen. */
  existingTeams: Array<{ id: string; name: string }>;
  /** Teamzeilen zum Schreiben; bei abgeschlossenem Turnier mit der Reihenfolge des Servers (@FU-156). */
  teamRows: TeamInsert[];
  /** Spiele, die lokal fehlen und gelöscht werden dürfen (ohne die geschützten). */
  matchesToDelete: string[];
  /** Spiele, die lokal fehlen, aber Einträge oder einen Spielstatus haben: nie löschen (A6). */
  blockedMatchIds: string[];
  matchNumberById: Map<string, number | null>;
  /** Teams, die lokal fehlen und gelöscht werden dürfen (ohne die von geschützten Spielen gebrauchten). */
  teamsToDelete: string[];
  /** Zu löschende Teams, deren Name ein eingehendes Team trägt: werden vorher umbenannt (@FU-086). */
  collidingTeams: Array<{ id: string; name: string }>;
  /** Neue Spiele (am Server noch nicht vorhanden): werden ganz eingefügt. */
  newMatchRows: MatchInsert[];
  /** Bestehende Spiele: nur Zeitplan-Spalten (A2); automatisch besetzte Seiten offen (@TM-168). */
  existingMatchRows: Array<MatchInsert & { id: string }>;
  /** Team-Spalten der bestehenden Spiele am Server (Besetzung bleibt, @TM-027). */
  matchTeamsById: Map<string, { team_a_id: string | null; team_b_id: string | null }>;
}

/**
 * Liest den Stand am Server und bestimmt den Plan. Wirft laut, bevor irgendetwas geschrieben wird
 * (Lesefehler, Spiele, die noch auf ein zu löschendes Team zeigen).
 */
export async function buildSaveTournamentPlan(
  client: SupabaseClient<Database>,
  tournamentId: string,
  rows: { teamRows: TeamInsert[]; matchRows: MatchInsert[]; matches: readonly Match[] },
): Promise<SaveTournamentPlan> {
  const { teamRows, matchRows, matches } = rows;
  const { data: existingMatchData, error: existingMatchesError } = await client
    .from('matches')
    .select('id, match_status, match_number, team_a_id, team_b_id')
    .eq('tournament_id', tournamentId);

  if (existingMatchesError) {
    console.error('Failed to read existing matches:', existingMatchesError);
    throw new RepositoryError('saveMatches', existingMatchesError.message, existingMatchesError);
  }
  const existingMatches: ExistingMatch[] = existingMatchData ?? [];

  const existingMatchIds = new Set(existingMatches.map((m) => m.id));
  const newMatchIds = new Set(matchRows.map((m) => m.id));
  const candidateMatchesToDelete = [...existingMatchIds].filter((id) => !newMatchIds.has(id));
  const matchNumberById = new Map(existingMatches.map((m) => [m.id, m.match_number] as const));

  let blockedMatchIds: string[] = [];
  const protectedTeamIds = new Set<string>();

  if (candidateMatchesToDelete.length > 0) {
    const matchStatusById = new Map(existingMatches.map((m) => [m.id, m.match_status] as const));
    const matchTeamsById = new Map(existingMatches.map((m) => [m.id, [m.team_a_id, m.team_b_id] as const]));

    const { data: eventRows, error: eventsError } = await client
      .from('match_events')
      .select('match_id')
      .in('match_id', candidateMatchesToDelete);

    if (eventsError) {
      console.error('Failed to check match_events before deleting matches:', eventsError);
      throw new RepositoryError('saveMatches', eventsError.message, eventsError);
    }

    const matchIdsWithEvents = new Set((eventRows ?? []).map((e) => e.match_id));
    blockedMatchIds = candidateMatchesToDelete.filter((id) => {
      const status = matchStatusById.get(id);
      const isScheduledOrNull = status === 'scheduled' || status === null || status === undefined;
      return matchIdsWithEvents.has(id) || !isScheduledOrNull;
    });

    for (const id of blockedMatchIds) {
      const [teamAId, teamBId] = matchTeamsById.get(id) ?? [null, null];
      if (teamAId) { protectedTeamIds.add(teamAId); }
      if (teamBId) { protectedTeamIds.add(teamBId); }
    }
  }

  const matchesToDelete = candidateMatchesToDelete.filter((id) => !blockedMatchIds.includes(id));

  const { data: existingTeamData, error: existingTeamsError } = await client
    .from('teams')
    .select('id, name, sort_order')
    .eq('tournament_id', tournamentId);

  if (existingTeamsError) {
    console.error('Failed to read existing teams:', existingTeamsError);
    throw new RepositoryError('saveTeams', existingTeamsError.message, existingTeamsError);
  }
  const existingTeams = existingTeamData ?? [];

  const newTeamIds = new Set(teamRows.map((t) => t.id));
  const teamsToDelete = existingTeams
    .map((t) => t.id)
    .filter((id) => !newTeamIds.has(id) && !protectedTeamIds.has(id));

  // A-05 Fixrunde 1 (@FU-086): ein zu speicherndes Spiel zeigt noch auf ein Team, das gelöscht würde -> laut abbrechen,
  // bevor irgendetwas geschrieben wird (TeamStillReferencedError ist nicht transient, die Warteschlange legt ihn ab).
  {
    const doomed = new Set(teamsToDelete);
    const stillReferenced = matchRows.find(
      (m) => doomed.has(m.team_a_id ?? '') || doomed.has(m.team_b_id ?? '')
    );
    if (stillReferenced) {
      throw new TeamStillReferencedError(stillReferenced.id ?? '');
    }
  }

  // A-02 Fixrunde 1 (Review I3): ein entferntes Team mit dem Namen eines eingehenden Teams wird vorher umbenannt
  // (teams UNIQUE(tournament_id, name)).
  const incomingNames = new Set(teamRows.map((t) => t.name));
  const deleteIds = new Set(teamsToDelete);
  const collidingTeams = existingTeams.filter(
    (t) => deleteIds.has(t.id) && typeof t.name === 'string' && incomingNames.has(t.name)
  );

  const newMatchRows = matchRows.filter((m) => typeof m.id !== 'string' || !existingMatchIds.has(m.id));
  const matchById = new Map(matches.map((m) => [m.id, m]));
  const existingMatchRows = matchRows
    .filter((m): m is MatchInsert & { id: string } => typeof m.id === 'string' && existingMatchIds.has(m.id))
    .map((row) => {
      const match = matchById.get(row.id);
      return match ? openAutoResolvedSides(row, match) : row; // @TM-168: der Server behält seine Besetzung
    });
  const matchTeamsById = new Map(
    existingMatches.map((m) => [m.id, { team_a_id: m.team_a_id, team_b_id: m.team_b_id }] as const)
  );

  const writeTeamRows = await keepClosedTeamOrder(client, tournamentId, teamRows, existingTeams);

  return {
    teamRows: writeTeamRows, existingMatches, existingTeams, matchesToDelete, blockedMatchIds, matchNumberById, teamsToDelete,
    collidingTeams, newMatchRows, existingMatchRows, matchTeamsById,
  };
}
