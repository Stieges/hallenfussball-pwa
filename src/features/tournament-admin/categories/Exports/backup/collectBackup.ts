/**
 * Sammelt, was in die Sicherung gehört, und baut die Datei (@TE-002 bis @TE-005, @TE-013). Fehlerpolitik: nie eine halbe
 * Datei. Angemeldet mit Netz wird zuerst das Turnier frisch geladen; alles kommt aus diesem einen Objekt. Ändert sich der
 * Stand während des Laufs, wird genau einmal wiederholt. JEDER Fehler bricht ab (`BackupError`):
 * - `unreachable`: keine Antwort vom Server (Netzfehler oder Zeitgrenze) – die Oberfläche bietet den Stand vom Gerät an.
 * - `incomplete`: der Server antwortet, aber etwas fehlt (Einträge, Klärungsliste, Zustand, Endstand, abweichender Stand).
 * - `stale`: auch beim zweiten Lauf hat sich der Stand geändert oder passt nicht zu den Einträgen.
 * Gast, ohne Netz oder bewusst „Stand vom Gerät“: nur Gerätespeicher, kein Server-Zugriff.
 * Ob es einen Endstand gibt, entscheidet der Zustand am Server, nicht das Turnierobjekt (@TE-018); kennt der Server das
 * Turnier nicht, gilt das Objekt.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../../../../../types/supabase';
import type { Tournament } from '../../../../../types/tournament';
import type { EngineEvent } from '../../../../../core/match';
import { engineOverlayFields, viewOfCopy, type MatchCopy } from '../../../../../core/match/client';
import { CLOUD_READ_TIMEOUT_MS, withCloudReadTimeout } from '../../../../../core/repositories/cloudAdoption';
import { isPureNetworkError } from '../../../../../core/repositories/networkError';
import { readReviewRows, type ReviewRow } from '../../../../../core/repositories/matchReviewsRpc';
import { readStoredFinalStandings } from '../../../../../core/repositories/storedFinalStandingsRead';
import { buildValidMatches } from '../../../../../hooks/engineMatchModel';
import type { MatchEngineContextValue } from '../../../../match-engine/matchEngineContextInstance';
import { catchUpExportMatches, isUuid } from '../../../../match-engine/loadEngineEventsForExport';
import { fetchEngineMatchIds, type EngineMatchIdsQueryClient } from '../../../../match-engine/fetchEngineMatchIds';
import { buildBackup, type BackupFile, type BackupFinalStandings } from './buildBackup';
import { SERVER_LED_MATCH_FIELDS, type ServerLedMatchField } from '../../../../../core/repositories/serverLedMatchFields';

export type BackupErrorKind = 'unreachable' | 'incomplete' | 'stale';

export class BackupError extends Error {
  constructor(readonly kind: BackupErrorKind, message: string) {
    super(message);
    this.name = 'BackupError';
  }
}

export interface CollectedBackup {
  file: BackupFile;
  /** Server und Turnierobjekt sind sich über den Abschluss nicht einig: hier wartet noch eine Änderung (@TE-018). */
  changePending: boolean;
}

export interface CollectDeps {
  context: MatchEngineContextValue;
  /** `null` ohne Cloud. */
  client: SupabaseClient<Database> | null;
  online: boolean;
  /** Die Turnierleitung hat „Stand vom Gerät sichern“ gewählt (@TE-013). */
  fromDevice: boolean;
  /** Das Turnier mit Server-Stand; wirft `BackupError`, wenn er nicht kam (C-EXPORT-STAND). */
  loadFreshTournament: () => Promise<Tournament>;
}

async function loadCopies(tournament: Tournament, { store, accountId }: MatchEngineContextValue): Promise<Map<string, MatchCopy>> {
  const copies = new Map<string, MatchCopy>();
  for (const match of tournament.matches) {
    const key = match.id.toLowerCase();
    const copy = await store.load(accountId, key);
    if (copy) {
      copies.set(key, copy);
    }
  }
  return copies;
}

/** Wartende Einträge anderer Konten zu Spielen dieses Turniers (@TE-017); nur lesen. Ein Gast weist kein Recht nach. */
async function loadOtherAccounts(tournament: Tournament, { store, accountId }: MatchEngineContextValue): Promise<Map<string, EngineEvent[]>> {
  const found = new Map<string, EngineEvent[]>();
  if (accountId === 'guest') {
    return found;
  }
  const matchIds = new Set(tournament.matches.map((match) => match.id.toLowerCase()));
  for (const copy of await store.all()) {
    const key = copy.matchId.toLowerCase();
    if (copy.accountId !== accountId && copy.accountId !== 'guest' && matchIds.has(key) && copy.pending.length > 0) {
      found.set(key, [...(found.get(key) ?? []), ...copy.pending]);
    }
  }
  return found;
}

