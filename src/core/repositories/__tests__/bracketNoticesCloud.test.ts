/**
 * Lesen der Folgen-Hinweise (`bracket_notices`, B2b hf-xos.14): nur für die Turnierleitung lesbar (RLS `manageLifecycle`, Migration
 * 20261110_006). Erwartungen aus @TM-075 („bleibt für Olli und Maria sichtbar“) und dem Ausschluss für Tom: kein Recht (`42501`)
 * oder fehlende Tabelle ist kein Fehler, sondern „unbekannt“ (`undefined`), der letzte Stand bleibt.
 */
import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../../../types/supabase';
import { RepositoryError } from '../../errors';
import { testUuid } from '../../../test/testIds';
import { readBracketNotices } from '../bracketNoticesCloud';
import { resetReportedOnceForTest } from '../reportOnce';
import { captureFeatureError } from '../../../lib/sentry';

vi.mock('../../../lib/sentry', () => ({ captureFeatureError: vi.fn() }));

type Antwort = { data: unknown; error: { code?: string; message: string } | null };

function client(antwort: Antwort) {
  const order = vi.fn(() => Promise.resolve(antwort));
  const eq = vi.fn(() => ({ order }));
  const select = vi.fn(() => ({ eq }));
  const from = vi.fn(() => ({ select }));
  return { client: { from } as unknown as SupabaseClient<Database>, from, select, eq };
}

const zeile = {
  id: 7, tournament_id: 'cup', match_id: testUuid(104), side: 'A', kind: 'started_follow_up',
  origin_team_id: testUuid(3), current_team_id: testUuid(1), created_at: '2026-12-17T10:00:00Z', resolved_at: null, resolved_by: null,
};

describe('readBracketNotices (@TM-156, @TM-075)', () => {
  it('@TM-156 eine Zeile wird zum Hinweis: Art, Seite, Herkunfts- und aktuelles Team; offen ohne resolvedAt', async () => {
    const k = client({ data: [zeile], error: null });
    const liste = await readBracketNotices(k.client, 'cup');
    expect(k.from).toHaveBeenCalledWith('bracket_notices');
    expect(k.eq).toHaveBeenCalledWith('tournament_id', 'cup');
    expect(liste).toEqual([{ id: 7, matchId: testUuid(104), side: 'A', kind: 'started_follow_up', originTeamId: testUuid(3), currentTeamId: testUuid(1), createdAt: '2026-12-17T10:00:00Z' }]);
  });

  it('@TM-156 kein Sieger mehr: origin_team_id NULL → kein originTeamId; erledigt trägt resolvedAt', async () => {
    const k = client({ data: [{ ...zeile, origin_team_id: null, resolved_at: '2026-12-17T10:05:00Z' }], error: null });
    const [eintrag] = (await readBracketNotices(k.client, 'cup')) ?? [];
    expect(eintrag).toBeDefined();
    expect(eintrag).not.toHaveProperty('originTeamId');
    expect(eintrag?.resolvedAt).toBe('2026-12-17T10:05:00Z');
  });

  it('Gegenbeispiel Helfer/Monitor (42501) und fehlende Tabelle: undefined, nie ein Fehlerbild', async () => {
    expect(await readBracketNotices(client({ data: null, error: { code: '42501', message: 'denied' } }).client, 'cup')).toBeUndefined();
    expect(await readBracketNotices(client({ data: null, error: { code: '42P01', message: 'missing' } }).client, 'cup')).toBeUndefined();
  });

  it('anderer Fehler wirft RepositoryError (der Hook behält den letzten Stand)', async () => {
    await expect(readBracketNotices(client({ data: null, error: { code: '57014', message: 'timeout' } }).client, 'cup')).rejects.toBeInstanceOf(RepositoryError);
  });

  // Umgedreht durch @TM-183 (Bauplan B0.2): früher machte eine unbekannte Art die ganze Antwort ungültig.
  it('@TM-183 eine Zeile mit unbekannter Art wird übersprungen, die bekannte bleibt; offene werden gezählt und einmal gemeldet', async () => {
    resetReportedOnceForTest();
    vi.mocked(captureFeatureError).mockClear();
    const zeilen = [zeile, { ...zeile, id: 8, kind: 'zukunft' }, { ...zeile, id: 9, kind: 'zukunft', resolved_at: '2026-12-17T10:05:00Z' }];
    const erst = await readBracketNotices(client({ data: zeilen, error: null }).client, 'cup');
    await readBracketNotices(client({ data: zeilen, error: null }).client, 'cup');
    expect(erst?.map((h) => h.id)).toEqual([7]);
    expect(erst?.unbekanntOffen).toBe(1);
    expect(captureFeatureError).toHaveBeenCalledTimes(1);
  });

  it('@TM-183 Gegenbeispiel: eine kaputte Zeile bekannter Art macht die Antwort weiter ungültig', async () => {
    await expect(readBracketNotices(client({ data: [{ ...zeile, side: 'C' }], error: null }).client, 'cup')).rejects.toBeInstanceOf(RepositoryError);
  });
});
