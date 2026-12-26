/**
 * B-50 Klärungsliste: Lesepfad `public.list_match_reviews(p_tournament_id)` (Migration 20261117_005, A-35 § 7). Nur die
 * Turnierleitung (leadMatches) bekommt Einträge, alle anderen `[]`. `src/types/supabase.ts` kennt die Funktion erst nach
 * dem Typen-PR (nach F4, 17.11.) – deshalb ohne Typbindung (Muster `resetMatchResultsRpc.ts`).
 *
 * Fehlerpolitik: ohne Client → `{ ok: true, reviews: [] }` (Gast, nur lokal); Netz-/Server-Fehler → `{ ok: false }`, die
 * Oberfläche behält dann den letzten Stand (nichts verschwindet still). Antwort per zod geprüft (`parseMatchReviews`).
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../../types/supabase';
import { countUnreadableOpenReviews, parseMatchReviews, type MatchReview } from '../match/review/matchReviewTypes';
import { captureFeatureError } from '../../lib/sentry';
import { markReportedOnce } from './reportOnce';
import { withCloudReadTimeout } from './cloudAdoption';
import { z } from 'zod';

type UntypedRpc = (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }>;

/** `unbekanntOffen`: offene Einträge, die diese Fassung nicht lesen kann (@TM-183); fehlt = keine. */
export type MatchReviewsResult = { ok: true; reviews: MatchReview[]; unbekanntOffen?: number } | { ok: false };

export async function readMatchReviews(client: SupabaseClient<Database> | null, tournamentId: string): Promise<MatchReviewsResult> {
  if (!client) {
    return { ok: true, reviews: [] };
  }
  const rpc = client.rpc.bind(client) as unknown as UntypedRpc;
  try {
    const response = await withCloudReadTimeout(Promise.resolve(rpc('list_match_reviews', { p_tournament_id: tournamentId })));
    if (response.error) {
      return { ok: false };
    }
    const reviews = parseMatchReviews(response.data);
    const unbekanntOffen = countUnreadableOpenReviews(response.data);
    const unbekannt = unbekanntOffen > 0 || reviews.some((review) => review.reason === 'UNKNOWN');
    if (unbekannt && markReportedOnce('matchReviewRow', tournamentId)) {
      captureFeatureError(new Error('Klärungsliste: Eintrag mit unbekanntem Grund oder unlesbarer offener Eintrag'), 'sync', 'readMatchReviews');
    }
    return unbekanntOffen > 0 ? { ok: true, reviews, unbekanntOffen } : { ok: true, reviews };
  } catch {
    return { ok: false };
  }
}

const ReviewRowSchema = z.object({
  eventId: z.string().min(1),
  matchId: z.string().min(1),
  kind: z.string(),
  reason: z.string(),
  receivedAt: z.number().nullish(),
  author: z.string().nullish().transform((value) => value ?? null),
  deviceLabel: z.string().nullish().transform((value) => value ?? null),
  entry: z.record(z.string(), z.unknown()),
  decision: z.looseObject({ type: z.string() }).nullish().transform((value) => value ?? null),
});
export type ReviewRow = z.infer<typeof ReviewRowSchema>;

/**
 * Rohe Zeilen der Klärungsliste für die Turnier-Sicherung (@TE-014): nichts wird übersprungen (auch unbekannte Eintragsarten
 * und Gründe bleiben erhalten). Wirft bei Netz-/Server-Fehler und bei unlesbarer Antwort – nie eine halbe Liste.
 */
export async function readReviewRows(client: SupabaseClient<Database>, tournamentId: string): Promise<ReviewRow[]> {
  const rpc = client.rpc.bind(client) as unknown as UntypedRpc;
  const response = await rpc('list_match_reviews', { p_tournament_id: tournamentId });
  if (response.error) {
    throw response.error;
  }
  return z.array(ReviewRowSchema).parse(response.data);
}