/** Der Server führt Pause, Halbzeit und Strafstoßschießen als `paused`, die Einträge ergeben `running` – dasselbe laufende Spiel. */
const comparableStatus = (status = 'scheduled'): string => (status === 'paused' ? 'running' : status);

/** Die Stände aus der zentralen Feldliste (auch Verlängerung und Strafstöße); hier wird nur verglichen. */
const SCORE_FIELDS = SERVER_LED_MATCH_FIELDS.filter((field) => /score[AB]$/i.test(field));

/** Alle Stände eines Spiels; fehlend und `null` gelten als gleich (JSON schreibt beides als `null`). */
const scoresOf = (m: Partial<Pick<Tournament['matches'][number], ServerLedMatchField>>): string =>
  JSON.stringify(SCORE_FIELDS.map((field) => m[field]));

/** Was sich während eines Laufs nicht ändern darf. */
function fingerprint({ lifecycleStatus, teams, matches }: Tournament): string {
  return JSON.stringify([
    lifecycleStatus,
    teams.map((team) => [team.id, team.name]),
    matches.map((m) => [m.id, m.slotA, m.slotB, scoresOf(m), comparableStatus(m.matchStatus), m.scheduledTime, m.field]),
  ]);
}

/** Spiele, deren vom Server bestätigte Einträge ein anderes Ergebnis ergeben als das Turnierobjekt trägt. */
function outdatedMatches(tournament: Tournament, copies: ReadonlyMap<string, MatchCopy>): string[] {
  return tournament.matches.flatMap((match) => {
    const copy = copies.get(match.id.toLowerCase());
    if (!copy || copy.confirmed.length === 0 || copy.acked.length > 0 || copy.pending.length > 0) {
      return [];
    }
    const server = engineOverlayFields(viewOfCopy(copy), copy.ctx);
    const same = scoresOf(server) === scoresOf(match) && comparableStatus(server.matchStatus) === comparableStatus(match.matchStatus);
    return same ? [] : [match.id];
  });
}

/** `tournaments.lifecycle_status` = „abgeschlossen“? `null`: der Server kennt das Turnier (noch) nicht. */
async function readServerFinished(client: SupabaseClient<Database>, tournamentId: string): Promise<boolean | null> {
  const response = await withCloudReadTimeout(Promise.resolve(
    client.from('tournaments').select('lifecycle_status').eq('id', tournamentId).maybeSingle(),
  ));
  if (response.error) {
    const kind = isPureNetworkError(response.error) ? 'unreachable' : 'incomplete';
    throw new BackupError(kind, `Zustand am Server nicht lesbar (${response.error.message})`);
  }
  return response.data ? response.data.lifecycle_status === 'finished' : null;
}

async function readFinalStandings(client: SupabaseClient<Database>, tournament: Tournament): Promise<BackupFinalStandings> {
  const stored = await readStoredFinalStandings(client, tournament.id);
  if (stored.status !== 'ok') {
    const unreachable = stored.status === 'failed' && stored.unreachable;
    throw new BackupError(unreachable ? 'unreachable' : 'incomplete', `Endstand nicht lesbar (${stored.status})`);
  }
  return { snapshot: stored.snapshot, finishedAt: stored.finishedAt };
}

/**
 * Bricht erst ab, wenn `CLOUD_READ_TIMEOUT_MS` lang KEIN Spiel fertig wurde: eine Grenze für alle zusammen ließe ein
 * großes Turnier in langsamem, aber funktionierendem Hallen-WLAN nie durch (@TE-013).
 */
async function withProgressTimeout(run: (progress: () => void) => Promise<void>): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let done = false;
  let abort: (error: Error) => void = () => undefined;
  const idle = new Promise<never>((_, reject) => { abort = reject; });
  const restart = () => {
    clearTimeout(timer);
    if (done) {
      return;
    }
    timer = setTimeout(() => {
      const error = new Error(`Nachladen ${CLOUD_READ_TIMEOUT_MS} ms ohne Fortschritt`);
      error.name = 'TimeoutError';
      abort(error);
    }, CLOUD_READ_TIMEOUT_MS);
  };
  restart();
  try {
    await Promise.race([run(restart), idle]);
  } finally {
    done = true;
    clearTimeout(timer);
  }
}

