/**
 * @AB-062 Der echte Ladeweg (Ebene „App“): `useTournamentManager` mit echtem `TournamentService` und echtem `OfflineRepository` über einer
 * Fake-Cloud. Der Hook meldet in `serverAbruf`, wie der Abruf beim Server ausging; das Laden selbst und `loadingError` bleiben wie bisher
 * (das lokale Lesen wirft nie), damit die Seite Fehler und fehlende Antwort erkennt, ohne „kein Recht“ zu behaupten.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';

const stores = vi.hoisted(() => ({ raw: new Map<string, unknown>(), queue: new Map<string, string>() }));

vi.mock('../../core/storage/StorageFactory', () => ({
  createStorage: () => Promise.resolve({
    get: (key: string) => Promise.resolve(stores.raw.get(key)),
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

vi.mock('../useRealtimeTournament', () => ({ useRealtimeTournament: () => ({ isConnected: false, status: 'disconnected' }) }));
vi.mock('../../features/match-engine/useMatchEngineContext', () => ({ useMatchEngineContextOptional: () => null }));
const repoHolder = vi.hoisted((): { current: unknown } => ({ current: null }));
vi.mock('../../core/contexts/RepositoryContext', () => ({
  useRepositories: () => ({ tournamentRepository: repoHolder.current, isRealtimeEnabled: false }),
}));

import { OfflineRepository } from '../../core/repositories/OfflineRepository';
import { LocalStorageRepository } from '../../core/repositories/LocalStorageRepository';
import { CLOUD_READ_TIMEOUT_MS } from '../../core/repositories/cloudAdoption';
import { createFakeCloud } from '../../test/fakeCloudRepository';
import { createMockMatch, createMockTournament } from '../../test/factories';
import { useTournamentManager } from '../useTournamentManager';

const turnier = () => createMockTournament({ id: 'T', ownerId: 'olli', version: 7, matches: [createMockMatch({ id: 'm1', matchStatus: 'scheduled' })] });
const stand = () => ({ tournament: turnier(), revisions: new Map([['m1', 1]]) });

describe('@AB-062 useTournamentManager meldet den Ausgang des Abrufs beim Server [App]', () => {
  let repo: OfflineRepository | null = null;

  function baue(cloud: ReturnType<typeof createFakeCloud>): void {
    repo = new OfflineRepository(new LocalStorageRepository(), cloud.fake as never, 'olli');
    repoHolder.current = repo;
  }

  beforeEach(() => {
    vi.stubGlobal('navigator', { onLine: true });
    stores.raw.clear();
    stores.queue.clear();
  });
  afterEach(() => {
    repo?.mutationQueue.dispose();
    repo = null;
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('@AB-062 Zeile 2 [App] das Gerät kennt das Turnier, der Server antwortet mit einem Fehler: das Turnier steht da, `serverAbruf` wird „fehler“, `loadingError` bleibt leer', async () => {
    stores.raw.set('tournaments', [turnier()]);
    const cloud = createFakeCloud(stand());
    cloud.fake.getWithMatchRevisions.mockRejectedValueOnce(new Error('500 Server Error'));
    baue(cloud);

    const { result } = renderHook(() => useTournamentManager('T'));

    await waitFor(() => expect(result.current.serverAbruf).toBe('fehler'));
    expect(result.current.tournament?.id).toBe('T');
    expect(result.current.isLoading).toBe(false);
    expect(result.current.loadingError).toBeNull();
  });

  it('@AB-062 Zeile 3 [App] das Gerät kennt das Turnier nicht, der Server antwortet mit einem Fehler: kein Turnier, `serverAbruf` „fehler“ (die Seite zeigt „konnte nicht geladen werden“, nicht „kein Recht“)', async () => {
    const cloud = createFakeCloud(stand());
    cloud.fake.getWithMatchRevisions.mockRejectedValueOnce(new Error('500 Server Error'));
    baue(cloud);

    const { result } = renderHook(() => useTournamentManager('T'));

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.tournament).toBeNull();
    expect(result.current.serverAbruf).toBe('fehler');
  });

  it('Zusatz, @AB-062 Zeile 4 [App] (in der App erst nach F-5 erreichbar) das Gerät kennt das Turnier nicht, der Server antwortet noch nicht: `isLoading` und `serverAbruf` „laeuft“ stehen, bis der Abruf endet', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    const cloud = createFakeCloud(stand());
    cloud.holdNextRead();
    baue(cloud);

    const { result } = renderHook(() => useTournamentManager('T'));

    await act(async () => { await vi.advanceTimersByTimeAsync(CLOUD_READ_TIMEOUT_MS - 1_000); });
    expect(result.current.isLoading).toBe(true);
    expect(result.current.serverAbruf).toBe('laeuft');
  });

  it('@AB-062 Zeile 5 [App] das Gerät kennt das Turnier nicht, der Abruf endet ohne Antwort: kein Turnier, `serverAbruf` „abgelaufen“', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    const cloud = createFakeCloud(stand());
    cloud.holdNextRead();
    baue(cloud);

    const { result } = renderHook(() => useTournamentManager('T'));
    await act(async () => { await vi.advanceTimersByTimeAsync(CLOUD_READ_TIMEOUT_MS); });

    expect(result.current.isLoading).toBe(false);
    expect(result.current.tournament).toBeNull();
    expect(result.current.serverAbruf).toBe('abgelaufen');
  });

  it('Zusatz zu @AB-062 Zeile 3 [App] „Nochmal versuchen“ (frisches Laden) nach einem Fehler: antwortet der Server jetzt, steht das Turnier da und `serverAbruf` ist „ok“', async () => {
    const cloud = createFakeCloud(stand());
    cloud.fake.getWithMatchRevisions.mockRejectedValueOnce(new Error('500 Server Error'));
    baue(cloud);
    const { result } = renderHook(() => useTournamentManager('T'));
    await waitFor(() => expect(result.current.serverAbruf).toBe('fehler'));

    await act(async () => { await result.current.nochmalVersuchen(); });

    await waitFor(() => expect(result.current.tournament?.id).toBe('T'));
    expect(result.current.serverAbruf).toBe('ok');
  });

  it('Gegenbeispiel zu @AB-062 Zeile 3 [App] der Server antwortet, kennt das Turnier aber nicht (echtes „kein Recht“): kein Turnier, `serverAbruf` „ok“', async () => {
    const cloud = createFakeCloud({ tournament: createMockTournament({ id: 'ANDERES', ownerId: 'olli', version: 1 }), revisions: new Map() });
    baue(cloud);

    const { result } = renderHook(() => useTournamentManager('T'));

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.tournament).toBeNull();
    expect(result.current.serverAbruf).toBe('ok');
  });

  it('Zusatz zu @AB-062 Zeile 2 [App] der erste Abruf scheitert, ein späteres frisches Lesen (Push, Takt, Wiederverbinden) gelingt: `serverAbruf` wird wieder „ok“, der Hinweis fällt weg', async () => {
    stores.raw.set('tournaments', [turnier()]);
    const cloud = createFakeCloud(stand());
    cloud.fake.getWithMatchRevisions.mockRejectedValueOnce(new Error('500 Server Error'));
    baue(cloud);
    const { result } = renderHook(() => useTournamentManager('T'));
    await waitFor(() => expect(result.current.serverAbruf).toBe('fehler'));

    await act(async () => { await result.current.reload({ fresh: true }); });

    expect(result.current.serverAbruf).toBe('ok');
    expect(result.current.tournament?.id).toBe('T');
  });

  it('Zusatz zu @AB-048 Zeile 4 / @AB-062 Zeile 2 [App] Start ohne Netz, dann kommt das Netz: kein Serverfehler ohne Netz; die Rückkehr des Netzes löst ohne Handgriff ein Lesen aus, `serverAbruf` wird „ok“', async () => {
    stores.raw.set('tournaments', [turnier()]);
    vi.stubGlobal('navigator', { onLine: false });
    const cloud = createFakeCloud(stand());
    cloud.fake.getWithMatchRevisions.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    baue(cloud);
    const { result } = renderHook(() => useTournamentManager('T'));
    await waitFor(() => expect(cloud.fake.getWithMatchRevisions).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    await act(async () => { await Promise.resolve(); });
    expect(result.current.serverAbruf).not.toBe('fehler');

    vi.stubGlobal('navigator', { onLine: true });
    act(() => { window.dispatchEvent(new Event('online')); });

    await waitFor(() => expect(result.current.serverAbruf).toBe('ok'));
  });
});
