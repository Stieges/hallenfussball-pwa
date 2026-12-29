/**
 * Ohne Konto: Festlegung nach „beide nicht angetreten“ vom Speichern bis zur Anzeige (hf-pt8f, PR 3). Echter Speicher,
 * echte Engine und Befehle; nur der TournamentService reicht an das echte LocalStorageRepository durch. @TM-231, @TM-234.
 */
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { createElement, type ReactNode } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { MatchUpdate } from '../../core/models/types';

const kv = vi.hoisted(() => new Map<string, string>());
const service = vi.hoisted(() => ({ load: vi.fn(), updateMatches: vi.fn(), save: vi.fn() }));
const repos = vi.hoisted(() => {
  const tournamentRepository: { fillMissingKoSides?: () => Promise<void> } = {};
  return { tournamentRepository, isRealtimeEnabled: false };
});
vi.mock('../../core/utils/safeStorage', () => ({
  safeLocalStorage: {
    getItem: (key: string) => kv.get(key) ?? null,
    setItem: (key: string, value: string) => { kv.set(key, value); },
    removeItem: (key: string) => { kv.delete(key); },
    getIsAvailable: () => true,
  },
}));
vi.mock('../../core/services/TournamentService', () => {
  class MockTournamentService {
    loadTournament = service.load;
    updateTournament = service.save;
    schedule = { updateMatches: service.updateMatches };
  }
  return { TournamentService: MockTournamentService };
});
vi.mock('../../core/contexts/RepositoryContext', () => ({ useRepositories: () => repos }));
vi.mock('../useRealtimeTournament', () => ({ useRealtimeTournament: () => ({ isConnected: false, status: 'disconnected' }) }));
vi.mock('../useActorRole', () => ({ useActorRole: () => 'leitung' }));

import type { Tournament } from '../../types/tournament';
import { LocalStorageRepository } from '../../core/repositories/LocalStorageRepository';
import { pendingSlot } from '../../core/models/matchSlot';
import { MatchCommands } from '../../core/match/client';
import { enqueueKo } from '../koResolutionQueue';
import { TeamIdSchema } from '../../core/models/schemas/MatchSlotSchema';
import { MatchEngineContext } from '../../features/match-engine/matchEngineContextInstance';
import { useScheduleForfeit } from '../../features/tournament-management/hooks/useScheduleForfeit';
import { readAdvancementLocalState } from '../advancementLocalState';
import { useTournamentManager } from '../useTournamentManager';
import { createMockMatch } from '../../test/factories';
import { slots, vs } from '../../test/matchSlotFixtures';
import { FC_NORD, FINALE, GAST, HALBFINALE_1, HF1_ID, SPIEL_7, SV_SUED, makeScheduleEngine, scheduleTournament, settle, type ScheduleEngine } from '../../test/scheduleEngineHarness';

// GAST spielt im Szenario „DJK Berg“, SV_SUED steht fest im Finale.
const BERG = GAST;
const SIEGER = { kind: 'matchResult' as const, matchId: HF1_ID, role: 'winner' as const };
const EMPTY = scheduleTournament();

function turnier(id: string): Tournament {
  const finale = createMockMatch({ id: FINALE, matchNumber: 12, group: undefined, phase: 'final', isFinal: true, finalType: 'final', ...slots(pendingSlot(SIEGER), { kind: 'team', teamId: TeamIdSchema.parse(SV_SUED) }), matchStatus: 'scheduled' });
  return { ...scheduleTournament({ [HALBFINALE_1]: { id: HF1_ID, ...vs(FC_NORD, BERG) } }, [finale]), id, sportId: 'football-indoor' };
}