async function fetchServerIds(client: SupabaseClient<Database>, tournament: Tournament): Promise<Set<string>> {
  const ids = tournament.matches.map((match) => match.id.toLowerCase()).filter(isUuid);
  const query: unknown = client;
  return withCloudReadTimeout(fetchEngineMatchIds(query as EngineMatchIdsQueryClient, ids));
}

/** Ein Lauf; `null`, wenn sich der Stand währenddessen geändert hat oder nicht zu den Einträgen passt. */
async function collectOnce(deps: CollectDeps, client: SupabaseClient<Database>): Promise<CollectedBackup | null> {
  const { context } = deps;
  const { engine } = context;
  const tournament = await withCloudReadTimeout(deps.loadFreshTournament());
  // Sammelabfrage über ALLE Spiel-IDs, auch solche, die der Lauf nicht laden kann.
  const serverIds = await fetchServerIds(client, tournament);
  const validMatches = buildValidMatches(tournament);
  for (const entry of validMatches) {
    await engine.ensureMatch(entry.matchId, entry.ctx, tournament.id);
  }
  await withProgressTimeout((progress) => catchUpExportMatches(context, validMatches, serverIds, progress));
  const divergent = validMatches.find((entry) => engine.status(entry.matchId).divergent);
  if (divergent) {
    throw new BackupError('incomplete', `Spiel ${divergent.matchId} weicht vom Server ab`);
  }
  const reviews: ReviewRow[] = await withCloudReadTimeout(readReviewRows(client, tournament.id));
  const copies = await loadCopies(tournament, context);
  const loadable = new Set(validMatches.map((entry) => entry.matchId));
  for (const matchId of serverIds) {
    const copy = copies.get(matchId);
    const hasEntries = copy !== undefined && viewOfCopy(copy).log.length > 0;
    if (!loadable.has(matchId) || (!hasEntries && !reviews.some((row) => row.matchId.toLowerCase() === matchId))) {
      throw new BackupError('incomplete', `Einträge von Spiel ${matchId} nicht geladen`);
    }
  }
  const otherAccounts = await loadOtherAccounts(tournament, context);
  const finishedLocally = tournament.lifecycleStatus === 'finished';
  const finishedOnServer = await readServerFinished(client, tournament.id);
  const finalStandings = (finishedOnServer ?? finishedLocally) ? await readFinalStandings(client, tournament) : undefined;
  if (outdatedMatches(tournament, copies).length > 0) {
    return null;
  }
  // Ein Spiel kann nach der Sammelabfrage begonnen haben, das Turnier auf einem anderen Gerät geändert worden sein.
  const after = await withCloudReadTimeout(deps.loadFreshTournament());
  const idsAfter = await fetchServerIds(client, after);
  if (fingerprint(after) !== fingerprint(tournament) || [...idsAfter].some((id) => !serverIds.has(id))) {
    return null;
  }
  const file = buildBackup({ tournament, source: 'server', exportedAt: new Date(), copies, reviews, otherAccounts, ...(finalStandings ? { finalStandings } : {}) });
  return { file, changePending: finishedOnServer !== null && finishedOnServer !== finishedLocally };
}

async function collectFromServer(deps: CollectDeps, client: SupabaseClient<Database>): Promise<CollectedBackup> {
  const collected = (await collectOnce(deps, client)) ?? (await collectOnce(deps, client));
  if (!collected) {
    throw new BackupError('stale', 'Turnierstand hat sich während des Laufs geändert');
  }
  return collected;
}

export async function collectBackup(tournament: Tournament, deps: CollectDeps): Promise<CollectedBackup> {
  const { context, client } = deps;
  if (deps.fromDevice || !deps.online || context.accountId === 'guest' || !client) {
    const copies = await loadCopies(tournament, context);
    const otherAccounts = await loadOtherAccounts(tournament, context);
    const file = buildBackup({ tournament, source: 'device', exportedAt: new Date(), copies, reviews: [], otherAccounts });
    return { file, changePending: false };
  }
  try {
    return await collectFromServer(deps, client);
  } catch (error) {
    if (error instanceof BackupError) {
      throw error;
    }
    const message = error instanceof Error ? error.message : 'Fehler beim Laden';
    throw new BackupError(isPureNetworkError(error) ? 'unreachable' : 'incomplete', message);
  }
}
