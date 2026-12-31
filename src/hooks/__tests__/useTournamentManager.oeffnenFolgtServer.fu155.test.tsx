/**
 * @FU-155 (Befund C-ERSTES-VERBINDEN-OHNE-NACHLESEN): Ein Gerät mit älterer Kopie zeigt nach dem Öffnen den Stand des Servers.
 * Ebene [Hook] mit ECHTEM `OfflineRepository` und Fake-Cloud; kein Push und kein Änderungssignal nach dem Öffnen.
 * Gegenfälle: gleicher Stand, ohne Netz, Turnierwechsel während des Abrufs, ungesendete eigene Änderung (@FU-108), Öffnen
 * schreibt nichts (@W5-042), angefangene Eingabe (@FU-134).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { Tournament } from '../../core/models/types';

const stores = vi.hoisted(() => ({ raw: new Map<string, unknown>(), queue: new Map<string, string>() }));
const repo = vi.hoisted((): { current: unknown } => ({ current: null }));

vi.mock('../../core/storage/StorageFactory', () => ({
  createStorage: () => Promise.resolve({
    get: (key: string) => Promise.resolve(structuredClone(stores.raw.get(key))),
    set: (key: string, value: unknown) => { stores.raw.set(key, structuredClone(value)); return Promise.resolve(); },
  }),
}));
vi.mock('../../core/utils/safeStorage', () => ({
  safeLocalStorage: {
    getItem: vi.fn((key: string) => stores.queue.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => { stores.queue.set(key, value); }),
    setItemPersisted: vi.fn((key: string, value: string) => { stores.queue.set(key, value); return true; }),
    getIsAvailable: vi.fn(() => true),
    removeItem: vi.fn((key: string) => { stores.queue.delete(key); }),
  },
}));
vi.mock('../../lib/sentry', () => ({ captureFeatureError: vi.fn() }));
vi.mock('../../lib/supabase', () => ({
  isSupabaseConfigured: true,
  supabase: { auth: { getSession: vi.fn(async () => ({ data: { session: { user: { id: 'olli' } } }, error: null })) } },
}));
vi.mock('../../core/contexts/RepositoryContext', () => ({
  useRepositories: () => ({ tournamentRepository: repo.current, isRealtimeEnabled: true }),
}));
// Der Kanal tritt zum ERSTEN Mal bei; danach kommt weder ein Push noch ein Änderungssignal
vi.mock('../useRealtimeTournament', () => ({
  useRealtimeTournament: () => ({ isConnected: true, status: 'connected' }),
}));
vi.mock('../../core/realtime/displaySignal', () => ({ subscribeDisplaySignal: () => () => undefined }));
vi.mock('../../features/match-engine/useMatchEngineContext', () => ({ useMatchEngineContextOptional: () => null }));

import { useTournamentManager } from '../useTournamentManager';
import { OfflineRepository } from '../../core/repositories/OfflineRepository';
import { LocalStorageRepository } from '../../core/repositories/LocalStorageRepository';
import { createFakeCloud, type FakeCloudState } from '../../test/fakeCloudRepository';
import { createMockMatch, createMockTournament } from '../../test/factories';

const revisions = () => new Map([['m1', 1]]);
function stand(id: string, overrides: Partial<Tournament> = {}): Tournament {
  return createMockTournament({
    id, title: 'Live-Cup', ownerId: 'olli', version: 7, changeRevision: 3, lifecycleStatus: 'fixed',
    matches: [createMockMatch({ id: 'm1', matchStatus: 'finished', scoreA: 2, scoreB: 1 })], ...overrides,
  });
}
/** Olli hat am Handy abgeschlossen: `finish_tournament` setzt den Zustand und zählt `change_revision`. */
const abgeschlossen = (id: string): Tournament => stand(id, { changeRevision: 4, lifecycleStatus: 'finished', finishedAt: '2026-12-30T12:00:00.000Z' });
const server = (tournament: Tournament): FakeCloudState => ({ tournament, revisions: revisions() });

/** Wartet, bis alle angestoßenen Speicher- und Cloud-Schritte durch sind (ohne feste Wartezeit). */
async function ausschwingen(): Promise<void> {
  await act(async () => { for (let i = 0; i < 30; i++) { await new Promise<void>((resolve) => setImmediate(resolve)); } });
}

