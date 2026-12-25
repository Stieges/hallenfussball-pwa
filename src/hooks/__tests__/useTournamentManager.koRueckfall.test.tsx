/**
 * @TM-166 / @TM-167 (Record `2026-10-01_turniermodi`, stellt @TM-155/@TM-158 wieder her): Im Konto rechnet der
 * Geräte-Rückfall der K.-o.-Auflösung nur mit dem frisch gelesenen Serverstand. Echter `useTournamentManager`,
 * echtes `OfflineRepository` samt Warteschlange, echte Match-Engine; geprüft wird der Stand IN DER CLOUD.
 * Werte aus dem Gherkin: Halbfinale 1 „FC Nord gegen DJK Berg“, Halbfinale 2 „SV Süd gegen TSV West“.
 */
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { createElement, type ReactNode } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';

const net = vi.hoisted(() => ({ online: true }));
const stores = vi.hoisted(() => ({ raw: new Map<string, unknown>(), kv: new Map<string, string>() }));
const repos = vi.hoisted((): { current: { tournamentRepository: unknown; isRealtimeEnabled: boolean } } => ({ current: { tournamentRepository: null, isRealtimeEnabled: false } }));

vi.mock('../../core/storage/StorageFactory', () => ({
  createStorage: () =>
    Promise.resolve({
      get: (key: string) => Promise.resolve(structuredClone(stores.raw.get(key))),
      set: (key: string, value: unknown) => { stores.raw.set(key, structuredClone(value)); return Promise.resolve(); },
    }),
}));
vi.mock('../../core/utils/safeStorage', () => ({
  safeLocalStorage: {
    getItem: (key: string) => stores.kv.get(key) ?? null,
    setItem: (key: string, value: string) => { stores.kv.set(key, value); },
    setItemPersisted: (key: string, value: string) => { stores.kv.set(key, value); return true; },
    removeItem: (key: string) => { stores.kv.delete(key); },
    getIsAvailable: () => true,
  },
}));
vi.mock('../../lib/sentry', () => ({ captureFeatureError: vi.fn() }));
vi.mock('../../lib/supabase', () => ({
  isSupabaseConfigured: true,
  supabase: { auth: { getSession: vi.fn(async () => ({ data: { session: { user: { id: 'olli' } } }, error: null })) } },
}));
vi.mock('../../core/contexts/RepositoryContext', () => ({ useRepositories: () => repos.current }));
vi.mock('../useRealtimeTournament', () => ({ useRealtimeTournament: () => ({ isConnected: false, status: 'disconnected' }) }));

import { MatchCommands } from '../../core/match/client';
import { acceptAll, networkError } from '../../core/match/client/__tests__/outboxHarness';
import { pendingSlot, teamSlot } from '../../core/models/matchSlot';
import type { MatchUpdate } from '../../core/models/types';
import { LocalStorageRepository } from '../../core/repositories/LocalStorageRepository';
import { OfflineRepository } from '../../core/repositories/OfflineRepository';
import {
  mapMatchToScheduleUpdate,
  mapMatchUpdateToSupabase,
  mapTournamentToSupabase,
  openAutoResolvedSides,
} from '../../core/repositories/supabaseMappers';
import { MatchEngineContext } from '../../features/match-engine/matchEngineContextInstance';
import { createMockMatch, createMockTournament } from '../../test/factories';
import { createFakeCloud } from '../../test/fakeCloudRepository';
import { testUuid, vs } from '../../test/matchSlotFixtures';
import { makeScheduleEngine, settle, type ScheduleEngine } from '../../test/scheduleEngineHarness';
import type { Match, Team, Tournament } from '../../types/tournament';
import { enqueueKo, readKoQueue } from '../koResolutionQueue';
import { useTournamentManager } from '../useTournamentManager';

const OLLI = 'olli';
const FC_NORD = testUuid(81);
const DJK_BERG = testUuid(82);
const SV_SUED = testUuid(83);
const TSV_WEST = testUuid(84);
const HF1 = testUuid(91);
const HF2 = testUuid(92);
const FINALE = testUuid(93);
const GRUPPE = testUuid(94);

