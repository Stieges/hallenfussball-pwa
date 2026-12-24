/**
 * @TM-168 / @TM-169 (Record `2026-10-01_turniermodi`): Speichert ein Gerät mit altem Stand das ganze Turnier (hier:
 * „Zeiten verschieben“), bleibt die automatische Besetzung des Servers. Echter `useTournamentManager`, echtes
 * `OfflineRepository` samt Warteschlange, echtes `SupabaseRepository.save()` gegen einen nachgebauten Server
 * (`fakeSaveServer`). Werte aus dem Gherkin: Halbfinale 1 „FC Nord gegen DJK Berg“, „Sieger Halbfinale 1“.
 * Geprüft werden der Stand IN DER CLOUD und die Anzeige des Geräts.
 */
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';

const net = vi.hoisted(() => ({ online: true }));
const stores = vi.hoisted(() => ({ raw: new Map<string, unknown>(), kv: new Map<string, string>() }));
const repos = vi.hoisted((): { current: { tournamentRepository: unknown; isRealtimeEnabled: boolean } } => ({ current: { tournamentRepository: null, isRealtimeEnabled: false } }));
const push = vi.hoisted((): { onUpdate: () => void } => ({ onUpdate: () => undefined }));
const server = vi.hoisted((): { client: unknown } => ({ client: null }));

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
  get supabase() { return server.client; },
}));
vi.mock('../../core/contexts/RepositoryContext', () => ({ useRepositories: () => repos.current }));
// Der Kanal steht (s. u.): kein Abfrage-Ausweichen, sonst läse alle 5 s ein Takt nach und verdeckte das fehlende Lesen.
vi.mock('../realtimePollFallback', () => ({ useRealtimePollFallback: () => undefined }));
vi.mock('../../core/realtime/displaySignal', () => ({ subscribeDisplaySignal: () => () => undefined }));
// Der Server meldet jede geänderte Spielzeile an alle Geräte, auch an das speichernde: `push.onUpdate` löst der Test aus.
vi.mock('../useRealtimeTournament', () => ({
  useRealtimeTournament: (_id: unknown, options: { onUpdate: () => void }) => {
    push.onUpdate = options.onUpdate;
    return { isConnected: true, status: 'connected' };
  },
}));

import { assignTeamToSide } from '../../core/models/matchAssignment';
import { pendingSlot, teamSlot } from '../../core/models/matchSlot';
import { LocalStorageRepository } from '../../core/repositories/LocalStorageRepository';
import { OfflineRepository } from '../../core/repositories/OfflineRepository';
import { SupabaseRepository } from '../../core/repositories/SupabaseRepository';
import { planShift } from '../../core/services/scheduleShift';
import { createMockMatch, createMockTournament } from '../../test/factories';
import { createFakeCloud } from '../../test/fakeCloudRepository';
import { createFakeSaveClient } from '../../test/fakeSaveServer';
import { testUuid, vs } from '../../test/matchSlotFixtures';
import { settle } from '../../test/scheduleEngineHarness';
import type { Match, Team, Tournament } from '../../types/tournament';
import { useTournamentManager } from '../useTournamentManager';

const OLLI = 'olli';
const FC_NORD = testUuid(81);
const DJK_BERG = testUuid(82);
const SV_SUED = testUuid(83);
const TSV_WEST = testUuid(84);
const HF1 = testUuid(91);
const HF2 = testUuid(92);
const FINALE = testUuid(93);

const teams: Team[] = [
  { id: FC_NORD, name: 'FC Nord' },
  { id: DJK_BERG, name: 'DJK Berg' },
  { id: SV_SUED, name: 'SV Süd' },
  { id: TSV_WEST, name: 'TSV West' },
];
const SIEGER_HF1 = { kind: 'matchResult' as const, matchId: HF1, role: 'winner' as const };
const SIEGER_HF2 = { kind: 'matchResult' as const, matchId: HF2, role: 'winner' as const };
const ERSTER_A = { kind: 'groupRank' as const, group: 'A', rank: 1 };
const um = (uhr: string) => new Date(`2027-03-06T${uhr}:00`);

type Stand = Record<string, Partial<Match>>;
const beendet = (scoreA: number, scoreB: number): Partial<Match> => ({ matchStatus: 'finished', scoreA, scoreB });
const heim = (slotA: Match['slotA']): Partial<Match> => ({ slotA });

