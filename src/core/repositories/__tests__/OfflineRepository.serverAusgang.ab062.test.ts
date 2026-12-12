/**
 * @AB-062 Der Lader meldet, wie der Abruf beim Server ausging (Ebene „App“: echtes `OfflineRepository` mit Fake-Cloud, ohne Anzeige).
 * Aus dem Gherkin (docs/anforderungen/2026-12-03_arbeitsplatz-aufbau-und-wege.md): Zeilen 1 bis 5 hängen daran, dass die Seite erfährt,
 * ob der Server antwortete, mit einem Fehler antwortete oder nicht antwortete. Die Meldung ändert nichts am Laden: die lokale Kopie
 * kommt wie bisher, `null` wie bisher, und sie schreibt nichts.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const stores = vi.hoisted(() => ({ raw: new Map<string, unknown>(), queue: new Map<string, string>() }));

vi.mock('../../storage/StorageFactory', () => ({
  createStorage: () => Promise.resolve({
    get: (key: string) => Promise.resolve(stores.raw.get(key)),
    set: (key: string, value: unknown) => { stores.raw.set(key, structuredClone(value)); return Promise.resolve(); },
  }),
}));
vi.mock('../../utils/safeStorage', () => ({
  safeLocalStorage: {
    getItem: vi.fn((key: string) => stores.queue.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => { stores.queue.set(key, value); }),
    setItemPersisted: vi.fn((key: string, value: string) => { stores.queue.set(key, value); return true; }),
    getIsAvailable: vi.fn(() => true),
    removeItem: vi.fn((key: string) => { stores.queue.delete(key); }),
  },
}));
vi.mock('../../../lib/sentry', () => ({ captureFeatureError: vi.fn() }));
vi.mock('../../../lib/supabase', () => ({
  isSupabaseConfigured: true,
  supabase: { auth: { getSession: vi.fn(async () => ({ data: { session: { user: { id: 'olli' } } }, error: null })) } },
}));

import { OfflineRepository } from '../OfflineRepository';
import { LocalStorageRepository } from '../LocalStorageRepository';
import { createFakeCloud } from '../../../test/fakeCloudRepository';
import { createMockMatch, createMockTournament } from '../../../test/factories';
import { CLOUD_READ_TIMEOUT_MS } from '../cloudAdoption';
import { CloudReadAbortedError } from '../../errors';

import type { ServerAbruf } from '../ITournamentRepository';

const turnier = () => createMockTournament({ id: 'T', ownerId: 'olli', version: 7, matches: [createMockMatch({ id: 'm1', matchStatus: 'scheduled' })] });
const stand = () => ({ tournament: turnier(), revisions: new Map([['m1', 1]]) });

async function flush(): Promise<void> {
  for (let i = 0; i < 20; i++) { await new Promise<void>((resolve) => setImmediate(resolve)); }
}

describe('@AB-062 Der Lader meldet den Ausgang des Abrufs beim Server [App]', () => {
  const created: OfflineRepository[] = [];
  const meldungen: ServerAbruf[] = [];
  const melde = (ausgang: ServerAbruf): void => { meldungen.push(ausgang); };

  function repoFor(cloud: ReturnType<typeof createFakeCloud>): OfflineRepository {
    const repo = new OfflineRepository(new LocalStorageRepository(), cloud.fake as never, 'olli');
    created.push(repo);
    return repo;
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    vi.stubGlobal('navigator', { onLine: true });
    stores.raw.clear();
    stores.queue.clear();
    meldungen.length = 0;
  });

  afterEach(() => {
    created.splice(0).forEach((repo) => repo.mutationQueue.dispose());
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('Zusatz zu @AB-062 Zeile 1 [App] das Gerät kennt das Turnier, der Server antwortet nicht: die lokale Kopie kommt sofort, der Ausgang „läuft“ bleibt unbemeldet, nach der Zeitgrenze „abgelaufen“', async () => {
    stores.raw.set('tournaments', [turnier()]);
    const cloud = createFakeCloud(stand());
    cloud.holdNextRead(); // hängt dauerhaft
    const repo = repoFor(cloud);

    const geladen = await repo.get('T', { onServerOutcome: melde });
    expect(geladen?.id).toBe('T'); // local-first wie bisher
    await flush();
    expect(meldungen).toEqual([]); // der Server hat noch nicht geantwortet
    await vi.advanceTimersByTimeAsync(CLOUD_READ_TIMEOUT_MS);
    await flush();
    expect(meldungen).toEqual(['abgelaufen']);
  });

  it('Zusatz zu @AB-062 Zeile 2 [App] das Gerät kennt das Turnier, der Server antwortet mit einem Fehler: die lokale Kopie kommt wie bisher, gemeldet wird „fehler“', async () => {
    stores.raw.set('tournaments', [turnier()]);
    const cloud = createFakeCloud(stand());
    cloud.fake.getWithMatchRevisions.mockRejectedValueOnce(new Error('500 Server Error'));
    const repo = repoFor(cloud);

    const geladen = await repo.get('T', { onServerOutcome: melde });
    await flush();

    expect(geladen?.id).toBe('T');
    expect(meldungen).toEqual(['fehler']);
  });

  it('Zusatz zu @AB-062 Zeile 3 [App] das Gerät kennt das Turnier nicht, der Server antwortet mit einem Fehler: Ergebnis wie bisher `null`, aber gemeldet wird „fehler“ (nicht „gibt es nicht“)', async () => {
    const cloud = createFakeCloud(stand());
    cloud.fake.getWithMatchRevisions.mockRejectedValueOnce(new Error('500 Server Error'));
    const repo = repoFor(cloud);

    expect(await repo.get('T', { onServerOutcome: melde })).toBeNull();

    expect(meldungen).toEqual(['fehler']);
  });

  it('Zusatz zu @AB-062 Zeile 5 [App] das Gerät kennt das Turnier nicht, der Abruf endet ohne Antwort: nach der Zeitgrenze `null` und „abgelaufen“', async () => {
    const cloud = createFakeCloud(stand());
    cloud.holdNextRead();
    const repo = repoFor(cloud);

    const geladen = repo.get('T', { onServerOutcome: melde });
    await vi.advanceTimersByTimeAsync(CLOUD_READ_TIMEOUT_MS);

    expect(await geladen).toBeNull();
    expect(meldungen).toEqual(['abgelaufen']);
  });

  it('Gegenbeispiel zu @AB-062 Zeile 3 [App] das Gerät kennt das Turnier nicht, der Server antwortet, kennt es aber nicht (echtes „kein Recht“ / „gibt es nicht“): `null` und „ok“', async () => {
    const cloud = createFakeCloud(stand());
    const repo = repoFor(cloud);

    expect(await repo.get('ANDERES', { onServerOutcome: melde })).toBeNull();

    expect(meldungen).toEqual(['ok']);
  });

  it('Gegenbeispiel zu @AB-062 [App] der Server antwortet: „ok“; ohne Rückruf (alle bisherigen Aufrufer) ändert sich nichts', async () => {
    stores.raw.set('tournaments', [turnier()]);
    const cloud = createFakeCloud(stand());
    const repo = repoFor(cloud);

    await repo.get('T', { onServerOutcome: melde });
    await flush();
    expect(meldungen).toEqual(['ok']);

    expect((await repo.get('T'))?.id).toBe('T'); // ohne Rückruf wie bisher
  });

  it('Zusatz zu @AB-062 Zeile 2 [App] mit `fresh`: der Server antwortet mit einem Fehler: die lokale Kopie, `onLocalFallback` wie bisher, und „fehler“', async () => {
    stores.raw.set('tournaments', [turnier()]);
    const cloud = createFakeCloud(stand());
    cloud.fake.getWithMatchRevisions.mockRejectedValueOnce(new Error('500 Server Error'));
    const repo = repoFor(cloud);
    const zurueck = vi.fn();

    const geladen = await repo.get('T', { fresh: true, onLocalFallback: zurueck, onServerOutcome: melde });

    expect(geladen?.id).toBe('T');
    expect(zurueck).toHaveBeenCalledTimes(1);
    expect(meldungen).toEqual(['fehler']);
  });

  it('Zusatz zu @AB-062 Zeile 5 [App] das Gerät kennt das Turnier nicht, der Abruf wird bei vorhandenem Netz abgebrochen: `null` und „abgelaufen“ (sonst lädt die Seite endlos)', async () => {
    const cloud = createFakeCloud(stand());
    cloud.fake.getWithMatchRevisions.mockRejectedValueOnce(new CloudReadAbortedError());
    const repo = repoFor(cloud);

    expect(await repo.get('T', { onServerOutcome: melde })).toBeNull();

    expect(meldungen).toEqual(['abgelaufen']);
  });

  it('Zusatz zu @AB-048 [App] das Gerät kennt das Turnier nicht, der Abruf wird ohne Netz abgebrochen: `null`, keine Meldung', async () => {
    vi.stubGlobal('navigator', { onLine: false });
    const cloud = createFakeCloud(stand());
    cloud.fake.getWithMatchRevisions.mockRejectedValueOnce(new CloudReadAbortedError());
    const repo = repoFor(cloud);

    expect(await repo.get('T', { onServerOutcome: melde })).toBeNull();

    expect(meldungen).toEqual([]);
  });

  it('Zusatz zu @AB-062 Zeile 5 [App] das Gerät kennt das Turnier, der Abruf im Hintergrund wird bei vorhandenem Netz abgebrochen: die lokale Kopie kommt, „abgelaufen“; ohne Netz keine Meldung', async () => {
    stores.raw.set('tournaments', [turnier()]);
    const cloud = createFakeCloud(stand());
    cloud.fake.getWithMatchRevisions.mockRejectedValueOnce(new CloudReadAbortedError());
    const repo = repoFor(cloud);
    expect((await repo.get('T', { onServerOutcome: melde }))?.id).toBe('T');
    await flush();
    expect(meldungen).toEqual(['abgelaufen']);

    meldungen.length = 0;
    vi.stubGlobal('navigator', { onLine: false });
    cloud.fake.getWithMatchRevisions.mockRejectedValueOnce(new CloudReadAbortedError());
    await repo.get('T', { onServerOutcome: melde });
    await flush();
    expect(meldungen).toEqual([]);
  });
});
