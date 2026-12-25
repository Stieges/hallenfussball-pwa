/**
 * Sammelt, was in die Sicherung gehört, und baut die Datei (@TE-002 bis @TE-005, @TE-013). Fehlerpolitik: nie eine halbe
 * Datei. Angemeldet mit Netz bricht JEDER Fehler ab (`BackupError`):
 * - `unreachable`: keine Antwort vom Server (Netzfehler oder Zeitgrenze) – die Oberfläche bietet den Stand vom Gerät an.
 * - `incomplete`: der Server antwortet, aber etwas fehlt (Einträge, Klärungsliste, Endstand, abweichender Stand).
 * - `stale`: das Turnierobjekt passt auch frisch geladen nicht zu den Einträgen.
 * Gast, ohne Netz oder bewusst „Stand vom Gerät“: nur Gerätespeicher, kein Server-Zugriff.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../../../../../types/supabase';
import type { Tournament } from '../../../../../types/tournament';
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

export type BackupErrorKind = 'unreachable' | 'incomplete' | 'stale';

export class BackupError extends Error {
  constructor(readonly kind: BackupErrorKind, message: string) {
    super(message);
    this.name = 'BackupError';
  }
}

export interface CollectDeps {
  context: MatchEngineContextValue;
  /** `null` ohne Cloud. */
  client: SupabaseClient<Database> | null;
  online: boolean;
  /** Die Turnierleitung hat „Stand vom Gerät sichern“ gewählt (@TE-013). */
  fromDevice: boolean;
  /** Frisches Turnier, falls das übergebene älter ist als die Einträge (C-EXPORT-STAND). */
  loadFreshTournament: () => Promise<Tournament | null>;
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

/** Spiele, deren vom Server bestätigte Einträge ein anderes Ergebnis ergeben als das Turnierobjekt trägt. */
function outdatedMatches(tournament: Tournament, copies: ReadonlyMap<string, MatchCopy>): string[] {
  return tournament.matches.flatMap((match) => {
    const copy = copies.get(match.id.toLowerCase());
    if (!copy || copy.confirmed.length === 0 || copy.acked.length > 0 || copy.pending.length > 0) {
      return [];
    }
    const server = engineOverlayFields(viewOfCopy(copy), copy.ctx);
    const same = server.scoreA === match.scoreA && server.scoreB === match.scoreB && server.matchStatus === (match.matchStatus ?? 'scheduled');
    return same ? [] : [match.id];
  });
}

async function readFinalStandings(client: SupabaseClient<Database>, tournament: Tournament): Promise<BackupFinalStandings | undefined> {
  if (tournament.lifecycleStatus !== 'finished') {
    return undefined;
  }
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

async function collectFromServer(tournament: Tournament, deps: CollectDeps, client: SupabaseClient<Database>): Promise<BackupFile> {
  const { context } = deps;
  const { engine } = context;
  // Sammelabfrage über ALLE Spiel-IDs, auch solche, die der Lauf nicht laden kann.
  const allIds = tournament.matches.map((match) => match.id.toLowerCase()).filter(isUuid);
  const query: unknown = client;
  const serverIds = await withCloudReadTimeout(fetchEngineMatchIds(query as EngineMatchIdsQueryClient, allIds));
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
  const finalStandings = await readFinalStandings(client, tournament);
  let current = tournament;
  if (outdatedMatches(current, copies).length > 0) {
    const fresh = await withCloudReadTimeout(deps.loadFreshTournament());
    if (!fresh || outdatedMatches(fresh, copies).length > 0) {
      throw new BackupError('stale', 'Turnierstand passt nicht zu den Einträgen');
    }
    current = fresh;
  }
  return buildBackup({ tournament: current, source: 'server', exportedAt: new Date(), copies, reviews, ...(finalStandings ? { finalStandings } : {}) });
}

export async function collectBackup(tournament: Tournament, deps: CollectDeps): Promise<BackupFile> {
  const { context, client } = deps;
  if (deps.fromDevice || !deps.online || context.accountId === 'guest' || !client) {
    const copies = await loadCopies(tournament, context);
    return buildBackup({ tournament, source: 'device', exportedAt: new Date(), copies, reviews: [] });
  }
  try {
    return await collectFromServer(tournament, deps, client);
  } catch (error) {
    if (error instanceof BackupError) {
      throw error;
    }
    const message = error instanceof Error ? error.message : 'Fehler beim Laden';
    throw new BackupError(isPureNetworkError(error) ? 'unreachable' : 'incomplete', message);
  }
}