const teams: Team[] = [
  { id: FC_NORD, name: 'FC Nord' },
  { id: DJK_BERG, name: 'DJK Berg' },
  { id: SV_SUED, name: 'SV Süd' },
  { id: TSV_WEST, name: 'TSV West' },
];
const SIEGER_HF1 = { kind: 'matchResult' as const, matchId: HF1, role: 'winner' as const };
const SIEGER_HF2 = { kind: 'matchResult' as const, matchId: HF2, role: 'winner' as const };
const PAARUNG: Record<string, [string, string]> = { [HF1]: [FC_NORD, DJK_BERG], [HF2]: [SV_SUED, TSV_WEST], [GRUPPE]: [FC_NORD, SV_SUED] };

type Stand = Record<string, Partial<Match>>;
const beendet = (scoreA: number, scoreB: number): Partial<Match> => ({ matchStatus: 'finished', scoreA, scoreB });

function turnier(stand: Stand = {}, changeRevision = 0, ownerId: string = OLLI): Tournament {
  const matches: Match[] = [
    createMockMatch({ id: GRUPPE, matchNumber: 1, group: 'A', phase: 'groupStage', ...vs(FC_NORD, SV_SUED), matchStatus: 'scheduled' }),
    createMockMatch({ id: HF1, matchNumber: 2, group: undefined, phase: 'semifinal', isFinal: true, ...vs(FC_NORD, DJK_BERG), matchStatus: 'scheduled' }),
    createMockMatch({ id: HF2, matchNumber: 3, group: undefined, phase: 'semifinal', isFinal: true, ...vs(SV_SUED, TSV_WEST), matchStatus: 'scheduled' }),
    createMockMatch({ id: FINALE, matchNumber: 4, group: undefined, phase: 'final', isFinal: true, slotA: pendingSlot(SIEGER_HF1), originA: SIEGER_HF1, slotB: pendingSlot(SIEGER_HF2), originB: SIEGER_HF2, matchStatus: 'scheduled' }),
  ].map((match) => ({ ...match, ...stand[match.id] }));
  return { ...createMockTournament({ id: 'T', ownerId, teams, numberOfTeams: 4, matches, sportId: 'football-indoor', finalsConfig: { preset: 'none', tiebreaker: 'shootout' } }), changeRevision };
}

/** Besetzte Finalseite, wie sie der Server schreibt. */
const heimBesetzt = { slotA: teamSlot(FC_NORD, SIEGER_HF1) };
const gastBesetzt = { slotB: teamSlot(SV_SUED, SIEGER_HF2) };

function createCloud(start: Tournament) {
  const revisions = new Map(start.matches.map((m) => [m.id, 1]));
  const cloud = createFakeCloud({ tournament: start, revisions }, { countsChangeRevision: true });
  const apply = cloud.fake.updateMatches.getMockImplementation() as (id: string, updates: MatchUpdate[]) => Promise<void>;
  const read = cloud.fake.getWithMatchRevisions.getMockImplementation() as (id: string) => Promise<{ tournament: Tournament; matchRevisions: Map<string, number> } | null>;
  let changeRevision = start.changeRevision ?? 0;
  cloud.fake.getWithMatchRevisions.mockImplementation(async (id: string) => {
    if (!net.online) { throw new TypeError('Failed to fetch'); }
    return read(id);
  });
  // Seitenschutz wie `SupabaseRepository.updateMatches`: eine am Server besetzte Seite bleibt stehen (echter Mapper)
  cloud.fake.updateMatches.mockImplementation(async (id: string, updates: MatchUpdate[]) => {
    if (!net.online) { throw new TypeError('Failed to fetch'); }
    const current = (await read(id))!.tournament;
    await apply(id, updates.map((update) => {
      const row = current.matches.find((m) => m.id === update.id)!;
      const columns = mapMatchUpdateToSupabase(update, {
        team_a_id: row.slotA.kind === 'team' ? row.slotA.teamId : null,
        team_b_id: row.slotB.kind === 'team' ? row.slotB.teamId : null,
      });
      return {
        id: update.id,
        ...('team_a_id' in columns ? { slotA: update.slotA } : {}),
        ...('team_b_id' in columns ? { slotB: update.slotB } : {}),
      };
    }));
  });
  return {
    ...cloud,
    /** Neuer Stand am Server (Gerät eines anderen Menschen bzw. Server-Auslöser). */
    server(stand: Stand, extra: Partial<Tournament> = {}): void {
      changeRevision += 10;
      cloud.setState({ tournament: { ...turnier(stand, changeRevision), ...extra }, revisions });
    },
    async finale(): Promise<{ heim: string; gast: string }> {
      const finale = (await read('T'))!.tournament.matches.find((m) => m.id === FINALE)!;
      const seite = (slot: Match['slotA']) => (slot.kind === 'team' ? slot.teamId : 'offen');
      return { heim: seite(finale.slotA), gast: seite(finale.slotB) };
    },
  };
}