describe('@FU-155 [Hook] Beim Öffnen folgt die Anzeige dem Server', () => {
  const created: OfflineRepository[] = [];
  const onLine = { value: true };

  function oeffnenMit(cloud: ReturnType<typeof createFakeCloud>): OfflineRepository {
    const offline = new OfflineRepository(new LocalStorageRepository(), cloud.fake as never, 'olli');
    created.push(offline);
    repo.current = offline;
    return offline;
  }
  const anzeige = (id = 'T') => renderHook(({ turnier }) => useTournamentManager(turnier), { initialProps: { turnier: id } });

  beforeEach(() => {
    onLine.value = true;
    vi.stubGlobal('navigator', Object.create(window.navigator, { onLine: { get: () => onLine.value } }));
    stores.raw.clear();
    stores.queue.clear();
    stores.raw.set('tournaments', [stand('T'), stand('U', { title: 'Anderer Cup' })]);
  });

  afterEach(() => {
    created.splice(0).forEach((offline) => offline.mutationQueue.dispose());
    vi.unstubAllGlobals();
  });

  it('Kopie „läuft“, Server „abgeschlossen“, kein Signal nach dem Öffnen: die Anzeige zeigt den Abschluss, mit genau einem Abruf', async () => {
    const cloud = createFakeCloud(server(abgeschlossen('T')));
    const antwort = cloud.holdNextRead();
    oeffnenMit(cloud);
    const { result } = anzeige();
    await waitFor(() => expect(result.current.tournament?.lifecycleStatus).toBe('fixed')); // die Kopie steht sofort

    antwort.release();

    await waitFor(() => expect(result.current.tournament?.lifecycleStatus).toBe('finished'));
    await ausschwingen();
    expect(cloud.fake.getWithMatchRevisions, 'kein zusätzlicher Abruf').toHaveBeenCalledTimes(1);
    expect(result.current.loadingError).toBeNull();
    expect(result.current.isLoading).toBe(false);
  });

  it('@W5-042 das Öffnen schreibt nichts: kein Speichern am Server, nichts in der Warteschlange', async () => {
    const cloud = createFakeCloud(server(abgeschlossen('T')));
    const offline = oeffnenMit(cloud);
    const { result } = anzeige();
    await waitFor(() => expect(result.current.tournament?.lifecycleStatus).toBe('finished'));
    await ausschwingen();

    expect(cloud.fake.save).not.toHaveBeenCalled();
    expect(cloud.fake.updateMatches).not.toHaveBeenCalled();
    expect(cloud.fake.updateTournamentMetadata).not.toHaveBeenCalled();
    expect(offline.mutationQueue.hasPendingOf('T', ['SAVE_TOURNAMENT', 'UPDATE_MATCHES', 'UPDATE_TOURNAMENT_METADATA'])).toBe(false);
  });

  it('Gegenbeispiel: gleicher Stand – die Anzeige bekommt keinen zweiten Stand', async () => {
    const cloud = createFakeCloud(server(stand('T')));
    const antwort = cloud.holdNextRead();
    oeffnenMit(cloud);
    const { result } = anzeige();
    await waitFor(() => expect(result.current.tournament).not.toBeNull());
    const erster = result.current.tournament;

    antwort.release();
    await waitFor(() => expect(result.current.serverAbruf).toBe('ok'));
    await ausschwingen();

    expect(result.current.tournament).toBe(erster);
    expect(cloud.fake.getWithMatchRevisions).toHaveBeenCalledTimes(1);
  });

  it('Gegenbeispiel: ohne Netz bleibt die Kopie sichtbar, ohne Fehlermeldung', async () => {
    onLine.value = false;
    const cloud = createFakeCloud(server(abgeschlossen('T')));
    cloud.fake.getWithMatchRevisions.mockRejectedValue(new TypeError('Failed to fetch'));
    oeffnenMit(cloud);
    const { result } = anzeige();
    await waitFor(() => expect(result.current.tournament).not.toBeNull());
    await ausschwingen();

    expect(result.current.tournament?.lifecycleStatus).toBe('fixed');
    expect(result.current.loadingError).toBeNull();
    expect(result.current.isLoading).toBe(false);
  });

  it('Gegenbeispiel: Turnierwechsel während des Abrufs – nichts landet unter der falschen Adresse', async () => {
    const cloud = createFakeCloud(server(abgeschlossen('T')));
    const antwort = cloud.holdNextRead();
    oeffnenMit(cloud);
    const { result, rerender } = anzeige('T');
    await waitFor(() => expect(result.current.tournament?.id).toBe('T'));

    rerender({ turnier: 'U' }); // „U“ kennt die Fake-Cloud nicht: es bleibt bei der Kopie
    await waitFor(() => expect(result.current.tournament?.id).toBe('U'));
    antwort.release();
    await ausschwingen();

    expect(result.current.tournament?.id).toBe('U');
    expect(result.current.tournament?.lifecycleStatus).toBe('fixed');
  });

  it('@FU-108 eine ungesendete eigene Änderung wird nicht verdeckt', async () => {
    onLine.value = false; // Speichern bleibt in der Warteschlange
    const cloud = createFakeCloud(server(abgeschlossen('T')));
    const offline = oeffnenMit(cloud);
    await offline.save(stand('T', { title: 'Ollis neuer Name' }));
    const { result } = anzeige();
    await waitFor(() => expect(result.current.serverAbruf).toBe('ok'));
    await ausschwingen();

    expect(result.current.tournament?.title).toBe('Ollis neuer Name');
  });

  it('die Anzeige bekommt den neuen Stand genau einmal', async () => {
    const cloud = createFakeCloud(server(abgeschlossen('T')));
    const antwort = cloud.holdNextRead();
    oeffnenMit(cloud);
    const gezeigt = new Set<unknown>();
    const { result } = anzeige();
    await waitFor(() => expect(result.current.tournament).not.toBeNull());
    gezeigt.add(result.current.tournament);
    antwort.release();
    await waitFor(() => expect(result.current.tournament?.lifecycleStatus).toBe('finished'));
    gezeigt.add(result.current.tournament);
    await ausschwingen();
    gezeigt.add(result.current.tournament);
    expect(gezeigt.size).toBe(2);
  });

  it('Abschluss auf demselben Gerät, sofort danach Tabellen: das neue Fenster hängt am laufenden Abruf und folgt ihm', async () => {
    const cloud = createFakeCloud(server(stand('T')));
    oeffnenMit(cloud);
    const verwaltung = anzeige();
    await waitFor(() => expect(verwaltung.result.current.serverAbruf).toBe('ok'));

    cloud.setState(server(abgeschlossen('T'))); // am Server abgeschlossen ...
    const antwort = cloud.holdNextRead();
    act(() => { void verwaltung.result.current.reload({ fresh: true }); }); // ... das Nachlesen danach läuft noch
    await waitFor(() => expect(cloud.fake.getWithMatchRevisions).toHaveBeenCalledTimes(2));
    verwaltung.unmount(); // Seitenwechsel zu den Tabellen

    const { result } = anzeige();
    await waitFor(() => expect(result.current.tournament?.lifecycleStatus).toBe('fixed'));
    antwort.release();

    await waitFor(() => expect(result.current.tournament?.lifecycleStatus).toBe('finished'));
    await ausschwingen();
    expect(cloud.fake.getWithMatchRevisions).toHaveBeenCalledTimes(2);
  });

  it('Gegenbeispiel: Kontowechsel bei gleicher Adresse während des Abrufs – der Stand des vorigen Kontos erscheint nicht wieder', async () => {
    const cloud = createFakeCloud(server(abgeschlossen('T')));
    const antwort = cloud.holdNextRead();
    oeffnenMit(cloud);
    const { result, rerender } = anzeige();
    await waitFor(() => expect(result.current.tournament?.id).toBe('T'));

    repo.current = new LocalStorageRepository({ viewer: 'guest' }); // Olli ist abgemeldet, der Gast sieht Ollis Turnier nicht
    rerender({ turnier: 'T' });
    await waitFor(() => expect(result.current.tournament).toBeNull());
    antwort.release();
    await ausschwingen();

    expect(result.current.tournament).toBeNull();
  });

  it('Gegenbeispiel: liegt inzwischen die Kopie eines anderen Kontos auf dem Gerät, wird sie nicht nachgereicht', async () => {
    const cloud = createFakeCloud(server(stand('T')));
    const antwort = cloud.holdNextRead();
    const offline = oeffnenMit(cloud);
    const melde = vi.fn();
    await offline.get('T', { onServerOutcome: melde });

    stores.raw.set('tournaments', [stand('T', { ownerId: 'maria', title: 'Marias Stand' })]);
    antwort.release();

    await waitFor(() => expect(melde).toHaveBeenCalled());
    expect(melde.mock.calls).toEqual([['ok']]);
  });
});
