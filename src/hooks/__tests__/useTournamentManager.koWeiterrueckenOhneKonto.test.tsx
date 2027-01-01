/**
 * Ohne Konto: Der Sieger rückt nach jedem Spielende weiter, auch aus dem Cockpit (@TM-017), und die Besetzung übersteht
 * Neuladen und Speicherfehler (@TM-250). Fortsetzen leert die Folgeseiten wieder (@TM-160).
 * Echter Store, Engine, Befehle (wie das Cockpit: `sharedMatchCommands`) und `useTournamentManager`; nur TournamentService gemockt.
 */
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { createElement, type ReactNode } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';

const kv = vi.hoisted(() => new Map<string, string>());
const service = vi.hoisted(() => ({ load: vi.fn(), updateMatches: vi.fn() }));
const repos = vi.hoisted(() => ({ tournamentRepository: {}, isRealtimeEnabled: false }));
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
    updateTournament = vi.fn();
    schedule = { updateMatches: service.updateMatches };
  }
  return { TournamentService: MockTournamentService };
});
vi.mock('../../core/contexts/RepositoryContext', () => ({ useRepositories: () => repos }));
vi.mock('../useRealtimeTournament', () => ({ useRealtimeTournament: () => ({ isConnected: false, status: 'disconnected' }) }));
vi.mock('../useActorRole', () => ({ useActorRole: () => 'leitung' }));

import type { Match, Tournament } from '../../types/tournament';
import type { MatchUpdate } from '../../core/models/types';
import type { MatchCommands } from '../../core/match/client';
import type { MatchContext, MatchRules } from '../../core/match';
import { RULES } from '../../core/match/client/__tests__/fixtures';
import { pendingSlot, teamSlot } from '../../core/models/matchSlot';
import { MatchEngineContext } from '../../features/match-engine/matchEngineContextInstance';
import { sharedMatchCommands } from '../../features/match-engine/sharedMatchCommands';
import { buildValidMatches } from '../engineMatchModel';
import { readKoQueue } from '../koResolutionQueue';
import { applySlotUpdates } from '../koSlotResolution';
import { useTournamentManager } from '../useTournamentManager';
import { createMockMatch } from '../../test/factories';
import { vs } from '../../test/matchSlotFixtures';
import { FC_NORD, FINALE, GAST, HALBFINALE_1, HEIM, HF1_ID, SV_SUED, makeScheduleEngine, scheduleTournament, settle, type ScheduleEngine } from '../../test/scheduleEngineHarness';

const PLATZ_3 = 'platz-3';
const SIEGER = { kind: 'matchResult' as const, matchId: HF1_ID, role: 'winner' as const };
const VERLIERER = { kind: 'matchResult' as const, matchId: HF1_ID, role: 'loser' as const };

function turnier(id: string): Tournament {
  const ko = (matchId: string, matchNumber: number, phase: 'final' | 'thirdPlace', slotA: Match['slotA'], team: string): Match =>
    createMockMatch({ id: matchId, matchNumber, group: undefined, phase, isFinal: true, slotA, slotB: teamSlot(team), matchStatus: 'scheduled' });
  const extra = [ko(PLATZ_3, 12, 'thirdPlace', pendingSlot(VERLIERER), FC_NORD), ko(FINALE, 13, 'final', pendingSlot(SIEGER), SV_SUED)];
  return { ...scheduleTournament({ [HALBFINALE_1]: { id: HF1_ID, ...vs(HEIM, GAST) } }, extra), id, sportId: 'football-indoor' };
}

const KO: MatchRules = { ...RULES, sections: 1, knockout: true, tiebreak: 'shootout', overtimeSeconds: 300, shootersPerTeam: 1 };

let testNummer = 0;