describe('useTournamentManager: Geräte-Rückfall der K.-o.-Auflösung (@TM-166, @TM-167)', () => {
  let h: ScheduleEngine;
  const offlineRepos: OfflineRepository[] = [];

  beforeEach(() => {
    stores.raw.clear();
    stores.kv.clear();
    net.online = true;
    vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => net.online);
    vi.stubGlobal('indexedDB', new IDBFactory());
  });
  afterEach(() => {
    h.engine.stop();
    for (const repo of offlineRepos.splice(0)) { repo.mutationQueue.dispose(); }
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  /** Ollis Gerät: lokale Kopie = `lokal`, Server zunächst derselbe Stand, Turnier offen. */
  async function ollisGeraet(lokal: Stand, fenster = 1) {
    h = await makeScheduleEngine(OLLI);
    const cloud = createCloud(turnier(lokal));
    stores.raw.set('tournaments', [turnier(lokal)]);
    const repo = new OfflineRepository(new LocalStorageRepository(), cloud.fake as never, OLLI);
    offlineRepos.push(repo);
    repos.current = { tournamentRepository: repo, isRealtimeEnabled: false };
    const wrapper = ({ children }: { children: ReactNode }) => createElement(MatchEngineContext.Provider, { value: h.value }, children);
    const hooks = Array.from({ length: fenster }, () => renderHook(() => useTournamentManager('T'), { wrapper }));
    await act(async () => { await settle(); });
    return { cloud, repo, result: hooks[0].result };
  }

  /** Olli trägt das Ergebnis direkt ein (Eintrag und Vormerkung wie `useResultEntryAck`). */
  async function eintragen(matchId: string, a: number, b: number): Promise<void> {
    await act(async () => {
      const [teamA, teamB] = PAARUNG[matchId];
      const ctx = { matchId, teamAId: teamA, teamBId: teamB };
      await h.engine.ensureMatch(matchId, ctx, 'T');
      const commands = new MatchCommands({ engine: h.engine, store: h.store, sender: h.sender, accountId: h.value.accountId });
      const eventId = await commands.enterResult(matchId, ctx, 'leitung', { [teamA]: a, [teamB]: b }, undefined, matchId !== GRUPPE);
      if (eventId) { enqueueKo(h.value.accountId, 'T', { eventId, matchId }); }
      await settle();
    });
  }

  /** Netz für Senden weg; die Einträge bleiben liegen. */
  function sendenOhneNetz(): void {
    net.online = false;
    h.api.mockImplementation(() => Promise.reject(networkError()));
  }

  /** Netz zurück: der Server nimmt an und hat dabei seinen Stand `danach`. */
  async function netzZurueck(danach: () => void): Promise<void> {
    net.online = true;
    h.api.mockImplementation(async (_matchId, events) => { danach(); return acceptAll(events); });
    await act(async () => {
      window.dispatchEvent(new Event('online'));
      await h.sender.kick();
      await settle();
    });
  }

  /** Warten, bis die Prüfung am Server gelungen und die Vormerkung gestrichen ist. */
  async function nachlesen(): Promise<void> {
    await waitFor(() => expect(readKoQueue(h.value.accountId, 'T')).toEqual([]), { timeout: 5_000 });
    await act(async () => { await settle(); });
  }

  type Anzeige = { current: ReturnType<typeof useTournamentManager> };

  /** @TM-166 „zeigen alle Geräte“: was Ollis Gerät im Finale anzeigt (nach dem gebündelten frischen Lesen). */
  async function zeigt(result: Anzeige, heim: string, gast: string): Promise<void> {
    await waitFor(() => {
      const finale = result.current.tournament?.matches.find((m) => m.id === FINALE);
      const seite = (slot: Match['slotA'] | undefined) => (slot?.kind === 'team' ? slot.teamId : 'offen');
      expect({ heim: seite(finale?.slotA), gast: seite(finale?.slotB) }).toEqual({ heim, gast });
    }, { timeout: 5_000 });
  }

  const lokalMitWertung: Stand = { [HF1]: beendet(2, 0) };

  it('@TM-166 (stellt @TM-158 wieder her): Wertung am Server zurückgenommen, Gerät kennt sie noch -> Heim bleibt „Sieger Halbfinale 1“, Gast SV Süd', async () => {
    const { cloud, result } = await ollisGeraet(lokalMitWertung);
    sendenOhneNetz();
    await eintragen(HF2, 2, 0);

    await netzZurueck(() => cloud.server({ [HF2]: beendet(2, 0), [FINALE]: gastBesetzt }));
    await nachlesen();

    expect(await cloud.finale()).toEqual({ heim: 'offen', gast: SV_SUED });
    await zeigt(result, 'offen', SV_SUED);
  });

  it('@TM-166 (stellt @TM-155 wieder her): am Server Halbfinale 1 2:2 ohne Entscheidung -> Heim bleibt offen', async () => {
    const { cloud, result } = await ollisGeraet(lokalMitWertung);
    sendenOhneNetz();
    await eintragen(HF2, 2, 0);

    await netzZurueck(() => cloud.server({ [HF1]: beendet(2, 2), [HF2]: beendet(2, 0), [FINALE]: gastBesetzt }));
    await nachlesen();

    expect(await cloud.finale()).toEqual({ heim: 'offen', gast: SV_SUED });
    await zeigt(result, 'offen', SV_SUED);
  });

  it('@TM-166 dasselbe Spiel: eigener Eintrag für Halbfinale 1 wird erst jetzt bestätigt, am Server schon zurückgenommen -> Heim bleibt offen', async () => {
    const { cloud, result } = await ollisGeraet({});
    sendenOhneNetz();
    await eintragen(HF1, 2, 0);

    await netzZurueck(() => cloud.server({}));
    await nachlesen();

    expect(await cloud.finale()).toEqual({ heim: 'offen', gast: 'offen' });
    await zeigt(result, 'offen', 'offen');
  });

  it('@TM-166 späte Sendung: bestätigt, dann kein Netz; Server besetzt und leert wieder -> nach Netz bleibt Heim offen', async () => {
    const { cloud, result } = await ollisGeraet({});
    // Der Server nimmt den Eintrag an, direkt danach ist das Netz weg.
    h.api.mockImplementation(async (_matchId, events) => {
      cloud.server({ [HF1]: beendet(2, 1), [FINALE]: heimBesetzt });
      net.online = false;
      return acceptAll(events);
    });
    await eintragen(HF1, 2, 1);
    cloud.server({});

    await netzZurueck(() => undefined);
    await nachlesen();

    expect(await cloud.finale()).toEqual({ heim: 'offen', gast: 'offen' });
    await zeigt(result, 'offen', 'offen');
  });

  it('@TM-166 späte Sendung: Netz fällt zwischen Lesen und Schreiben weg, Server leert -> nichts bleibt liegen, Heim offen', async () => {
    const { cloud, result } = await ollisGeraet({});
    const lesen = cloud.fake.getWithMatchRevisions.getMockImplementation()!;
    cloud.fake.getWithMatchRevisions.mockImplementation(async (id: string) => {
      const stand = await lesen(id);
      if (stand?.tournament.matches.some((m) => m.id === HF1 && m.matchStatus === 'finished')) { net.online = false; }
      return stand;
    });
    h.api.mockImplementation(async (_matchId, events) => { cloud.server({ [HF1]: beendet(2, 1) }); return acceptAll(events); });
    await eintragen(HF1, 2, 1);
    cloud.server({});

    await netzZurueck(() => undefined);
    await nachlesen();

    expect(await cloud.finale()).toEqual({ heim: 'offen', gast: 'offen' });
    await zeigt(result, 'offen', 'offen');
  });

  it('@TM-167 @FU-006: Greta und Olli am selben PC -> Gretas lokale Kopie bleibt, das Finale ist am Server trotzdem besetzt', async () => {
    h = await makeScheduleEngine(OLLI);
    const cloud = createCloud(turnier({}));
    const gretas: Tournament = { ...turnier({}, 0, 'greta'), title: 'Gretas ungesendeter Titel' };
    stores.raw.set('tournaments', [gretas]);
    const repo = new OfflineRepository(new LocalStorageRepository(), cloud.fake as never, OLLI);
    offlineRepos.push(repo);
    repos.current = { tournamentRepository: repo, isRealtimeEnabled: false };
    const wrapper = ({ children }: { children: ReactNode }) => createElement(MatchEngineContext.Provider, { value: h.value }, children);
    const { result } = renderHook(() => useTournamentManager('T'), { wrapper });
    await waitFor(() => expect(result.current.tournament).not.toBeNull());
    h.api.mockImplementation(async (_matchId, events) => { cloud.server({ [HF1]: beendet(2, 1) }); return acceptAll(events); });

    await eintragen(HF1, 2, 1);
    await nachlesen();

    expect(await cloud.finale()).toEqual({ heim: FC_NORD, gast: 'offen' });
    const kopie = (stores.raw.get('tournaments') as Tournament[])[0];
    expect({ ownerId: kopie.ownerId, title: kopie.title }).toEqual({ ownerId: 'greta', title: 'Gretas ungesendeter Titel' });
  });

  it('@TM-167 ein vor der Bestätigung begonnener Abruf zählt nicht: danach wird neu gelesen und besetzt', async () => {
    const { cloud, repo } = await ollisGeraet({});
    const alt = cloud.holdNextRead();
    const laufend = repo.get('T', { fresh: true }); // liest den Stand VOR dem Ergebnis und hängt
    await act(async () => { await settle(); });
    h.api.mockImplementation(async (_matchId, events) => { cloud.server({ [HF1]: beendet(2, 1) }); return acceptAll(events); });

    await eintragen(HF1, 2, 1);
    alt.release();
    await act(async () => { await laufend; });
    await nachlesen();

    expect(await cloud.finale()).toEqual({ heim: FC_NORD, gast: 'offen' });
  });

  it('@TM-167 ein hängendes Schreiben blockiert nicht: nach dem Zeitlimit folgt ein neuer Versuch', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    const { cloud } = await ollisGeraet({});
    cloud.fake.updateMatches.mockImplementationOnce(() => new Promise<void>(() => undefined));
    h.api.mockImplementation(async (_matchId, events) => { cloud.server({ [HF1]: beendet(2, 1) }); return acceptAll(events); });

    await eintragen(HF1, 2, 1);
    expect(cloud.fake.updateMatches).toHaveBeenCalledTimes(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(8_000 + 5_000); await settle(); });

    expect(await cloud.finale()).toEqual({ heim: FC_NORD, gast: 'offen' });
  });

  it('@TM-167: am Server 2:1 beendet, Finale nicht besetzt -> Heim FC Nord nachgetragen, Gast unberührt, Anzeige folgt ohne Push', async () => {
    const { cloud, result } = await ollisGeraet({});
    h.api.mockImplementation(async (_matchId, events) => { cloud.server({ [HF1]: beendet(2, 1) }); return acceptAll(events); });

    await eintragen(HF1, 2, 1);
    await nachlesen();

    expect(await cloud.finale()).toEqual({ heim: FC_NORD, gast: 'offen' });
    expect(cloud.fake.updateMatches).toHaveBeenCalledTimes(1);
    expect(cloud.fake.updateMatches.mock.calls[0][1]).toEqual([{ id: FINALE, slotA: teamSlot(FC_NORD, SIEGER_HF1) }]);
    await zeigt(result, FC_NORD, 'offen');
  });

  it('@TM-167 zwei Fenster prüfen dieselbe Vormerkung -> genau ein Schreiben', async () => {
    const { cloud } = await ollisGeraet({}, 2);
    h.api.mockImplementation(async (_matchId, events) => { cloud.server({ [HF1]: beendet(2, 1) }); return acceptAll(events); });

    await eintragen(HF1, 2, 1);
    await nachlesen();

    expect(await cloud.finale()).toEqual({ heim: FC_NORD, gast: 'offen' });
    expect(cloud.fake.updateMatches).toHaveBeenCalledTimes(1);
  });

  it('@TM-167 Gegenbeispiel: der Server hat schon besetzt -> kein Schreiben, die Anzeige zeigt FC Nord', async () => {
    const { cloud, result } = await ollisGeraet({});
    h.api.mockImplementation(async (_matchId, events) => { cloud.server({ [HF1]: beendet(2, 1), [FINALE]: heimBesetzt }); return acceptAll(events); });

    await eintragen(HF1, 2, 1);
    await nachlesen();

    expect(cloud.fake.updateMatches).not.toHaveBeenCalled();
    await zeigt(result, FC_NORD, 'offen');
  });

  it('@TM-156: am Server von Hand SV Süd auf der Heimseite -> bleibt SV Süd', async () => {
    const { cloud } = await ollisGeraet({});
    const vonHand = { slotA: { ...teamSlot(SV_SUED), assignedBy: 'reassigned' } as Match['slotA'] };
    h.api.mockImplementation(async (_matchId, events) => { cloud.server({ [HF1]: beendet(2, 1), [FINALE]: vonHand }); return acceptAll(events); });

    await eintragen(HF1, 2, 1);
    await nachlesen();

    expect(cloud.fake.updateMatches).not.toHaveBeenCalled();
    expect((await cloud.finale()).heim).toBe(SV_SUED);
  });

  it.each([
    ['@TM-160 am Server fortgesetzt: Halbfinale läuft, Finale dort geleert', { matchStatus: 'running' as const, scoreA: 2, scoreB: 0 }],
    ['@TM-166 am Server „angesetzt“ mit altem Spielstand 2:0', { matchStatus: 'scheduled' as const, scoreA: 2, scoreB: 0 }],
  ])('%s -> kein Schreiben', async (_titel, halbfinale) => {
    const { cloud } = await ollisGeraet({});
    h.api.mockImplementation(async (_matchId, events) => { cloud.server({ [HF1]: halbfinale }); return acceptAll(events); });

    await eintragen(HF1, 2, 0);
    await nachlesen();

    expect(cloud.fake.updateMatches).not.toHaveBeenCalled();
    expect(await cloud.finale()).toEqual({ heim: 'offen', gast: 'offen' });
  });

  it('@TM-160 @TM-222 A7-1: der Server leert beim Fortsetzen -> das Gerät übernimmt die offene Seite, füllt sie nicht und schreibt sie beim vollen Speichern nicht zurück', async () => {
    const vorher: Stand = { [HF1]: beendet(2, 1), [FINALE]: heimBesetzt };
    const { cloud, repo } = await ollisGeraet(vorher);
    cloud.server({ [HF1]: { matchStatus: 'running', scoreA: 2, scoreB: 1 } });

    await act(async () => { await repo.get('T', { fresh: true }); await settle(); });

    const kopie = (stores.raw.get('tournaments') as Tournament[])[0];
    expect(kopie.matches.find((m) => m.id === FINALE)?.slotA.kind).not.toBe('team');
    expect(cloud.fake.updateMatches).not.toHaveBeenCalled();
    expect((await cloud.finale()).heim).toBe('offen');

    // Volles Speichern (@TM-168): selbst ein Gerät mit dem alten Stand sendet die automatisch besetzte Seite nicht als Team.
    for (const stand of [kopie, turnier(vorher)]) {
      const { matchRows } = mapTournamentToSupabase(stand, OLLI);
      const zeile = matchRows.find((row) => row.id === FINALE)!;
      const gesendet = openAutoResolvedSides(zeile, stand.matches.find((m) => m.id === FINALE)!);
      const update = mapMatchToScheduleUpdate(gesendet, { team_a_id: null, team_b_id: null }) as Record<string, unknown>;
      expect(update.team_a_id ?? null).toBeNull();
    }
  });

  it('@TM-167 Gegenbeispiel: Turnier am Server abgeschlossen -> kein Schreiben', async () => {
    const { cloud } = await ollisGeraet({});
    h.api.mockImplementation(async (_matchId, events) => { cloud.server({ [HF1]: beendet(2, 1) }, { lifecycleStatus: 'finished' }); return acceptAll(events); });

    await eintragen(HF1, 2, 1);
    await nachlesen();

    expect(cloud.fake.updateMatches).not.toHaveBeenCalled();
  });

  it('@TM-167 Abruf scheitert, später gelingt er: erst nichts, dann richtig; Meldungen der Engine lösen keine Flut von Abrufen aus', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    const { cloud } = await ollisGeraet({});
    const lesen = cloud.fake.getWithMatchRevisions.getMockImplementation()!;
    let gestoert = true;
    let versuche = 0;
    cloud.fake.getWithMatchRevisions.mockImplementation(async (id: string) => {
      versuche += 1;
      if (gestoert) { throw new TypeError('Failed to fetch'); }
      return lesen(id);
    });
    h.api.mockImplementation(async (_matchId, events) => { cloud.server({ [HF1]: beendet(2, 1) }); return acceptAll(events); });

    await eintragen(HF1, 2, 1);
    await eintragen(GRUPPE, 1, 0); // weitere Meldungen der Engine
    expect(cloud.fake.updateMatches).not.toHaveBeenCalled();
    expect(versuche).toBe(1);

    gestoert = false;
    await act(async () => { await vi.advanceTimersByTimeAsync(5_000); await settle(); });

    expect(await cloud.finale()).toEqual({ heim: FC_NORD, gast: 'offen' });
    expect(cloud.fake.updateMatches).toHaveBeenCalledTimes(1);
  });

  it('@TM-167 Gegenbeispiel: ein Gruppenspiel wird bestätigt -> kein zusätzlicher Abruf', async () => {
    const { cloud } = await ollisGeraet(lokalMitWertung);
    const vorher = cloud.fake.getWithMatchRevisions.mock.calls.length;

    await eintragen(GRUPPE, 1, 0);
    await nachlesen();

    expect(cloud.fake.getWithMatchRevisions.mock.calls.length).toBe(vorher);
    expect(cloud.fake.updateMatches).not.toHaveBeenCalled();
  });

  it('ohne Konto (@TM-017): Halbfinale 1 eingetragen -> Finale sofort besetzt, andere offene Seiten mit', async () => {
    h = await makeScheduleEngine('guest');
    stores.raw.set('tournaments', [turnier({ [HF2]: beendet(2, 0) }, 0, 'guest')]);
    repos.current = { tournamentRepository: new LocalStorageRepository({ viewer: 'guest' }), isRealtimeEnabled: false };
    const wrapper = ({ children }: { children: ReactNode }) => createElement(MatchEngineContext.Provider, { value: h.value }, children);
    const { result } = renderHook(() => useTournamentManager('T'), { wrapper });
    await act(async () => { await settle(); });

    await eintragen(HF1, 2, 1);

    const finale = result.current.tournament?.matches.find((m) => m.id === FINALE);
    expect(finale?.slotA).toMatchObject({ kind: 'team', teamId: FC_NORD });
    expect(finale?.slotB).toMatchObject({ kind: 'team', teamId: SV_SUED });
    const gespeichert = (stores.raw.get('tournaments') as Tournament[])[0].matches.find((m) => m.id === FINALE);
    expect(gespeichert?.slotA).toMatchObject({ kind: 'team', teamId: FC_NORD });
  });
});
