/**
 * Erledigen eines Folgen-Hinweises (`resolve_bracket_notice`, B2b hf-xos.14; Server: Recht manageLifecycle, zweiter Aufruf
 * `ALREADY_RESOLVED`, unbekannte Id ebenfalls `42501`). Erwartungen aus @TM-076 (so belassen) und dem Gegenfall „Maria hat den
 * Hinweis eben erledigt“: nie ein Fehlerbild für Fälle, in denen der Hinweis schon weg ist.
 */
import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../../../types/supabase';
import { resolveBracketNotice } from '../bracketNoticesRpc';

function client(antwort: { data: unknown; error: { code?: string; message: string } | null } | Error) {
  const rpc = vi.fn(() => (antwort instanceof Error ? Promise.reject(antwort) : Promise.resolve(antwort)));
  return { client: { rpc } as unknown as SupabaseClient<Database>, rpc };
}

describe('resolveBracketNotice (@TM-076)', () => {
  it('@TM-076 Erfolg: ruft resolve_bracket_notice mit der Kennung → ok', async () => {
    const k = client({ data: { status: 'ok' }, error: null });
    expect(await resolveBracketNotice(k.client, 7)).toBe('ok');
    expect(k.rpc).toHaveBeenCalledWith('resolve_bracket_notice', { p_notice_id: 7 });
  });

  it('Gegenfall Maria war schneller (ALREADY_RESOLVED): alreadyResolved, kein Fehler', async () => {
    expect(await resolveBracketNotice(client({ data: { status: 'ok', code: 'ALREADY_RESOLVED' }, error: null }).client, 7)).toBe('alreadyResolved');
  });

  it('Gegenfall Hinweis weg / kein Recht (42501, auch bei unbekannter Id): gone', async () => {
    expect(await resolveBracketNotice(client({ data: null, error: { code: '42501', message: 'x' } }).client, 7)).toBe('gone');
  });

  it('Gegenfall ohne Netz oder Serverfehler: noAnswer (Tasten bleiben, nichts verschwindet still)', async () => {
    expect(await resolveBracketNotice(client(new Error('offline')).client, 7)).toBe('noAnswer');
    expect(await resolveBracketNotice(client({ data: null, error: { code: '57014', message: 'timeout' } }).client, 7)).toBe('noAnswer');
    expect(await resolveBracketNotice(null, 7)).toBe('noAnswer');
  });
});