function turnier(stand: Stand = {}, changeRevision = 0, ownerId: string = OLLI): Tournament {
  const matches: Match[] = [
    createMockMatch({ id: HF1, matchNumber: 1, group: undefined, phase: 'semifinal', isFinal: true, ...vs(FC_NORD, DJK_BERG), matchStatus: 'scheduled', scheduledTime: um('10:00') }),
    createMockMatch({ id: HF2, matchNumber: 2, group: undefined, phase: 'semifinal', isFinal: true, ...vs(SV_SUED, TSV_WEST), matchStatus: 'scheduled', scheduledTime: um('10:15') }),
    createMockMatch({ id: FINALE, matchNumber: 3, group: undefined, phase: 'final', isFinal: true, slotA: pendingSlot(SIEGER_HF1), originA: SIEGER_HF1, slotB: pendingSlot(SIEGER_HF2), originB: SIEGER_HF2, matchStatus: 'scheduled', scheduledTime: um('10:30') }),
  ].map((match) => ({ ...match, ...stand[match.id] }));
  return {
    ...createMockTournament({ id: 'T', ownerId, date: '2027-03-06', teams, numberOfTeams: 4, matches, sportId: 'football-indoor', finalsConfig: { preset: 'none', tiebreaker: 'shootout' } }),
    version: 1,
    changeRevision,
  };
}

/** „Olli verschiebt die folgenden Zeiten um 5 Minuten“ – die Rechnung der Verschiebe-Funktion. */
function verschoben(tournament: Tournament): Tournament {
  const plan = planShift(tournament.matches, { from: { kind: 'match', matchId: FINALE }, minutes: 5 }, tournament, {
    now: um('08:00'),
    statusOf: (m) => (m.matchStatus === 'finished' ? 'finished' : 'scheduled'),
    actualStartOf: () => undefined,
  });
  expect(plan.changes.length).toBeGreaterThan(0);
  return { ...tournament, matches: plan.matches, updatedAt: new Date().toISOString() };
}

const seite = (slot: Match['slotA'] | undefined) => (slot?.kind === 'team' ? slot.teamId : 'offen');

