/**
 * @ET-065, @EK-010: Das Lade-Ergebnis enthält auch Spiele OHNE Ereignisse, und Tore, Stand und „ohne Nummer“ stammen aus
 * demselben Spielzustand (hf-9ld9) – nicht aus dem Stand in der Turnierkopie.
 */
import 'fake-indexeddb/auto';
import { describe, expect, it, vi } from 'vitest';
import type { Tournament } from '../../../types/tournament';
import { ClockSync, LocalMatchStore, MatchCommands, MatchEngine } from '../../../core/match/client';
import { looseVs } from '../../../test/matchSlotFixtures';
import type { MatchEngineContextValue } from '../matchEngineContextInstance';
import { loadEngineEventsForExport } from '../loadEngineEventsForExport';

vi.mock('../../../lib/supabase', () => ({ isSupabaseConfigured: false, supabase: null }));

const MATCH_ID = 'match-ohne-nummer';
const ctx = { matchId: MATCH_ID, teamAId: 'teama', teamBId: 'teamb' };

const turnier = {
  id: 'tour-ohne-nummer',
  matches: [{ id: MATCH_ID, ...looseVs('teama', 'teamb'), round: 1, field: 1, matchNumber: 1 }],
  teams: [{ id: 'teama', name: 'Heim' }, { id: 'teamb', name: 'Gast' }],
  groupPhaseGameDuration: 20,
} as unknown as Tournament;

async function kontext(): Promise<{ context: MatchEngineContextValue; commands: MatchCommands }> {
  const store = new LocalMatchStore();
  const clock = new ClockSync(() => Promise.resolve(1_790_000_000_000), () => 1_790_000_000_000, { get: () => null, set: () => undefined });
  const engine = new MatchEngine({
    store, clock, sender: { start: vi.fn().mockResolvedValue(undefined), stop: vi.fn() },
    fetchConfirmed: () => Promise.resolve({ events: [], newWatermark: 0 }), now: () => 1_790_000_000_000,
  });
  await engine.start('guest');
  await engine.ensureMatch(MATCH_ID, ctx);
  const commands = new MatchCommands({ engine, store, sender: { kick: vi.fn().mockResolvedValue(undefined) }, accountId: 'guest' });
  return { context: { engine, clock, accountId: 'guest' } as unknown as MatchEngineContextValue, commands };
}

describe('loadEngineEventsForExport – Spiel ohne Ereignisse (@ET-065)', () => {
  it('direkt 3:1 eingetragen: Spiel steht mit leerer Liste und „ohne Nummer“ 3 und 1 im Ergebnis', async () => {
    const { context, commands } = await kontext();
    await commands.enterResult(MATCH_ID, ctx, 'leitung', { teama: 3, teamb: 1 }, undefined, false);

    const loaded = await loadEngineEventsForExport(turnier, context);

    expect(loaded.get(MATCH_ID)).toEqual([]);
    expect(loaded.goalFacts?.get(MATCH_ID)).toEqual({ forfeit: false, skipped: false, missing: { teama: 3, teamb: 1 } });
  });
});
