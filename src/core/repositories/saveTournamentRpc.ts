/**
 * Der eine Aufruf `save_tournament` (Weg 3, @FU-140, Migration `20261207_001`): Turnier, Teams und Spielplan werden am
 * Server in EINER Transaktion gespeichert, ganz oder gar nicht – nie eine neue Version mit alten Uhrzeiten.
 *
 * Aufbau der Argumente aus dem Plan (`saveTournamentPlan.ts`), Aufruf, Zuordnung der Antwort und der Fehler (Plan 3.4):
 * - `ok` / `already_applied` → die erreichte Version (bei `already_applied` hat dieses Gerät den Stand schon früher gespeichert,
 *   nur die Antwort ging verloren; die Warteschlange hebt wartende Einträge mit dieser Version an, @FU-110);
 * - `conflict` → `OptimisticLockError` (@FU-126, Text wie der alte Weg), `gone` → `TournamentGoneError` (@FU-123);
 * - `PGRST202` (Funktion fehlt oder Parameter passen nicht) → Rückfall auf den alten Weg, einmal je Sitzung gemeldet;
 * - `40P01`, `55P03`, `57014` → `RepositoryError` mit festem Text OHNE `originalError` (dessen Text „lock timeout“/„statement
 *   timeout“ würde sonst als Netzfehler gelten und den Kopf der Warteschlange endlos hängen lassen): zählt als Fehlversuch;
 * - `42501` (kein EXECUTE-Recht) → Fehler, kein Rückfall (ein Rückfall verdeckte den Rechtefehler);
 * - HF002 → `OriginImmutableError` mit der Spiel-Kennung aus dem Text (sonst `RepositoryError` ohne Spielbezug, `invalidValue`);
 * - alles andere → `RepositoryError('save', …, Fehler)` wie der alte Weg (22/23 → ungültiger Wert, 55000 → abgeschlossen,
 *   PGRST301 → Anmeldung abgelaufen, Netzfehler → unklar, wird wiederholt).
 */
import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database, Json } from '../../types/supabase';
import type { Tournament } from '../models/types';
import {
  OptimisticLockError, OriginImmutableError, RepositoryError, TournamentGoneError, isOriginImmutableError,
} from '../errors';
import { captureFeatureError } from '../../lib/sentry';
import { computeSaveFingerprint } from './saveFingerprint';
import { markReportedOnce } from './reportOnce';
import type { SaveTournamentPlan } from './saveTournamentPlan';

type MatchInsert = Database['public']['Tables']['matches']['Insert'];
type TeamInsert = Database['public']['Tables']['teams']['Insert'];
type TournamentInsert = Database['public']['Tables']['tournaments']['Insert'];
type SaveTournamentArgs = Database['public']['Functions']['save_tournament']['Args'];
type RpcError = { code?: string; message: string };

/** Spalten, die ein bestehendes Spiel beim Speichern des Turniers ändern darf (Zeitplan; nie Spielstand, @ZM-180, @FU-012). */
const SCHEDULE_COLUMNS = [
  'team_a_id', 'team_b_id', 'slot_a_source', 'slot_b_source', 'team_a_placeholder', 'team_b_placeholder', 'round', 'field', 'slot',
  'group_letter', 'is_final', 'final_type', 'label', 'scheduled_start', 'original_start', 'match_number', 'phase', 'referee_number',
] as const;

/** Zeitplan-Zeile mit allen 18 Spalten (ein fehlender Schlüssel lehnt der Server ab; nie still NULL). Die Besetzungsregel (@TM-027) prüft der Server. */
function scheduleRow(row: MatchInsert & { id: string }): Json {
  const out: Record<string, Json> = { id: row.id };
  for (const column of SCHEDULE_COLUMNS) { out[column] = (row[column] ?? null); }
  return out;
}

export interface SaveTournamentCall {
  tournament: Tournament;
  mustExist: boolean;
  tournamentRow: TournamentInsert;
  teamRows: TeamInsert[];
  matchRows: MatchInsert[];
  plan: SaveTournamentPlan;
}

/** Argumente der Server-Funktion; `version` bleibt aus der Turnierzeile heraus (die zählt der Server). */
export function buildSaveTournamentArgs(call: SaveTournamentCall, base: number, fingerprint: string): SaveTournamentArgs {
  const { tournamentRow, teamRows, plan } = call;
  const existingTeamIds = new Set(plan.existingTeams.map((t) => t.id));
  const { version: _version, ...tournamentWithoutVersion } = tournamentRow;
  return {
    p_tournament_id: call.tournament.id,
    p_expected_version: base,
    p_fingerprint: fingerprint,
    p_must_exist: call.mustExist,
    p_tournament: tournamentWithoutVersion,
    p_teams_new: teamRows.filter((t) => !existingTeamIds.has(t.id ?? '')),
    p_teams_changed: teamRows.filter((t) => existingTeamIds.has(t.id ?? '')),
    p_team_renames: plan.collidingTeams.map((t) => ({ id: t.id, name: `${t.name} ~${t.id.slice(0, 8)}` })),
    p_team_delete_ids: plan.teamsToDelete,
    p_matches_new: plan.newMatchRows,
    p_matches_schedule: plan.existingMatchRows.map(scheduleRow),
    p_match_delete_ids: plan.matchesToDelete,
  };
}

const ResponseSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('ok'), version: z.number().int() }),
  z.object({ status: z.literal('already_applied'), version: z.number().int() }),
  z.object({ status: z.literal('conflict'), version: z.number().int().nullish() }),
  z.object({ status: z.literal('gone'), version: z.null().optional() }),
]);

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
/** Funktion fehlt (404) oder die Parameter passen nicht; `42883` kam in der Messung nie, wird aber toleriert. */
const FUNCTION_MISSING_CODES = ['PGRST202', '42883'];

