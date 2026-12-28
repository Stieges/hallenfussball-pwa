/**
 * Ohne Konto rechnet das Weiterrücken mit dem Eintrag des Geräts (`localAdvance`), nie mit den Server-Feldern am Spiel
 * (hf-pt8f, @TM-231, @TM-234; Review #804 K1). Echter Store/Engine/Befehle.
 */
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { createElement, type ReactNode } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';

const kv = vi.hoisted(() => new Map<string, string>());
vi.mock('../../core/utils/safeStorage', () => ({
  safeLocalStorage: {
    getItem: (key: string) => kv.get(key) ?? null,
    setItem: (key: string, value: string) => { kv.set(key, value); },
    removeItem: (key: string) => { kv.delete(key); },
    getIsAvailable: () => true,
  },
}));

import type { Match, Tournament } from '../../types/tournament';
import type { MatchUpdate } from '../../core/models/types';
import type { LocalAdvance } from '../../core/models/advancement';
import { MatchCommands } from '../../core/match/client';
import { pendingSlot, teamSlot } from '../../core/models/matchSlot';
import { TeamIdSchema } from '../../core/models/schemas/MatchSlotSchema';
import { MatchEngineContext } from '../../features/match-engine/matchEngineContextInstance';
import { enqueueKo, readKoQueue } from '../koResolutionQueue';
import { useKoResolutionAfterAck } from '../useKoResolutionAfterAck';
import { createMockMatch } from '../../test/factories';
import { slots, vs } from '../../test/matchSlotFixtures';
import { FC_NORD, FINALE, GAST, HALBFINALE_1, HF1_ID, SV_SUED, makeScheduleEngine, scheduleTournament, settle, type ScheduleEngine } from '../../test/scheduleEngineHarness';

// GAST spielt im Szenario „DJK Berg“, SV_SUED steht fest im Finale.
const BERG = TeamIdSchema.parse(GAST);
const NORD = TeamIdSchema.parse(FC_NORD);
const SIEGER = { kind: 'matchResult' as const, matchId: HF1_ID, role: 'winner' as const };
const CTX_HF1 = { matchId: HF1_ID, teamAId: FC_NORD, teamBId: BERG };
const ID = 'T-festlegung';

/** Die gespeicherte Zeile von Halbfinale 1 trägt ein fremdes `advanceTeamId` (Rest eines Server-Stands). */
function turnier(localAdvance: LocalAdvance): Tournament {
  const finale: Match = createMockMatch({ id: FINALE, matchNumber: 12, group: undefined, phase: 'final', isFinal: true, ...slots(pendingSlot(SIEGER), teamSlot(SV_SUED)), matchStatus: 'scheduled' });
  const hf1 = { id: HF1_ID, ...vs(FC_NORD, BERG), isFinal: true, phase: 'semifinal' as const, group: undefined, advanceTeamId: NORD, localAdvance };
  return { ...scheduleTournament({ [HALBFINALE_1]: hf1 }, [finale]), id: ID, sportId: 'football-indoor' };
}

describe('useKoResolutionAfterAck ohne Konto: die Festlegung des Geräts zählt', () => {
  let h: ScheduleEngine;

  beforeEach(async () => {
    kv.clear();
    vi.stubGlobal('indexedDB', new IDBFactory());
    h = await makeScheduleEngine('guest');
  });
  afterEach(() => {
    h.engine.stop();
    vi.unstubAllGlobals();
  });

  async function verarbeiten(localAdvanceFor: (forfeitEventId: string) => LocalAdvance) {
    const commands = new MatchCommands({ engine: h.engine, store: h.store, sender: h.sender, accountId: 'guest' });
    await h.engine.ensureMatch(HF1_ID, CTX_HF1, ID);
    const eventId = (await commands.forfeit(HF1_ID, CTX_HF1, 'leitung', 'both', { a: 0, b: 0 })) ?? '';
    await settle();
    enqueueKo('guest', ID, { eventId, matchId: HF1_ID });
    const updates = vi.fn<(u: MatchUpdate[]) => void>();
    const tournament = turnier(localAdvanceFor(eventId));
    renderHook(() => useKoResolutionAfterAck(tournament, updates), {
      wrapper: ({ children }: { children: ReactNode }) => createElement(MatchEngineContext.Provider, { value: h.value }, children),
    });
    await act(async () => { await settle(); });
    expect(readKoQueue('guest', ID)).toHaveLength(0); // verarbeitet, nicht liegen geblieben
    return updates;
  }

  it('@TM-231: „beide“ und auf dem Gerät DJK Berg festgelegt → DJK Berg steht im Finale', async () => {
    const updates = await verarbeiten((forfeitEventId) => ({ teamId: BERG, forfeitEventId, reason: 'Los' }));
    expect(updates).toHaveBeenLastCalledWith([{ id: FINALE, slotA: { kind: 'team', teamId: BERG, resolvedFrom: SIEGER } }]);
  });

  it('@TM-234: ein Eintrag zu einer früheren Wertung besetzt nichts', async () => {
    const updates = await verarbeiten(() => ({ teamId: BERG, forfeitEventId: 'frueher', reason: 'Los' }));
    expect(updates).not.toHaveBeenCalled();
  });
});