describe('Weiterkommen festlegen ohne Konto (@TM-231, @TM-234)', () => {
  let h: ScheduleEngine;
  let repo: LocalStorageRepository;
  const id = 'T-festlegung';

  beforeEach(async () => {
    kv.clear();
    repo = new LocalStorageRepository({ viewer: 'guest' });
    await repo.save(turnier(id));
    delete repos.tournamentRepository.fillMissingKoSides;
    service.load.mockReset().mockImplementation(() => repo.get(id));
    service.updateMatches.mockReset().mockImplementation((tournamentId: string, updates: MatchUpdate[]) => repo.updateMatches(tournamentId, updates));
    service.save.mockReset().mockImplementation((t: Tournament) => repo.save(t));
    vi.stubGlobal('indexedDB', new IDBFactory());
    h = await makeScheduleEngine('guest');
  });
  afterEach(() => {
    h.engine.stop();
    vi.unstubAllGlobals();
  });

  async function mount() {
    const view = renderHook(() => {
      const manager = useTournamentManager(id);
      const forfeit = useScheduleForfeit({ tournament: manager.tournament ?? EMPTY, showWarning: vi.fn() });
      return { manager, forfeit };
    }, { wrapper: ({ children }: { children: ReactNode }) => createElement(MatchEngineContext.Provider, { value: h.value }, children) });
    await act(async () => { await settle(); });
    await act(async () => { await settle(); });
    return view;
  }
  type Screen = Awaited<ReturnType<typeof mount>>;
  const shown = (screen: Screen, matchId: string) => screen.result.current.manager.tournament?.matches.find((m) => m.id === matchId);
  const storedMatch = async (matchId: string) => (await repo.get(id))?.matches.find((m) => m.id === matchId);

  async function bedienen(screen: Screen, run: 'mark' | 'revoke', answer: string): Promise<void> {
    let done: Promise<boolean> = Promise.resolve(false);
    await act(async () => {
      const f = screen.result.current.forfeit;
      done = run === 'mark' ? f.markForfeit(HF1_ID) : f.revokeForfeit(HF1_ID);
      for (let i = 0; i < 100 && !screen.result.current.forfeit.prompt; i++) { await settle(1); }
    });
    await act(async () => {
      screen.result.current.forfeit.answerPrompt(answer);
      expect(await done).toBe(true);
      await settle();
    });
  }

  async function festlegen(screen: Screen): Promise<void> {
    const tournament = screen.result.current.manager.tournament ?? EMPTY;
    const localState = await readAdvancementLocalState(h.value, tournament, HF1_ID);
    const result = await repo.setAdvancement(id, { matchId: HF1_ID, choice: { teamId: TeamIdSchema.parse(BERG) }, reason: 'Los', localState });
    expect(result).toEqual({ status: 'ok', alreadyApplied: false });
  }

  it('@TM-231 @TM-234: festlegen, neu laden, zurücknehmen, erneut „beide“, neu festlegen; ein anderes Speichern lässt die Festlegung stehen', async () => {
    const erst = await mount();
    await bedienen(erst, 'mark', 'both');
    expect(shown(erst, FINALE)?.slotA).toEqual(pendingSlot(SIEGER));
    await festlegen(erst);
    erst.unmount();

    const screen = await mount();
    expect(shown(screen, FINALE)?.slotA).toEqual({ kind: 'team', teamId: BERG, resolvedFrom: SIEGER });
    expect(shown(screen, HF1_ID)).toMatchObject({ advanceTeamId: BERG, forfeitAbsent: 'both' });

    await bedienen(screen, 'revoke', 'yes');
    expect(shown(screen, FINALE)?.slotA).toEqual(pendingSlot(SIEGER));
    expect(shown(screen, HF1_ID)?.advanceTeamId).toBeUndefined();

    await bedienen(screen, 'mark', 'both');
    expect(shown(screen, FINALE)?.slotA).toEqual(pendingSlot(SIEGER));
    expect(shown(screen, HF1_ID)?.advanceTeamId).toBeUndefined();

    await festlegen(screen);
    screen.unmount();
    const wieder = await mount();
    expect(shown(wieder, HF1_ID)?.advanceTeamId).toBe(BERG);

    await act(async () => {
      const t = wieder.result.current.manager.tournament ?? EMPTY;
      await wieder.result.current.manager.handleTournamentUpdate({ ...t, matches: t.matches.map((m) => (m.id === SPIEL_7 ? { ...m, field: 2 } : m)) });
      await settle();
    });
    expect((await storedMatch(SPIEL_7))?.field).toBe(2);
    expect((await storedMatch(HF1_ID))?.localAdvance).toMatchObject({ teamId: BERG, reason: 'Los' });
    expect((await storedMatch(HF1_ID))?.advanceTeamId).toBeUndefined();
    expect(shown(wieder, HF1_ID)?.advanceTeamId).toBe(BERG);
  });

  it('@ET-072: Platz 3 gewertet und festgelegt, Wertung zurück, Halbfinale 1 korrigiert → „FC Nord gegen SV Süd“, nicht gewertet', async () => {
    const PLATZ3 = 'platz-3';
    const VERLIERER = { kind: 'matchResult' as const, matchId: HF1_ID, role: 'loser' as const };
    const base = turnier(id);
    const platz3 = createMockMatch({ id: PLATZ3, matchNumber: 13, group: undefined, phase: 'final', isFinal: true, finalType: 'thirdPlace', ...slots(pendingSlot(VERLIERER), { kind: 'team', teamId: TeamIdSchema.parse(SV_SUED) }), matchStatus: 'scheduled' });
    await repo.save({ ...base, matches: [...base.matches, platz3] });
    const ctx = { matchId: HF1_ID, teamAId: FC_NORD, teamBId: BERG };
    const commands = new MatchCommands({ engine: h.engine, store: h.store, sender: h.sender, accountId: 'guest' });
    const screen = await mount();

    // Ergebnis wie im Spielplan eintragen: die Folgespiele werden nach dem Eintrag besetzt
    const halbfinale = async (command: () => Promise<string | null | undefined>): Promise<string> => {
      let eventId = '';
      await act(async () => {
        await h.engine.ensureMatch(HF1_ID, ctx, id);
        eventId = (await command()) ?? '';
        enqueueKo('guest', id, { eventId, matchId: HF1_ID });
        await settle();
      });
      return eventId;
    };
    const lautet = () => shown(screen, PLATZ3);
    const erstes = await halbfinale(() => commands.enterResult(HF1_ID, ctx, 'leitung', { [FC_NORD]: 2, [BERG]: 1 }, undefined, true));
    expect(lautet()?.slotA).toEqual({ kind: 'team', teamId: BERG, resolvedFrom: VERLIERER });

    const platz3Bedienen = async (run: 'mark' | 'revoke', answer: string) => {
      let done: Promise<boolean> = Promise.resolve(false);
      await act(async () => {
        const f = screen.result.current.forfeit;
        done = run === 'mark' ? f.markForfeit(PLATZ3) : f.revokeForfeit(PLATZ3);
        for (let i = 0; i < 100 && !screen.result.current.forfeit.prompt; i++) { await settle(1); }
      });
      await act(async () => { screen.result.current.forfeit.answerPrompt(answer); expect(await done).toBe(true); await settle(); });
    };
    await platz3Bedienen('mark', 'both');
    const localState = await readAdvancementLocalState(h.value, screen.result.current.manager.tournament ?? EMPTY, PLATZ3);
    await act(async () => {
      expect(await repo.setAdvancement(id, { matchId: PLATZ3, choice: { teamId: TeamIdSchema.parse(BERG) }, reason: 'Los', localState }))
        .toEqual({ status: 'ok', alreadyApplied: false });
    });

    await platz3Bedienen('revoke', 'yes');
    await halbfinale(() => commands.correct(HF1_ID, ctx, 'leitung', { [FC_NORD]: 1, [BERG]: 2 }, 'Tor falsch', erstes, { knockout: true }));

    expect(lautet()?.slotA).toEqual({ kind: 'team', teamId: FC_NORD, resolvedFrom: VERLIERER });
    expect(lautet()?.slotB).toEqual({ kind: 'team', teamId: SV_SUED });
    expect(lautet()).toMatchObject({ matchStatus: 'scheduled' });
    expect(lautet()?.decidedBy).toBeUndefined();
    expect(lautet()?.advanceTeamId).toBeUndefined();
    expect((await storedMatch(PLATZ3))?.slotA).toEqual({ kind: 'team', teamId: FC_NORD, resolvedFrom: VERLIERER });
  });
});
