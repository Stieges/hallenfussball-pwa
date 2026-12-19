/**
 * Folgen-Hinweis erledigen (`public.resolve_bracket_notice(p_notice_id)`, Migration `20261110_006`; B2b hf-xos.14, @TM-076, @EK-016).
 * Der Server prüft das Recht `manageLifecycle` und schreibt den Verlauf (`notice_kept`). Antworten:
 * - `{ status: 'ok' }` → `ok`; `{ status: 'ok', code: 'ALREADY_RESOLVED' }` → `alreadyResolved` (Maria war schneller);
 * - `42501` (kein Recht, unbekannte Kennung) → `gone`: nie ein Fehlerbild, der Hinweis ist für dieses Gerät erledigt/unzugänglich;
 * - alles andere (kein Netz, Zeitüberschreitung, kein Client) → `noAnswer`: nichts verschwindet still, die Taste bleibt.
 * Ohne Warteschlange: Erledigen geht nur mit Verbindung (wie der Abschluss selbst).
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../../types/supabase';

export type ResolveBracketNoticeResult = 'ok' | 'alreadyResolved' | 'gone' | 'noAnswer';

export async function resolveBracketNotice(client: SupabaseClient<Database> | null, noticeId: number): Promise<ResolveBracketNoticeResult> {
  if (!client) {
    return 'noAnswer';
  }
  try {
    const { data, error } = await client.rpc('resolve_bracket_notice', { p_notice_id: noticeId });
    if (error) {
      return error.code === '42501' ? 'gone' : 'noAnswer';
    }
    const code = typeof data === 'object' && data !== null && 'code' in data ? (data as { code?: unknown }).code : undefined;
    return code === 'ALREADY_RESOLVED' ? 'alreadyResolved' : 'ok';
  } catch {
    return 'noAnswer';
  }
}