describe('Weiterrücken ohne Konto', () => {
  let h: ScheduleEngine;
  let stored: Tournament;
  let id: string;

  beforeEach(async () => {
    kv.clear();
    testNummer += 1;
    id = `TW-${testNummer}`;
    stored = turnier(id);
    service.load.mockReset().mockImplementation(async () => stored);
    service.updateMatches.mockReset().mockImplementation(async (_tournamentId: string, updates: MatchUpdate[]) => {
      stored = applySlotUpdates(stored, updates);
    });
    vi.stubGlobal('indexedDB', new IDBFactory());
    h = await makeScheduleEngine('guest');
  });
  afterEach(() => {
    h.engine.stop();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const wrapper = ({ children }: { children: ReactNode }) => createElement(MatchEngineContext.Provider, { value: h.value }, children);

  async function mount() {
    const view = renderHook(() => useTournamentManager(id), { wrapper });
    await act(async () => { await settle(); });
    await act(async () => { await settle(); });
    return view;
  }

  /** Spielt Halbfinale 1 wie das Cockpit: Anpfiff, dann `spiel`. */
  async function cockpit(spiel: (cmd: MatchCommands, ctx: MatchContext) => Promise<unknown>, rules: MatchRules = KO, account = h): Promise<void> {
    const entry = buildValidMatches(stored).find((candidate) => candidate.externalId === HF1_ID);
    if (!entry) { throw new Error('Halbfinale 1 ohne Paarung'); }
    const cmd = sharedMatchCommands(account.value);
    await act(async () => {
      await account.engine.ensureMatch(entry.matchId, entry.ctx, id);
      await cmd.start(entry.matchId, entry.ctx, 'leitung', rules);
      await spiel(cmd, entry.ctx);
      await settle();
    });
  }

  const tor = (cmd: MatchCommands, ctx: MatchContext, team: 'A' | 'B') => cmd.goal(ctx.matchId, ctx, 'leitung', team === 'A' ? ctx.teamAId : ctx.teamBId, false);
  const seiteA = (matchId: string) => stored.matches.find((m) => m.id === matchId)?.slotA;
  const offen = { finale: pendingSlot(SIEGER), platz3: pendingSlot(VERLIERER) };

  function erwarte(sieger: string, verlierer: string): void {
    expect(seiteA(FINALE)).toMatchObject({ kind: 'team', teamId: sieger });
    expect(seiteA(PLATZ_3)).toMatchObject({ kind: 'team', teamId: verlierer });
  }
  function erwarteOffen(): void {
    expect(seiteA(FINALE)).toEqual(offen.finale);
    expect(seiteA(PLATZ_3)).toEqual(offen.platz3);
  }

  it('@TM-017 Abpfiff: Sieger und Verlierer rücken weiter', async () => {
    await mount();
    await cockpit(async (cmd, ctx) => { await tor(cmd, ctx, 'A'); await cmd.finish(ctx.matchId, ctx, 'leitung'); });
    erwarte(HEIM, GAST);
    expect(readKoQueue('guest', id)).toEqual([]);
  });

  it('@TM-017 Golden Goal in der Verlängerung: rückt weiter', async () => {
    await mount();
    await cockpit(async (cmd, ctx) => {
      await cmd.finish(ctx.matchId, ctx, 'leitung');
      await cmd.startSection(ctx.matchId, ctx, 'leitung');
      await tor(cmd, ctx, 'B');
    }, { ...KO, tiebreak: 'goldenGoal' });
    erwarte(GAST, HEIM);
  });

  it('@TM-017 Strafstoßschießen: erst mit dem Ende des Schießens rückt der Sieger weiter', async () => {
    await mount();
    await cockpit(async (cmd, ctx) => {
      await cmd.finish(ctx.matchId, ctx, 'leitung');
      await cmd.recordShot(ctx.matchId, ctx, 'leitung', ctx.teamAId, false);
      await cmd.recordShot(ctx.matchId, ctx, 'leitung', ctx.teamBId, true);
      await settle();
      erwarteOffen();
      await cmd.endShootout(ctx.matchId, ctx, 'leitung');
    });
    erwarte(GAST, HEIM);
  });

  it('Gegenbeispiel: Gleichstand ohne Entscheidung rückt nicht weiter', async () => {
    await mount();
    await cockpit(async (cmd, ctx) => { await cmd.finish(ctx.matchId, ctx, 'leitung'); }, { ...KO, tiebreak: null });
    expect(h.engine.view(HF1_ID)?.result.state.status).toBe('decision_pending');
    erwarteOffen();
    expect(service.updateMatches).not.toHaveBeenCalled();
  });

  it('@TM-160 „Spiel fortsetzen“ nach dem Abpfiff: die Folgespiele zeigen wieder die Herkunft', async () => {
    await mount();
    await cockpit(async (cmd, ctx) => { await tor(cmd, ctx, 'A'); await cmd.finish(ctx.matchId, ctx, 'leitung'); });
    erwarte(HEIM, GAST);
    await act(async () => {
      const entry = buildValidMatches(stored).find((candidate) => candidate.externalId === HF1_ID);
      if (!entry) { throw new Error('Halbfinale 1 ohne Paarung'); }
      await sharedMatchCommands(h.value).reopen(entry.matchId, entry.ctx, 'leitung', { clockMs: 1000, at: h.engine.serverNow() });
      await settle();
    });
    erwarteOffen();
  });

  it('Gegenbeispiel mit Konto: das Cockpit merkt nichts vor und schreibt keine Besetzung', async () => {
    const konto = await makeScheduleEngine();
    await cockpit(async (cmd, ctx) => { await tor(cmd, ctx, 'A'); await cmd.finish(ctx.matchId, ctx, 'leitung'); }, KO, konto);
    expect(readKoQueue(konto.value.accountId, id)).toEqual([]);
    expect(service.updateMatches).not.toHaveBeenCalled();
    konto.engine.stop();
  });

  const abpfiffHeim = () => cockpit(async (cmd, ctx) => { await tor(cmd, ctx, 'A'); await cmd.finish(ctx.matchId, ctx, 'leitung'); });

  it('@TM-250 Neuladen, bevor die Besetzung gespeichert ist: nach dem Öffnen wird nachbesetzt', async () => {
    service.updateMatches.mockImplementationOnce(() => new Promise<void>(() => undefined)); // läuft noch, als die Seite verschwindet
    const erste = await mount();
    await abpfiffHeim();
    erwarteOffen();
    expect(readKoQueue('guest', id)).toHaveLength(1);
    erste.unmount();
    await mount();
    erwarte(HEIM, GAST);
    expect(readKoQueue('guest', id)).toEqual([]);
  });

  it('@TM-250 Speichern der Besetzung scheitert: bleibt vorgemerkt und nach Neuladen nachbesetzt', async () => {
    service.updateMatches.mockRejectedValueOnce(new Error('Speicher voll'));
    const erste = await mount();
    await abpfiffHeim();
    erwarteOffen();
    expect(readKoQueue('guest', id)).toHaveLength(1);
    erste.unmount();
    await mount();
    erwarte(HEIM, GAST);
    expect(readKoQueue('guest', id)).toEqual([]);
  });

  it('@TM-250 Speichern scheitert einmal: ohne Neuladen neuer Versuch, nichts bleibt hängen (@TM-241)', async () => {
    service.updateMatches.mockRejectedValueOnce(new Error('Speicher voll'));
    await mount();
    await abpfiffHeim();
    expect(readKoQueue('guest', id)).toHaveLength(1);
    await act(async () => {
      await vi.waitFor(() => { expect(readKoQueue('guest', id)).toEqual([]); }, { timeout: 8000, interval: 50 });
    });
    erwarte(HEIM, GAST);
  }, 15000);
});
