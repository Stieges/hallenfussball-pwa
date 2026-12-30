/**
 * Offene Klärungen lesen (`clarifications`, Migration `20261110_006`; @LZ-102, @TM-116): Aktionen der Turnierleitung ohne Netz, die am
 * Server auf einen Konflikt trafen. Lesen darf nur `manageLifecycle` (RLS). Muster `readBracketNotices`:
 * `42501` oder fehlende Tabelle → `undefined` (der letzte Stand bleibt), Abbruch → `CloudReadAbortedError`, sonst `RepositoryError`.
 * Art und Grund bleiben freie Zeichenketten: ein neuer Wert des Servers darf die Liste nicht unlesbar machen und bleibt erledigbar.
 */
import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../../types/supabase';
import { CloudReadAbortedError, isAbortError, RepositoryError } from '../errors';

export interface OffeneKlaerung {
  id: number;
  kind: string;
  conflictCode: string;
  groupId?: string;
  matchId?: string;
  createdAt: string;
}

const RowSchema = z.object({
  id: z.number().int(),
  kind: z.string(),
  conflict_code: z.string(),
  group_id: z.string().nullable(),
  match_id: z.string().nullable(),
  created_at: z.string(),
});

const COLUMNS = 'id, kind, conflict_code, group_id, match_id, created_at';

export async function readClarifications(client: SupabaseClient<Database> | null, tournamentId: string): Promise<OffeneKlaerung[] | undefined> {
  if (!client) {
    return undefined;
  }
  const { data, error } = await client.from('clarifications').select(COLUMNS).eq('tournament_id', tournamentId).is('resolved_at', null)
    .order('id', { ascending: true });
  if (error) {
    if (error.code === '42501' || error.code === 'PGRST205' || error.code === '42P01') {
      return undefined;
    }
    if (isAbortError(error)) {
      throw new CloudReadAbortedError(error);
    }
    throw new RepositoryError('get', error.message, error);
  }
  const parsed = z.array(RowSchema).safeParse(data);
  if (!parsed.success) {
    throw new RepositoryError('get', 'Unerwartete Antwort von clarifications', parsed.error);
  }
  return parsed.data.map((row) => ({
    id: row.id,
    kind: row.kind,
    conflictCode: row.conflict_code,
    ...(row.group_id !== null ? { groupId: row.group_id } : {}),
    ...(row.match_id !== null ? { matchId: row.match_id } : {}),
    createdAt: row.created_at,
  }));
}