/** Fehler der Funktion → Fehler der App; `undefined` heißt „Funktion fehlt, alter Weg“. */
function mapRpcError(error: RpcError): Error | undefined {
  const code = error.code ?? '';
  if (FUNCTION_MISSING_CODES.includes(code)) { return undefined; }
  if (code === '40P01' || code === '55P03') {
    return new RepositoryError('save', 'Speichern gerade nicht möglich: ein anderer Vorgang am Server sperrt das Turnier, es wird erneut versucht');
  }
  if (code === '57014') {
    return new RepositoryError('save', 'Speichern vom Server abgebrochen: es dauerte zu lange (Zeitgrenze der Datenbank)');
  }
  if (code === '42501') {
    return new RepositoryError('save', `Schreiben vom Server verweigert (42501): ${error.message}`, error);
  }
  if (isOriginImmutableError(error)) {
    const matchId = UUID.exec(error.message)?.[0];
    return matchId !== undefined
      ? new OriginImmutableError(matchId)
      : new RepositoryError('save', 'Herkunft eines Platzes ist unveränderlich (origin_a/origin_b), nichts geschrieben', error);
  }
  return new RepositoryError('save', error.message, error);
}

function reportFallbackOnce(reason: 'function-missing' | 'no-crypto'): void {
  if (!markReportedOnce('save-tournament-fallback', reason)) { return; }
  const text = reason === 'function-missing'
    ? 'save_tournament fehlt am Server (PGRST202): das Turnier wird auf dem alten Weg gespeichert'
    : 'crypto.subtle fehlt (unsicherer Ursprung): das Turnier wird auf dem alten Weg gespeichert';
  captureFeatureError(new Error(text), 'repository', 'saveTournamentFallback');
}

/**
 * Speichert in einem Schritt und liefert die erreichte Version. `undefined` heißt: dieser Weg gilt nicht (kein Versionsstand,
 * keine Kennung ohne `crypto.subtle`, Funktion fehlt am Server) – der Aufrufer nimmt den alten Weg. Wirft wie in der Kopfzeile beschrieben.
 */
/**
 * Realtime-Anstoß für andere Geräte (Befund C-TURNIERZEILE-OHNE-ANSTOSS, CI-Lauf 48111290016, @FU-105 Z4): Die Tabelle `tournaments` steht nicht
 * in der Publikation `supabase_realtime`, andere Geräte laden nur nach einer Änderung an `teams` oder `matches` neu. Der alte Weg schrieb bei
 * jedem Speichern alle Teams (Upsert) und löste damit den Anstoß aus; `save_tournament` ändert nur Zeilen, die sich unterscheiden. Eine reine
 * Änderung der Turnierzeile (Ort, Name, Einstellungen) bliebe sonst stumm. Deshalb schreibt die App nach dem Aufruf ein Team mit seinem eigenen
 * Namen zurück (ändert keinen Wert; der Server sendet trotzdem die Änderung). Nur wenn der Aufruf selbst keine Teams angelegt, umbenannt oder
 * gelöscht hat (dann kam der Anstoß schon vom Aufruf). Best effort: ein Fehler hier ändert nichts am Ergebnis des Speicherns.
 * Dauerhaft gehört der Anstoß in die Funktion (eigener PR mit Migration); dann entfällt dieser Aufruf.
 */
async function anstossFuerAndereGeraete(client: SupabaseClient<Database>, call: SaveTournamentCall): Promise<void> {
  const { plan, teamRows } = call;
  const teamsBewegt = teamRows.some((t) => !plan.existingTeams.some((e) => e.id === t.id)) || plan.collidingTeams.length > 0 || plan.teamsToDelete.length > 0;
  const [erstes] = teamRows;
  if (teamsBewegt || erstes?.id === undefined || erstes.name === undefined) { return; }
  try {
    await client.from('teams').update({ name: erstes.name }).eq('id', erstes.id).eq('tournament_id', call.tournament.id);
  } catch {
    // Anstoß ist nur ein Hinweis an andere Geräte; sie lesen spätestens beim nächsten Abruf den neuen Stand
  }
}

export async function saveTournamentInOneStep(client: SupabaseClient<Database>, call: SaveTournamentCall): Promise<number | undefined> {
  const base = call.tournament.version;
  if (base === undefined || base === null) { return undefined; } // ohne Version bleibt der Upsert des alten Wegs (Plan 3.2)
  const fingerprint = await computeSaveFingerprint({ base, tournamentRow: call.tournamentRow, teamRows: call.teamRows, matchRows: call.matchRows });
  if (fingerprint === null) { reportFallbackOnce('no-crypto'); return undefined; }

  let response: { data: unknown; error: RpcError | null };
  try {
    response = await client.rpc('save_tournament', buildSaveTournamentArgs(call, base, fingerprint));
  } catch (error) {
    throw new RepositoryError('save', error instanceof Error ? error.message : 'Speichern nicht übertragen', error);
  }
  if (response.error) {
    const mapped = mapRpcError(response.error);
    if (mapped === undefined) { reportFallbackOnce('function-missing'); return undefined; }
    throw mapped;
  }
  const parsed = ResponseSchema.safeParse(response.data);
  if (!parsed.success) { throw new RepositoryError('save', 'Unerwartete Antwort von save_tournament', parsed.error); }
  switch (parsed.data.status) {
    case 'ok':
    case 'already_applied':
      await anstossFuerAndereGeraete(client, call);
      return parsed.data.version;
    case 'conflict':
      throw new OptimisticLockError('Turnier wurde zwischenzeitlich verändert. Bitte neu laden.');
    case 'gone':
      throw new TournamentGoneError(call.tournament.id);
  }
}
