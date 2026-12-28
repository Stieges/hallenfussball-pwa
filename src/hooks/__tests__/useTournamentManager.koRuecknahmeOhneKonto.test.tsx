/**
 * Ohne Konto: „Wertung zurücknehmen“ im Spielplan leert bzw. besetzt den Platz im Folgespiel neu (hf-pt8f, PR 1).
 * @TM-238, @TM-159 (angepfiffenes Folgespiel bleibt), Gegenbeispiel mit Konto: nur der Server füllt und leert (@TM-166).
 * Echter Store/Engine/Befehle, echtes `useScheduleForfeit`; TournamentService gemockt (Speichern nach Wunsch in ein echtes Repo).
 */
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { createElement, type ReactNode } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';

const kv = vi.hoisted(() => new Map<string, string>());
const service = vi.hoisted(() => ({ load: vi.fn(), updateMatches: vi.fn() }));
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
import { MatchCommands } from '../../core/match/client';
import { RULES } from '../../core/match/client/__tests__/fixtures';
import { LocalStorageRepository } from '../../core/repositories/LocalStorageRepository';
import { pendingSlot, teamSlot } from '../../core/models/matchSlot';
import { MatchEngineContext } from '../../features/match-engine/matchEngineContextInstance';
import { useScheduleForfeit } from '../../features/tournament-management/hooks/useScheduleForfeit';
import { enqueueKo, readKoQueue, subscribeKoQueue } from '../koResolutionQueue';
import { useKoResolutionAfterAck } from '../useKoResolutionAfterAck';
import { applySlotUpdates } from '../koSlotResolution';
import { useTournamentManager } from '../useTournamentManager';
import { createMockMatch } from '../../test/factories';
import { slots, vs } from '../../test/matchSlotFixtures';
import { FC_NORD, FINALE, GAST, HALBFINALE_1, HEIM, HF1_ID, SV_SUED, makeScheduleEngine, scheduleTournament, settle, type ScheduleEngine } from '../../test/scheduleEngineHarness';

// GAST spielt im Szenario „DJK Berg“, SV_SUED steht fest im Finale.
const BERG = GAST;
const CTX_FINALE = { matchId: FINALE, teamAId: FC_NORD, teamBId: SV_SUED };
const SIEGER = { kind: 'matchResult' as const, matchId: HF1_ID, role: 'winner' as const };

const EMPTY = scheduleTournament();

function turnier(id: string): Tournament {
  const finale: Match = createMockMatch({ id: FINALE, matchNumber: 12, group: undefined, phase: 'final', isFinal: true, ...slots(pendingSlot(SIEGER), teamSlot(SV_SUED)), matchStatus: 'scheduled' });
  return { ...scheduleTournament({ [HALBFINALE_1]: { id: HF1_ID, ...vs(FC_NORD, BERG) } }, [finale]), id, sportId: 'football-indoor' };
}

let testNummer = 0;