describe('Zeiten verschieben aus altem Stand ändert keine Besetzung (@TM-168, @TM-169)', () => {
  const offlineRepos: OfflineRepository[] = [];

  beforeEach(() => {
    stores.raw.clear();
    stores.kv.clear();
    net.online = true;
    vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => net.online);
    vi.stubGlobal('indexedDB', new IDBFactory());
  });
  afterEach(() => {
    for (const repo of offlineRepos.splice(0)) { repo.mutationQueue.dispose(); }
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  /** Ollis Gerät kennt `lokal`; der Server hat zunächst denselben Stand, das Turnier ist offen. */
  async function ollisGeraet(lokal: Stand, options: { rpcMissing?: boolean } = {}) {
    const revisions = new Map(turnier().matches.map((m) => [m.id, 1]));
    const cloud = createFakeCloud({ tournament: turnier(lokal), revisions });
    let stand = turnier(lokal);
    const write = (next: Tournament) => { stand = next; cloud.setState({ tournament: next, revisions }); };
    server.client = createFakeSaveClient({ read: () => stand, write }, turnier(lokal), options);
    const echt = new SupabaseRepository();
    // Antwort des Servers: sofort, erst nach Freigabe, oder sie geht verloren (der Server hat dann trotzdem gespeichert)
    let antwort: () => Promise<void> = () => Promise.resolve();
    cloud.fake.save.mockImplementation(async (t: Tournament, saveOptions?: { mustExist?: boolean }) => {
      if (!net.online) { throw new TypeError('Failed to fetch'); }
      const version = await echt.save(t, saveOptions);
      await antwort();
      return version;
    });
    stores.raw.set('tournaments', [turnier(lokal)]);
    const repo = new OfflineRepository(new LocalStorageRepository(), cloud.fake as never, OLLI);
    offlineRepos.push(repo);
    repos.current = { tournamentRepository: repo, isRealtimeEnabled: true };
    const { result, unmount } = renderHook(() => useTournamentManager('T'));
    await act(async () => { await settle(); });
    await waitFor(() => expect(result.current.tournament).not.toBeNull());

    return {
      cloud,
      repo,
      result,
      schliessen: unmount,
      stand: () => stand,
      antwortKommtSpaeter() {
        let frei: () => void = () => undefined;
        let verloren: () => void = () => undefined;
        const tor = new Promise<void>((resolve, reject) => {
          frei = resolve;
          verloren = () => reject(new TypeError('Failed to fetch'));
        });
        antwort = () => { antwort = () => Promise.resolve(); return tor; };
        return { kommt: () => { frei(); }, gehtVerloren: () => { verloren(); } };
      },
      /** Neuer Stand am Server (Gerät eines anderen Menschen), den Ollis Gerät noch nicht kennt. */
      serverAendert(next: Stand): void { write({ ...turnier(next, 10), version: stand.version }); },
      finale() {
        const finale = stand.matches.find((m) => m.id === FINALE)!;
        return { heim: seite(finale.slotA), gast: seite(finale.slotB), anstoss: finale.scheduledTime };
      },
      async speichern(aendern: (t: Tournament) => Tournament = verschoben): Promise<void> {
        await act(async () => {
          await result.current.handleTournamentUpdate(aendern(result.current.tournament!));
          await settle();
        });
      },
      /** Warten, bis das Speichern angekommen ist; dann meldet der Server die geänderten Spielzeilen. */
      async angekommen(): Promise<void> {
        await waitFor(() => expect(repo.mutationQueue.hasPending('T')).toBe(false), { timeout: 5_000 });
        expect(repo.mutationQueue.hasFailed('T', ['SAVE_TOURNAMENT'])).toBe(false);
        await act(async () => { push.onUpdate(); await settle(); });
      },
      async zeigt(erwartet: string): Promise<void> {
        await waitFor(() => {
          const finale = result.current.tournament?.matches.find((m) => m.id === FINALE);
          expect({ heim: seite(finale?.slotA), anstoss: finale?.scheduledTime && new Date(finale.scheduledTime) })
            .toEqual({ heim: erwartet, anstoss: um('10:35') });
        }, { timeout: 5_000 });
      },
    };
  }

  const altFinale: Stand = { [HF1]: beendet(2, 0), [FINALE]: heim(teamSlot(FC_NORD, SIEGER_HF1)) };

  for (const [weg, options] of [['ein Aufruf', {}], ['alter Weg', { rpcMissing: true }]] as const) {
    it(`@TM-168 Wertung zurückgenommen (${weg}): neue Uhrzeit, Heimseite bleibt „Sieger Halbfinale 1“`, async () => {
      const g = await ollisGeraet(altFinale, options);
      g.serverAendert({});

      await g.speichern();
      await g.angekommen();

      expect(g.finale()).toEqual({ heim: 'offen', gast: 'offen', anstoss: um('10:35') });
      await g.zeigt('offen');
    });

    it(`@TM-168 Halbfinale 1 korrigiert (${weg}): neue Uhrzeit, Heimseite „DJK Berg“`, async () => {
      const g = await ollisGeraet(altFinale, options);
      g.serverAendert({ [HF1]: beendet(1, 3), [FINALE]: heim(teamSlot(DJK_BERG, SIEGER_HF1)) });

      await g.speichern();
      await g.angekommen();

      expect(g.finale()).toEqual({ heim: DJK_BERG, gast: 'offen', anstoss: um('10:35') });
      await g.zeigt(DJK_BERG);
    });
  }

  it('@TM-168 Gruppenplatz: Gruppe am Server neu abgeschlossen -> das Team des Servers bleibt', async () => {
    const platz = (team: string): Partial<Match> => ({ slotA: teamSlot(team, ERSTER_A), originA: ERSTER_A });
    const g = await ollisGeraet({ [FINALE]: platz(FC_NORD) });
    g.serverAendert({ [FINALE]: platz(DJK_BERG) });

    await g.speichern();
    await g.angekommen();

    expect(g.finale()).toMatchObject({ heim: DJK_BERG, anstoss: um('10:35') });
    await g.zeigt(DJK_BERG);
  });

  it('@TM-169 eine von Hand gesetzte Seite kommt am Server an', async () => {
    const g = await ollisGeraet(altFinale);

    await g.speichern((t) => ({
      ...verschoben(t),
      matches: verschoben(t).matches.map((m) => (m.id === FINALE ? assignTeamToSide(m, 'A', SV_SUED) : m)),
    }));
    await g.angekommen();

    expect(g.finale()).toMatchObject({ heim: SV_SUED });
    await g.zeigt(SV_SUED);
  });

  it('@TM-168 ohne Netz verschoben, inzwischen am Server geleert -> nach dem Senden bleibt „Sieger Halbfinale 1“', async () => {
    const g = await ollisGeraet(altFinale);
    net.online = false;
    await g.speichern();
    g.serverAendert({});

    net.online = true;
    await act(async () => { window.dispatchEvent(new Event('online')); await settle(); });
    await g.angekommen();

    expect(g.finale()).toEqual({ heim: 'offen', gast: 'offen', anstoss: um('10:35') });
    await g.zeigt('offen');
  });

  it('@TM-168 Gegenbeispiel ohne Konto: verschieben lässt die Besetzung auf dem Gerät stehen', async () => {
    stores.raw.set('tournaments', [turnier(altFinale, 0, 'guest')]);
    repos.current = { tournamentRepository: new LocalStorageRepository({ viewer: 'guest' }), isRealtimeEnabled: false };
    const { result } = renderHook(() => useTournamentManager('T'));
    await waitFor(() => expect(result.current.tournament).not.toBeNull());

    await act(async () => { await result.current.handleTournamentUpdate(verschoben(result.current.tournament!)); await settle(); });

    const finale = (stores.raw.get('tournaments') as Tournament[])[0].matches.find((m) => m.id === FINALE);
    expect(finale?.slotA).toMatchObject({ kind: 'team', teamId: FC_NORD });
    expect(new Date(finale!.scheduledTime!)).toEqual(um('10:35'));
  });

  it('@TM-169 Neuanlage bzw. Übernahme eines Gast-Turniers: das besetzte Finale kommt an', async () => {
    let stand: Tournament | null = null;
    server.client = createFakeSaveClient({ read: () => stand, write: (next) => { stand = next; } }, turnier(altFinale));

    await new SupabaseRepository().save(turnier(altFinale));

    const finale = (stand as Tournament | null)?.matches.find((m) => m.id === FINALE);
    expect(finale?.slotA).toMatchObject({ kind: 'team', teamId: FC_NORD, resolvedFrom: SIEGER_HF1 });
  });

  it('@TM-169 ein neues besetztes Spiel in einem bestehenden Turnier (neu erzeugter Spielplan) behält seine Besetzung', async () => {
    const ohneFinale = turnier();
    ohneFinale.matches = ohneFinale.matches.filter((m) => m.id !== FINALE);
    let stand: Tournament = ohneFinale;
    server.client = createFakeSaveClient({ read: () => stand, write: (next) => { stand = next; } }, ohneFinale);

    await new SupabaseRepository().save(turnier(altFinale));

    expect(stand.matches.find((m) => m.id === FINALE)?.slotA).toMatchObject({ kind: 'team', teamId: FC_NORD });
  });

  // Befund C-SPEICHERN-ANZEIGE-ALTE-BESETZUNG: nach der Bestätigung liest das Gerät einmal frisch (ohne weitere Meldung)
  const LANGE = { timeout: 8_000 };
  const lesungen = (g: Awaited<ReturnType<typeof ollisGeraet>>) => g.cloud.fake.getWithMatchRevisions.mock.calls.length;
  /** Bis der Server gespeichert hat, die Antwort aber noch aussteht; dann kommt seine Meldung an und wird gelesen. */
  async function meldungVorAntwort(g: Awaited<ReturnType<typeof ollisGeraet>>) {
    const antworten = g.antwortKommtSpaeter();
    await g.speichern();
    await waitFor(() => expect(g.finale().anstoss).toEqual(um('10:35')), LANGE);
    const vorher = lesungen(g);
    await act(async () => { push.onUpdate(); await settle(); });
    await waitFor(() => expect(lesungen(g)).toBeGreaterThan(vorher), LANGE);
    await act(async () => { await settle(); });
    expect(g.repo.mutationQueue.hasPending('T')).toBe(true);
    return antworten;
  }
  const warteschlangeLeer = (g: Awaited<ReturnType<typeof ollisGeraet>>) =>
    waitFor(() => expect(g.repo.mutationQueue.hasPending('T')).toBe(false), LANGE);

  it('@TM-168 Meldung kommt vor der Antwort: nach der Bestätigung zeigt das Gerät „Sieger Halbfinale 1“', async () => {
    const g = await ollisGeraet(altFinale);
    g.serverAendert({});

    const antwort = await meldungVorAntwort(g);
    await act(async () => { antwort.kommt(); await settle(); });
    await warteschlangeLeer(g);

    await g.zeigt('offen');
    const lokal = (stores.raw.get('tournaments') as Tournament[])[0].matches.find((m) => m.id === FINALE);
    expect(seite(lokal?.slotA)).toBe('offen');
    expect(g.finale()).toEqual({ heim: 'offen', gast: 'offen', anstoss: um('10:35') });
    expect(g.cloud.fake.save).toHaveBeenCalledTimes(1); // das Lesen löst kein Speichern aus
  }, 30_000);

  it('@TM-168 Antwort geht verloren, Wiederholung „already_applied“: danach zeigt das Gerät den Serverstand', async () => {
    const g = await ollisGeraet(altFinale);
    g.serverAendert({ [HF1]: beendet(1, 3), [FINALE]: heim(teamSlot(DJK_BERG, SIEGER_HF1)) });

    const antwort = await meldungVorAntwort(g);
    await act(async () => { antwort.gehtVerloren(); await settle(); });
    await act(async () => { window.dispatchEvent(new Event('online')); await settle(); });
    await warteschlangeLeer(g);

    await g.zeigt(DJK_BERG);
    expect(g.repo.mutationQueue.hasFailed('T', ['SAVE_TOURNAMENT'])).toBe(false);
    expect(g.stand().version).toBe(2); // die Wiederholung hat am Server nichts geändert
  }, 30_000);

  it('@TM-168 mehrere Speicherungen kurz hintereinander: ein Lesen nach der letzten Bestätigung', async () => {
    const g = await ollisGeraet(altFinale);
    net.online = false;
    await g.speichern();
    await g.speichern((t) => ({ ...t, title: 'Live-Cup Ost', updatedAt: new Date().toISOString() }));
    g.serverAendert({});
    const vorher = lesungen(g);

    net.online = true;
    await act(async () => { window.dispatchEvent(new Event('online')); await settle(); });
    await warteschlangeLeer(g);

    await g.zeigt('offen');
    expect(lesungen(g) - vorher).toBe(1);
  }, 30_000);

  it('@TM-168 scheitert das Lesen nach der Bestätigung, bleibt das Speichern gültig, ohne Fehlerhinweis', async () => {
    const g = await ollisGeraet(altFinale);
    g.serverAendert({});
    g.cloud.fake.getWithMatchRevisions.mockImplementation(async () => { throw new TypeError('Failed to fetch'); });
    const vorher = lesungen(g);

    await g.speichern();
    await warteschlangeLeer(g);
    await waitFor(() => expect(lesungen(g)).toBeGreaterThan(vorher), LANGE);
    await act(async () => { await settle(); });

    expect(g.finale()).toEqual({ heim: 'offen', gast: 'offen', anstoss: um('10:35') });
    expect(g.repo.mutationQueue.hasFailed('T', ['SAVE_TOURNAMENT'])).toBe(false);
    expect(g.result.current.loadingError).toBeNull();
    expect(g.result.current.tournament?.matches).toHaveLength(3);
    expect(g.cloud.fake.save).toHaveBeenCalledTimes(1);
  }, 30_000);

  it('@TM-168 wird die Ansicht erst nach der Meldung geschlossen und neu geöffnet, liest sie trotzdem frisch', async () => {
    const platz = (team: string): Partial<Match> => ({ slotA: teamSlot(team, ERSTER_A), originA: ERSTER_A });
    const g = await ollisGeraet({ [FINALE]: platz(FC_NORD) });
    g.serverAendert({ [FINALE]: platz(DJK_BERG) });
    const antwort = await meldungVorAntwort(g);
    g.schliessen();
    await act(async () => { antwort.kommt(); await settle(); });
    await warteschlangeLeer(g);

    const neu = renderHook(() => useTournamentManager('T'));
    await waitFor(() => expect(seite(neu.result.current.tournament?.matches.find((m) => m.id === FINALE)?.slotA)).toBe(DJK_BERG), { timeout: 3_000 });
  }, 30_000);
});
