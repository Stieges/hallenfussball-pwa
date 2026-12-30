/**
 * Klärung erledigen (`public.resolve_clarification(p_id)`, Migration `20261110_006`; @LZ-102). Hakt nur ab, ändert weder Gruppe noch
 * Ergebnis. Antworten wie `resolveBracketNotice`: `ok` / `alreadyResolved` (jemand war schneller) / `gone` (`42501`: kein Recht oder
 * unbekannt) / `noAnswer` (kein Netz o. Ä.: nichts verschwindet still). Ohne Warteschlange.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../../types/supabase';

export type ResolveClarificationResult = 'ok' | 'alreadyResolved' | 'gone' | 'noAnswer';

export async function resolveClarification(client: SupabaseClient<Database> | null, id: number): Promise<ResolveClarificationResult> {
  if (!client) {
    return 'noAnswer';
  }
  try {
    const { data, error } = await client.rpc('resolve_clarification', { p_id: id });
    if (error) {
      return error.code === '42501' ? 'gone' : 'noAnswer';
    }
    const code = typeof data === 'object' && data !== null && 'code' in data ? data.code : undefined;
    return code === 'ALREADY_RESOLVED' ? 'alreadyResolved' : 'ok';
  } catch {
    return 'noAnswer';
  }
}