describe('useTournamentManager: Rücknahme einer Wertung ohne Konto (@TM-238)', () => {
  let h: ScheduleEngine;
  let stored: Tournament;
  let id: string;

  beforeEach(async () => {
    kv.clear();
    testNummer += 1;
    id = `T-${testNummer}`;
    stored = turnier(id);
    delete repos.tournamentRepository.fillMissingKoSides;
    service.load.mockReset().mockImplementation(async () => stored);
    service.updateMatches.mockReset().mockImplementation(async (_tournamentId: string, updates: MatchUpdate[]) => {
      stored = applySlotUpdates(stored, updates);
    });
    vi.stubGlobal('indexedDB', new IDBFactory());
    h = await makeScheduleEngine('guest');
  });
  afterEach(() => {
    h.engine.stop();
    vi.unstubAllGlobals();
  });

  const wrapperFor = (engine: ScheduleEngine) => ({ children }: { children: ReactNode }) =>
    createElement(MatchEngineContext.Provider, { value: engine.value }, children);

  async function mount(engine: ScheduleEngine = h) {
    const view = renderHook(() => {
      const manager = useTournamentManager(id);
      const forfeit = useScheduleForfeit({ tournament: manager.tournament ?? EMPTY, showWarning: vi.fn() });
      return { manager, forfeit };
    }, { wrapper: wrapperFor(engine) });
    // zwei Runden: erst das Laden, dann läuft der Effekt, der die vorgemerkten Einträge verarbeitet
    await act(async () => { await settle(); });
    await act(async () => { await settle(); });
    return view;
  }

  type Screen = Awaited<ReturnType<typeof mount>>;
  const sideA = (screen: Screen) => screen.result.current.manager.tournament?.matches.find((m) => m.id === FINALE)?.slotA;
  const storedA = () => stored.matches.find((m) => m.id === FINALE)?.slotA;

  /** Spielplan: „Nicht angetreten“ bzw. „Wertung zurücknehmen“ samt Rückfrage. */
  async function bedienen(screen: Screen, run: 'mark' | 'revoke', answer: string, warten = true): Promise<void> {
    let done: Promise<boolean> = Promise.resolve(false);
    await act(async () => {
      const f = screen.result.current.forfeit;
      done = run === 'mark' ? f.markForfeit(HF1_ID) : f.revokeForfeit(HF1_ID);
      for (let i = 0; i < 100 && !screen.result.current.forfeit.prompt; i++) { await settle(1); }
    });
    await act(async () => {
      screen.result.current.forfeit.answerPrompt(answer);
      expect(await done).toBe(true);
      if (warten) { await settle(); }
    });
  }

  it('@TM-238: DJK Berg gewertet → FC Nord im Finale; zurückgenommen → „Sieger Halbfinale 1“; FC Nord gewertet → DJK Berg', async () => {
    const screen = await mount();

    await bedienen(screen, 'mark', 'B');
    expect(sideA(screen)).toEqual({ kind: 'team', teamId: FC_NORD, resolvedFrom: SIEGER });
    expect(storedA()).toEqual({ kind: 'team', teamId: FC_NORD, resolvedFrom: SIEGER });

    await bedienen(screen, 'revoke', 'yes');
    expect(sideA(screen)).toEqual(pendingSlot(SIEGER));
    expect(service.updateMatches).toHaveBeenLastCalledWith(id, [{ id: FINALE, slotA: pendingSlot(SIEGER) }]);

    await bedienen(screen, 'mark', 'A');
    expect(sideA(screen)).toEqual({ kind: 'team', teamId: BERG, resolvedFrom: SIEGER });
    expect(service.updateMatches).toHaveBeenLastCalledWith(id, [{ id: FINALE, slotA: { kind: 'team', teamId: BERG, resolvedFrom: SIEGER } }]);
  });

  it('Rücknahme und neue Wertung direkt hintereinander → am Ende das richtige Team', async () => {
    const screen = await mount();
    await bedienen(screen, 'mark', 'B');

    await bedienen(screen, 'revoke', 'yes', false);
    await bedienen(screen, 'mark', 'A', false);
    await act(async () => { await settle(); });

    expect(sideA(screen)).toEqual({ kind: 'team', teamId: BERG, resolvedFrom: SIEGER });
    expect(storedA()).toEqual({ kind: 'team', teamId: BERG, resolvedFrom: SIEGER });
  });

  /** Werten mit offenem Turnier, dann Rücknahme ohne die Stelle, die Folgespiele besetzt (Neuladen vor der Verarbeitung). */
  async function ruecknahmeOhneVerarbeitung(): Promise<ScheduleEngine> {
    const screen = await mount();
    await bedienen(screen, 'mark', 'B');
    screen.unmount();
    const besetzt = stored;
    const nurSpielplan = renderHook(() => useScheduleForfeit({ tournament: besetzt, showWarning: vi.fn() }), { wrapper: wrapperFor(h) });
    let done: Promise<boolean> = Promise.resolve(false);
    await act(async () => {
      done = nurSpielplan.result.current.revokeForfeit(HF1_ID);
      for (let i = 0; i < 100 && !nurSpielplan.result.current.prompt; i++) { await settle(1); }
    });
    await act(async () => { nurSpielplan.result.current.answerPrompt('yes'); expect(await done).toBe(true); await settle(); });
    nurSpielplan.unmount();
    expect(storedA()).toMatchObject({ kind: 'team', teamId: FC_NORD });
    h.engine.stop();
    h = await makeScheduleEngine('guest');
    return h;
  }

  it('neu geladen zwischen Rücknahme und Verarbeitung → der Platz wird trotzdem geleert', async () => {
    const neu = await ruecknahmeOhneVerarbeitung();
    const screen = await mount(neu);
    expect(sideA(screen)).toEqual(pendingSlot(SIEGER));
    expect(storedA()).toEqual(pendingSlot(SIEGER));
  });

  it('@TM-159: nach dem Neuladen läuft das Finale schon (nur im Ereignisprotokoll) → es behält FC Nord', async () => {
    const neu = await ruecknahmeOhneVerarbeitung();
    await neu.engine.ensureMatch(FINALE, CTX_FINALE, id);
    const commands = new MatchCommands({ engine: neu.engine, store: neu.store, sender: neu.sender, accountId: 'guest' });
    await commands.start(FINALE, CTX_FINALE, 'leitung', RULES);
    const screen = await mount(neu);
    expect(sideA(screen)).toMatchObject({ kind: 'team', teamId: FC_NORD });
    expect(service.updateMatches).toHaveBeenCalledTimes(1); // nur das Besetzen nach der Wertung
  });

  it('@TM-159: auch wenn die lokalen Spielkopien beim Verarbeiten noch nicht geladen sind, behält das laufende Finale FC Nord', async () => {
    const neu = await ruecknahmeOhneVerarbeitung();
    await neu.engine.ensureMatch(FINALE, CTX_FINALE, id);
    const commands = new MatchCommands({ engine: neu.engine, store: neu.store, sender: neu.sender, accountId: 'guest' });
    await commands.start(FINALE, CTX_FINALE, 'leitung', RULES);
    // frisch geladene App: noch keine Kopie im Arbeitsspeicher, das Nachladen der Überlagerung dauert
    neu.engine.stop();
    h = await makeScheduleEngine('guest');
    vi.spyOn(h.store, 'forAccount').mockImplementation(() => new Promise(() => undefined));
    await mount(h);
    expect(storedA()).toMatchObject({ kind: 'team', teamId: FC_NORD });
    expect(service.updateMatches).toHaveBeenCalledTimes(1);
  });

  it('Rücknahme, bevor die Besetzung neu gerendert ist → der Platz wird trotzdem geleert', async () => {
    const unveraendert = stored; // die Anzeige zeigt noch den Stand vor der Besetzung
    const updates = vi.fn<(u: MatchUpdate[]) => void>();
    renderHook(() => useKoResolutionAfterAck(unveraendert, updates), { wrapper: wrapperFor(h) });
    const ctx = { matchId: HF1_ID, teamAId: FC_NORD, teamBId: BERG };
    const commands = new MatchCommands({ engine: h.engine, store: h.store, sender: h.sender, accountId: 'guest' });
    const melden = async (command: () => Promise<string | null | undefined>) => act(async () => {
      await h.engine.ensureMatch(HF1_ID, ctx, id);
      const eventId = await command();
      if (eventId) { enqueueKo('guest', id, { eventId, matchId: HF1_ID }); }
      await settle();
    });

    await melden(() => commands.forfeit(HF1_ID, ctx, 'leitung', 'B', { a: 2, b: 0 }));
    await melden(() => commands.reopen(HF1_ID, ctx, 'leitung'));

    expect(updates).toHaveBeenLastCalledWith([{ id: FINALE, slotA: pendingSlot(SIEGER) }]);
  });

  it('echtes LocalStorageRepository: nach erneutem Lesen ist die Seite offen', async () => {
    const repo = new LocalStorageRepository({ viewer: 'guest' });
    await repo.save(stored);
    service.load.mockImplementation(() => repo.get(id));
    service.updateMatches.mockImplementation((tournamentId: string, updates: MatchUpdate[]) => repo.updateMatches(tournamentId, updates));
    const screen = await mount();

    await bedienen(screen, 'mark', 'B');
    expect((await repo.get(id))?.matches.find((m) => m.id === FINALE)?.slotA).toMatchObject({ kind: 'team', teamId: FC_NORD });
    await bedienen(screen, 'revoke', 'yes');
    expect((await repo.get(id))?.matches.find((m) => m.id === FINALE)?.slotA).toEqual(pendingSlot(SIEGER));
  });

  const PLATZ3 = 'platz-3';
  const VERLIERER = { kind: 'matchResult' as const, matchId: HF1_ID, role: 'loser' as const };
  const platz3A = () => stored.matches.find((m) => m.id === PLATZ3)?.slotA;

  /** Das Laden EINES Folgespiels scheitert, bis `frei` gesetzt wird; zählt die Versuche. */
  function ladenScheitert(engine: ScheduleEngine, matchId: string) {
    const echt = engine.engine.ensureMatch.bind(engine.engine);
    const zaehler = { versuche: 0, frei: false };
    vi.spyOn(engine.engine, 'ensureMatch').mockImplementation((...args) => {
      if (args[0] === matchId && !zaehler.frei) {
        zaehler.versuche += 1;
        return Promise.reject(new Error('Speicher voll'));
      }
      return echt(...args);
    });
    return zaehler;
  }

  it.each([
    ['wird geleert', false],
    ['läuft schon und bleibt besetzt (@TM-159)', true],
  ])('@TM-238: ein Folgespiel ist dauerhaft nicht lesbar, das Finale %s → begrenzte Zahl von Versuchen', async (_name, laeuft) => {
    const platz3 = createMockMatch({ id: PLATZ3, matchNumber: 13, group: undefined, phase: 'final', isFinal: true, finalType: 'thirdPlace', ...slots(pendingSlot(VERLIERER), teamSlot(HEIM)), matchStatus: 'scheduled' });
    stored = { ...stored, matches: [...stored.matches, platz3] };
    const neu = await ruecknahmeOhneVerarbeitung();
    if (laeuft) {
      await neu.engine.ensureMatch(FINALE, CTX_FINALE, id);
      const commands = new MatchCommands({ engine: neu.engine, store: neu.store, sender: neu.sender, accountId: 'guest' });
      await commands.start(FINALE, CTX_FINALE, 'leitung', RULES);
    }
    const zaehler = ladenScheitert(neu, PLATZ3);

    await mount(neu);
    await act(async () => { await settle(); });

    expect(zaehler.versuche).toBeGreaterThan(0);
    expect(zaehler.versuche).toBeLessThanOrEqual(3);
    expect(storedA()).toMatchObject(laeuft ? { kind: 'team', teamId: FC_NORD } : pendingSlot(SIEGER));
    expect(platz3A()).toMatchObject({ kind: 'team', teamId: BERG }); // nicht lesbar → nie geleert
    expect(readKoQueue('guest', id)).toHaveLength(1); // bleibt vorgemerkt
  });

  it('das Lesen des Folgespiels scheitert eine Weile → der Eintrag bleibt und wird beim nächsten Anstoß verarbeitet', async () => {
    const neu = await ruecknahmeOhneVerarbeitung();
    const zaehler = ladenScheitert(neu, FINALE);

    await mount(neu);
    expect(zaehler.versuche).toBeGreaterThan(0);
    expect(storedA()).toMatchObject({ kind: 'team', teamId: FC_NORD });
    expect(readKoQueue('guest', id)).toHaveLength(1);

    zaehler.frei = true;
    await act(async () => { window.dispatchEvent(new Event('online')); await settle(); });
    expect(storedA()).toEqual(pendingSlot(SIEGER));
    expect(readKoQueue('guest', id)).toHaveLength(0);
  });

  it('Konto mit lokalem Ersatz-Repository: eine zurückgenommene Wertung leert vom Gerät aus nichts (@TM-166)', async () => {
    h.engine.stop();
    h = await makeScheduleEngine('olli-ersatz');
    stored = { ...stored, matches: stored.matches.map((m) => (m.id === FINALE ? { ...m, slotA: { ...teamSlot(FC_NORD, SIEGER) } } : m)) };
    const ctx = { matchId: HF1_ID, teamAId: FC_NORD, teamBId: BERG };
    const commands = new MatchCommands({ engine: h.engine, store: h.store, sender: h.sender, accountId: 'olli-ersatz' });
    await h.engine.ensureMatch(HF1_ID, ctx, id);
    const eventId = await commands.forfeit(HF1_ID, ctx, 'leitung', 'B', { a: 2, b: 0 });
    await settle();
    await commands.reopen(HF1_ID, ctx, 'leitung');
    await settle();
    enqueueKo('olli-ersatz', id, { eventId: eventId ?? '', matchId: HF1_ID });

    await mount();

    expect(readKoQueue('olli-ersatz', id)).toHaveLength(0); // verarbeitet, nicht nur liegen geblieben
    expect(service.updateMatches).not.toHaveBeenCalled();
    expect(storedA()).toMatchObject({ kind: 'team', teamId: FC_NORD });
  });

  it('mit Konto: die Rücknahme schreibt nichts vom Gerät und merkt nichts vor (@TM-166)', async () => {
    h.engine.stop();
    h = await makeScheduleEngine('olli-konto');
    repos.tournamentRepository.fillMissingKoSides = vi.fn(async () => undefined);
    let vorgemerkt = 0;
    const stop = subscribeKoQueue((tournamentId) => { if (tournamentId === id) { vorgemerkt += 1; } });
    const screen = await mount();

    await bedienen(screen, 'mark', 'B');
    expect(vorgemerkt).toBe(1);
    await bedienen(screen, 'revoke', 'yes');

    expect(vorgemerkt).toBe(1);
    expect(service.updateMatches).not.toHaveBeenCalled();
    stop();
  });
});
