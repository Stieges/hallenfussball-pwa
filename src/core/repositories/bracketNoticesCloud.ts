/**
 * Folgen-Hinweise der Finalrunde lesen (`bracket_notices`, Migration `20261110_006`; B2b hf-xos.14, @TM-156, @TM-075).
 * Der Server schreibt sie, wenn ein Folgespiel nach einer Korrektur nicht mehr geändert werden kann oder ein Platz geleert wird;
 * lesen darf nur die Turnierleitung (RLS `manageLifecycle`). Muster `readGroupCompletions`:
 * - `42501` (Helfer, Monitor, abgemeldet) oder fehlende Tabelle → `undefined` („unbekannt“, der letzte Stand bleibt), nie ein Fehlerbild;
 * - Abbruch → `CloudReadAbortedError`, sonst `RepositoryError`; eine kaputte Zeile macht die Antwort ungültig;
 * - eine Zeile mit unbekannter Art (@TM-183) wird übersprungen, einmal je Sitzung gemeldet und, solange sie offen ist, über
 *   `unbekanntOffen` an der Liste mitgezählt – der Zähler steht nie fälschlich auf „alles erledigt“.
 * Die Hinweise leben nur im Sitzungsspeicher des Hooks, nicht im Turnier-Modell (wie die Klärungsliste).
 */
import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../../types/supabase';
import { CloudReadAbortedError, isAbortError, RepositoryError } from '../errors';
import { captureFeatureError } from '../../lib/sentry';
import { markReportedOnce } from './reportOnce';

/** Art laut `bracket_notices_kind_check`: Folgespiel angepfiffen/beendet, von Hand besetzt, Platz wieder offen. */
export const FOLGEN_HINWEIS_ARTEN = ['started_follow_up', 'manual_kept', 'released'] as const;
export type FolgenHinweisArt = (typeof FOLGEN_HINWEIS_ARTEN)[number];

export interface FolgenHinweis {
  id: number;
  matchId: string;
  /** `A` = Heimseite, `B` = Gastseite. */
  side: 'A' | 'B';
  kind: FolgenHinweisArt;
  /** Was die Herkunft jetzt ergibt; fehlt = kein Team mehr (Platz offen). */
  originTeamId?: string;
  /** Was dort steht bzw. stand. */
  currentTeamId?: string;
  createdAt: string;
  /** Gesetzt = erledigt. */
  resolvedAt?: string;
}

const RowSchema = z.object({
  id: z.number().int(),
  match_id: z.string(),
  side: z.enum(['A', 'B']),
  kind: z.enum(FOLGEN_HINWEIS_ARTEN),
  origin_team_id: z.string().nullable(),
  current_team_id: z.string().nullable(),
  created_at: z.string(),
  resolved_at: z.string().nullable(),
});

const COLUMNS = 'id, match_id, side, kind, origin_team_id, current_team_id, created_at, resolved_at';

const mapRow = (row: z.infer<typeof RowSchema>): FolgenHinweis => ({
  id: row.id,
  matchId: row.match_id,
  side: row.side,
  kind: row.kind,
  ...(row.origin_team_id !== null ? { originTeamId: row.origin_team_id } : {}),
  ...(row.current_team_id !== null ? { currentTeamId: row.current_team_id } : {}),
  createdAt: row.created_at,
  ...(row.resolved_at !== null ? { resolvedAt: row.resolved_at } : {}),
});

/** Zeile mit einer Art, die diese Fassung nicht kennt. */
const UnknownKindRowSchema = z.object({ id: z.unknown(), kind: z.string(), resolved_at: z.unknown() })
  .refine((row) => !(FOLGEN_HINWEIS_ARTEN as readonly string[]).includes(row.kind));

/** Die gelesenen Hinweise; `unbekanntOffen` = offene Zeilen unbekannter Art (@TM-183), fehlt = keine. */
export type FolgenHinweisListe = FolgenHinweis[] & { unbekanntOffen?: number };

/** Trennt Zeilen unbekannter Art ab, meldet sie einmal je Sitzung und zählt die offenen unter ihnen. */
function skipUnknownKinds(data: unknown): { rows: unknown; open: number } {
  if (!Array.isArray(data)) {
    return { rows: data, open: 0 };
  }
  let open = 0;
  const known = data.filter((row) => {
    const unknown = UnknownKindRowSchema.safeParse(row);
    if (!unknown.success) {
      return true;
    }
    if ((unknown.data.resolved_at ?? null) === null) {
      open += 1;
    }
    if (markReportedOnce('bracketNoticeKind', unknown.data.kind)) {
      captureFeatureError(new Error(`Folgen-Hinweis mit unbekannter Art „${unknown.data.kind}“ übersprungen`), 'sync', 'readBracketNotices');
    }
    return false;
  });
  return { rows: known, open };
}

export async function readBracketNotices(client: SupabaseClient<Database> | null, tournamentId: string): Promise<FolgenHinweisListe | undefined> {
  if (!client) {
    return undefined; // kein Cloud-Client (Gast, lokal): unbekannt
  }
  const { data, error } = await client.from('bracket_notices').select(COLUMNS).eq('tournament_id', tournamentId).order('id', { ascending: true });
  if (error) {
    if (error.code === '42501' || error.code === 'PGRST205' || error.code === '42P01') {
      return undefined;
    }
    if (isAbortError(error)) {
      throw new CloudReadAbortedError(error);
    }
    throw new RepositoryError('get', error.message, error);
  }
  const { rows, open } = skipUnknownKinds(data);
  const parsed = z.array(RowSchema).safeParse(rows);
  if (!parsed.success) {
    throw new RepositoryError('get', 'Unerwartete Antwort von bracket_notices', parsed.error);
  }
  const hinweise: FolgenHinweisListe = parsed.data.map(mapRow);
  if (open > 0) {
    hinweise.unbekanntOffen = open;
  }
  return hinweise;
}
