/**
 * @LZ-102 Klärungen am Server: gelesen werden nur die offenen dieses Turniers; „Erledigt“ ruft `resolve_clarification`, und die
 * Antworten werden unterschieden (Migration 20261110_006). Der Server-Ersatz filtert wirklich und kennt nur den echten Funktionsnamen.
 */
import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../../../types/supabase';
import { readClarifications } from '../clarificationsCloud';
import { resolveClarification } from '../clarificationsRpc';

type Row = Record<string, unknown>;
const row = (id: number, tournament_id: string, resolved_at: string | null): Row => ({
  id, tournament_id, resolved_at, kind: 'complete_group', conflict_code: 'STALE_VERSION', group_id: 'B', match_id: null,
  created_at: '2026-12-30T11:32:00Z',
});

function tabelle(rows: Row[]) {
  return {
    from: (name: string) => {
      let auswahl = name === 'clarifications' ? rows : [];
      const abfrage = {
        select: () => abfrage,
        eq: (spalte: string, wert: unknown) => { auswahl = auswahl.filter((r) => r[spalte] === wert); return abfrage; },
        is: (spalte: string, wert: unknown) => { auswahl = auswahl.filter((r) => r[spalte] === wert); return abfrage; },
        order: () => Promise.resolve({ data: auswahl, error: null }),
      };
      return abfrage;
    },
  } as unknown as SupabaseClient<Database>;
}

function funktion(antwort: { data?: unknown; error?: { code: string; message: string } }) {
  const aufrufe: unknown[][] = [];
  const client = {
    rpc: (name: string, args: unknown) => {
      aufrufe.push([name, args]);
      return Promise.resolve(name === 'resolve_clarification'
        ? { data: antwort.data ?? null, error: antwort.error ?? null }
        : { data: null, error: { code: 'PGRST202', message: 'unbekannte Funktion' } });
    },
  } as unknown as SupabaseClient<Database>;
  return { client, aufrufe };
}

describe('@LZ-102 offene Klärungen lesen', () => {
  const rows = [row(1, 'cup', null), row(2, 'anderer-cup', null), row(3, 'cup', '2026-12-30T12:00:00Z')];

  it('nur die des Turniers und nur offene', async () => {
    const gelesen = await readClarifications(tabelle(rows), 'cup');
    expect(gelesen?.map((k) => k.id)).toEqual([1]);
  });
});

describe('@LZ-102 Klärung erledigen', () => {
  it('ruft resolve_clarification mit p_id', async () => {
    const { client, aufrufe } = funktion({ data: { status: 'ok' } });
    expect(await resolveClarification(client, 7)).toBe('ok');
    expect(aufrufe).toEqual([['resolve_clarification', { p_id: 7 }]]);
  });

  it.each([
    { antwort: { data: { status: 'ok', code: 'ALREADY_RESOLVED' } }, erwartet: 'alreadyResolved' },
    { antwort: { error: { code: '42501', message: 'keine Berechtigung' } }, erwartet: 'gone' },
    { antwort: { error: { code: 'PGRST000', message: 'gestört' } }, erwartet: 'noAnswer' },
  ])('Antwort $erwartet', async ({ antwort, erwartet }) => {
    expect(await resolveClarification(funktion(antwort).client, 7)).toBe(erwartet);
  });
});
