/**
 * Seite „Arbeitsplatz“ über den echten Lader (Ebene „App“), aus dem Gherkin von @AB-062 und @AB-048:
 * `ArbeitsplatzScreen` mit echtem `useTournamentManager`, echtem `TournamentService` und echtem `OfflineRepository` über einer Fake-Cloud.
 * Ersetzt sind nur Zugang, Ansicht, Hintergrundpflicht und Online-Anzeige. Prüft, was der Mensch sieht, wenn der Server ausbleibt.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { initRealDeI18n } from '../../test/realDeI18n';

vi.unmock('i18next');
vi.unmock('react-i18next');

const stores = vi.hoisted(() => ({ raw: new Map<string, unknown>(), queue: new Map<string, string>(), neuLesen: { current: (): void => undefined } }));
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
vi.mock('../../hooks/useRealtimeTournament', () => ({ useRealtimeTournament: () => ({ isConnected: false, status: 'disconnected' }) }));
vi.mock('../../features/match-engine/useMatchEngineContext', () => ({ useMatchEngineContextOptional: () => null }));
const repoHolder = vi.hoisted((): { current: unknown } => ({ current: null }));
vi.mock('../../core/contexts/RepositoryContext', () => ({
  useRepositories: () => ({ tournamentRepository: repoHolder.current, isRealtimeEnabled: false }),
}));
vi.mock('../../hooks/useAutoRecompletion', () => ({ useAutoRecompletion: (_id: string, _t: unknown, neu: () => void) => { stores.neuLesen.current = neu; } }));
vi.mock('../../features/arbeitsplatz/hooks/useArbeitsplatzZugang', () => ({ useArbeitsplatzZugang: () => ({ ergebnis: 'offen', turnierZustand: 'laeuft' }) }));
vi.mock('../../features/arbeitsplatz/ArbeitsplatzAnsicht', () => ({
  ArbeitsplatzAnsicht: ({ ladeHinweis }: { ladeHinweis?: string }) => <div data-testid="ansicht" data-lade-hinweis={ladeHinweis ?? ''} />,
}));

import { OfflineRepository } from '../../core/repositories/OfflineRepository';
import { LocalStorageRepository } from '../../core/repositories/LocalStorageRepository';
import { createFakeCloud } from '../../test/fakeCloudRepository';
import { CLOUD_READ_TIMEOUT_MS } from '../../core/repositories/cloudAdoption';
import { CloudReadAbortedError } from '../../core/errors';
import { createMockMatch, createMockTournament } from '../../test/factories';
import { ArbeitsplatzScreen } from '../ArbeitsplatzScreen';

const turnier = () => createMockTournament({ id: 'T', ownerId: 'olli', version: 7, matches: [createMockMatch({ id: 'm1', matchStatus: 'scheduled' })] });
const stand = () => ({ tournament: turnier(), revisions: new Map([['m1', 1]]) });

function oeffne(): void {
  render(
    <MemoryRouter initialEntries={['/tournament/T/turniertag']}>
      <Routes><Route path="*" element={<ArbeitsplatzScreen tournamentId="T" />} /></Routes>
    </MemoryRouter>,
  );
}

describe('@AB-062 Arbeitsplatz über den echten Lader: Fehler des Servers wird sichtbar und wieder zurückgenommen [App]', () => {
  let repo: OfflineRepository | null = null;
  function baue(cloud: ReturnType<typeof createFakeCloud>): void {
    repo = new OfflineRepository(new LocalStorageRepository(), cloud.fake as never, 'olli');
    repoHolder.current = repo;
  }
  beforeAll(async () => { await initRealDeI18n(); });
  beforeEach(() => { vi.stubGlobal('navigator', { onLine: true }); stores.raw.clear(); stores.queue.clear(); });
  afterEach(() => { repo?.mutationQueue.dispose(); repo = null; vi.unstubAllGlobals(); });

  it('@AB-062 „nie der Hinweis, Olli habe kein Recht“ [App] das Gerät kennt das Turnier nicht, der Server antwortet mit einem Fehler: die Fehlerseite mit „Nochmal versuchen“, nie „kein Recht“; nach dem Nochmal steht die Ansicht', async () => {
    const cloud = createFakeCloud(stand());
    cloud.fake.getWithMatchRevisions.mockRejectedValueOnce(new Error('500 Server Error'));
    baue(cloud);

    oeffne();

    await waitFor(() => expect(screen.getByTestId('arbeitsplatz-laden-fehlgeschlagen')).toBeInTheDocument());
    expect(screen.queryByTestId('arbeitsplatz-kein-recht')).toBeNull();
    fireEvent.click(screen.getByTestId('arbeitsplatz-laden-nochmal'));
    await waitFor(() => expect(screen.getByTestId('ansicht')).toHaveAttribute('data-lade-hinweis', ''));
    expect(screen.queryByTestId('arbeitsplatz-laden-fehlgeschlagen')).toBeNull();
  });

  it('Zusatz zu @AB-062 Zeile 2 [App] der erste Abruf scheitert, ein späteres frisches Lesen gelingt: der Hinweis „Der Server antwortet nicht“ steht erst da und fällt dann weg', async () => {
    stores.raw.set('tournaments', [turnier()]);
    const cloud = createFakeCloud(stand());
    cloud.fake.getWithMatchRevisions.mockRejectedValueOnce(new Error('500 Server Error'));
    baue(cloud);

    oeffne();

    await waitFor(() => expect(screen.getByTestId('ansicht')).toHaveAttribute('data-lade-hinweis', 'serverAntwortetNicht'));
    await act(async () => { stores.neuLesen.current(); await Promise.resolve(); });
    await waitFor(() => expect(screen.getByTestId('ansicht')).toHaveAttribute('data-lade-hinweis', ''));
  });

  it('Zusatz zu @AB-062 „nie der Hinweis, Olli habe kein Recht“ [App] Start ohne Netz, das Gerät kennt das Turnier nicht, dann kommt das Netz (Ereignis `online`, kein Handgriff): die Ansicht, nie „kein Recht“', async () => {
    vi.stubGlobal('navigator', { onLine: false });
    const cloud = createFakeCloud(stand());
    cloud.fake.getWithMatchRevisions.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    baue(cloud);

    oeffne();
    await waitFor(() => expect(cloud.fake.getWithMatchRevisions).toHaveBeenCalledTimes(1));
    await act(async () => { await Promise.resolve(); });
    expect(screen.queryByTestId('arbeitsplatz-kein-recht')).toBeNull();

    vi.stubGlobal('navigator', { onLine: true });
    act(() => { window.dispatchEvent(new Event('online')); });

    await waitFor(() => expect(screen.getByTestId('ansicht')).toBeInTheDocument());
    expect(screen.queryByTestId('arbeitsplatz-kein-recht')).toBeNull();
  });

  it('Zusatz zu @AB-048 Zeile 4 / @AB-062 Zeile 2 [App] Start ohne Netz, das Gerät kennt das Turnier, dann kommt das Netz (Ereignis `online`): kein Hinweis, ohne dass jemand nachliest', async () => {
    stores.raw.set('tournaments', [turnier()]);
    vi.stubGlobal('navigator', { onLine: false });
    const cloud = createFakeCloud(stand());
    cloud.fake.getWithMatchRevisions.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    baue(cloud);

    oeffne();
    await waitFor(() => expect(screen.getByTestId('ansicht')).toBeInTheDocument());
    await waitFor(() => expect(cloud.fake.getWithMatchRevisions).toHaveBeenCalledTimes(1));

    vi.stubGlobal('navigator', { onLine: true });
    act(() => { window.dispatchEvent(new Event('online')); });

    await waitFor(() => expect(cloud.fake.getWithMatchRevisions).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByTestId('ansicht')).toHaveAttribute('data-lade-hinweis', ''));
  });

  /** Netz kommt zurück, das Gerät kennt das Turnier nicht, der Abruf bleibt in der Schwebe; liefert `haelt` für die spätere Antwort */
  function startOhneNetzDannOnline(cloud: ReturnType<typeof createFakeCloud>): { scheitern: (e: Error) => void } {
    vi.stubGlobal('navigator', { onLine: false });
    cloud.fake.getWithMatchRevisions.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    let scheitern: (e: Error) => void = () => undefined;
    cloud.fake.getWithMatchRevisions.mockImplementationOnce(() => new Promise((_ok, nein) => { scheitern = nein; }));
    baue(cloud);
    return { scheitern: (e) => { scheitern(e); } };
  }

  it('Zusatz zu @AB-062 „nie der Hinweis, Olli habe kein Recht“ [App] Netz zurück, unbekanntes Turnier, der Abruf hängt: solange er hängt nie „kein Recht“, danach der Serverfehler als Fehlerseite mit „Nochmal versuchen“', async () => {
    const cloud = createFakeCloud(stand());
    const abruf = startOhneNetzDannOnline(cloud);
    oeffne();
    await waitFor(() => expect(cloud.fake.getWithMatchRevisions).toHaveBeenCalledTimes(1));
    await act(async () => { await Promise.resolve(); });

    vi.stubGlobal('navigator', { onLine: true });
    act(() => { window.dispatchEvent(new Event('online')); });
    expect(screen.queryByTestId('arbeitsplatz-kein-recht')).toBeNull(); // schon vor dem Lesen
    await waitFor(() => expect(cloud.fake.getWithMatchRevisions).toHaveBeenCalledTimes(2));
    expect(screen.queryByTestId('arbeitsplatz-kein-recht')).toBeNull(); // der Abruf hängt
    expect(screen.getByTestId('arbeitsplatz-laedt-turnier')).toBeInTheDocument();

    await act(async () => { abruf.scheitern(new Error('500 Server Error')); await Promise.resolve(); });

    await waitFor(() => expect(screen.getByTestId('arbeitsplatz-laden-fehlgeschlagen')).toBeInTheDocument());
    expect(screen.getByTestId('arbeitsplatz-laden-nochmal')).toBeInTheDocument();
    expect(screen.queryByTestId('arbeitsplatz-kein-recht')).toBeNull();
  });

  it('Zusatz zu @AB-062 „nie der Hinweis, Olli habe kein Recht“ [App] Netz zurück, unbekanntes Turnier, der Abruf endet ohne Antwort (Zeitlimit): nie „kein Recht“, danach die Fehlerseite mit „Nochmal versuchen“', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    try {
      const cloud = createFakeCloud(stand());
      startOhneNetzDannOnline(cloud);
      oeffne();
      await act(async () => { await vi.advanceTimersByTimeAsync(10); });

      vi.stubGlobal('navigator', { onLine: true });
      act(() => { window.dispatchEvent(new Event('online')); });
      await act(async () => { await vi.advanceTimersByTimeAsync(400); });
      expect(cloud.fake.getWithMatchRevisions).toHaveBeenCalledTimes(2);
      expect(screen.queryByTestId('arbeitsplatz-kein-recht')).toBeNull();
      await act(async () => { await vi.advanceTimersByTimeAsync(CLOUD_READ_TIMEOUT_MS - 1_000); });
      expect(screen.queryByTestId('arbeitsplatz-kein-recht')).toBeNull(); // kurz vor dem Zeitlimit

      await act(async () => { await vi.advanceTimersByTimeAsync(1_000); });

      expect(screen.getByTestId('arbeitsplatz-laden-fehlgeschlagen')).toBeInTheDocument();
      expect(screen.getByTestId('arbeitsplatz-laden-nochmal')).toBeInTheDocument();
      expect(screen.queryByTestId('arbeitsplatz-kein-recht')).toBeNull();
    } finally { vi.useRealTimers(); }
  });

  it('Zusatz zu @AB-046 Zeile 3 [App] Netz zurück, unbekanntes Turnier, der Abruf hängt, dann geht das Netz wieder: „liegt auf einem anderen Gerät“, nie „kein Recht“', async () => {
    const cloud = createFakeCloud(stand());
    startOhneNetzDannOnline(cloud);
    oeffne();
    await waitFor(() => expect(cloud.fake.getWithMatchRevisions).toHaveBeenCalledTimes(1));
    vi.stubGlobal('navigator', { onLine: true });
    act(() => { window.dispatchEvent(new Event('online')); });
    await waitFor(() => expect(cloud.fake.getWithMatchRevisions).toHaveBeenCalledTimes(2));

    vi.stubGlobal('navigator', { onLine: false });
    act(() => { window.dispatchEvent(new Event('offline')); });

    expect(screen.getByTestId('arbeitsplatz-anderes-geraet')).toBeInTheDocument();
    expect(screen.queryByTestId('arbeitsplatz-kein-recht')).toBeNull();
  });

  it('Zusatz zu @AB-062 Zeile 5 [App] unbekanntes Turnier, der Abruf wird bei vorhandenem Netz abgebrochen (`CloudReadAbortedError`): die Fehlerseite mit „Nochmal versuchen“, nie endloses Laden, nie „kein Recht“', async () => {
    const cloud = createFakeCloud(stand());
    cloud.fake.getWithMatchRevisions.mockRejectedValueOnce(new CloudReadAbortedError());
    baue(cloud);

    oeffne();

    await waitFor(() => expect(screen.getByTestId('arbeitsplatz-laden-fehlgeschlagen')).toBeInTheDocument());
    expect(screen.getByTestId('arbeitsplatz-laden-nochmal')).toBeInTheDocument();
    expect(screen.queryByTestId('arbeitsplatz-kein-recht')).toBeNull();
  });

  it('Zusatz zu @AB-062 Zeile 5 [App] ein Abbruch kommt erst, nachdem die Seite verlassen wurde: keine Fehlermeldung, keine Fehlerseite auf der neuen Seite eines anderen Turniers', async () => {
    const fehler = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const cloud = createFakeCloud(stand());
    let abbrechen: (e: Error) => void = () => undefined;
    cloud.fake.getWithMatchRevisions.mockImplementationOnce(() => new Promise((_ok, nein) => { abbrechen = nein; }));
    baue(cloud);
    const erste = render(
      <MemoryRouter initialEntries={['/tournament/T/turniertag']}>
        <Routes><Route path="*" element={<ArbeitsplatzScreen tournamentId="T" />} /></Routes>
      </MemoryRouter>,
    );
    await waitFor(() => expect(cloud.fake.getWithMatchRevisions).toHaveBeenCalledTimes(1));
    erste.unmount();
    stores.raw.set('tournaments', [createMockTournament({ id: 'ANDERES', ownerId: 'olli', version: 1 })]);
    render(
      <MemoryRouter initialEntries={['/tournament/ANDERES/turniertag']}>
        <Routes><Route path="*" element={<ArbeitsplatzScreen tournamentId="ANDERES" />} /></Routes>
      </MemoryRouter>,
    );

    await act(async () => { abbrechen(new CloudReadAbortedError()); await Promise.resolve(); });

    expect(screen.queryByTestId('arbeitsplatz-laden-fehlgeschlagen')).toBeNull();
    expect(fehler).not.toHaveBeenCalled();
    fehler.mockRestore();
  });

  it('@AB-062 Zeile 1 [App] der Abruf hängt, das Gerät kennt das Turnier: bis 5 Sekunden kein Hinweis, nach 5 Sekunden „Laden dauert länger“, nach dem Zeitlimit (8 Sekunden) „Der Server antwortet nicht“ (Zeile 2)', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    try {
      stores.raw.set('tournaments', [turnier()]);
      const cloud = createFakeCloud(stand());
      cloud.fake.getWithMatchRevisions.mockImplementationOnce(() => new Promise(() => undefined));
      baue(cloud);
      oeffne();
      await act(async () => { await vi.advanceTimersByTimeAsync(100); });
      expect(screen.getByTestId('ansicht')).toHaveAttribute('data-lade-hinweis', '');

      await act(async () => { await vi.advanceTimersByTimeAsync(4_800); }); // 4,9 s
      expect(screen.getByTestId('ansicht')).toHaveAttribute('data-lade-hinweis', '');
      await act(async () => { await vi.advanceTimersByTimeAsync(200); }); // 5,1 s
      expect(screen.getByTestId('ansicht')).toHaveAttribute('data-lade-hinweis', 'dauertLaenger');

      await act(async () => { await vi.advanceTimersByTimeAsync(CLOUD_READ_TIMEOUT_MS - 5_000); });
      expect(screen.getByTestId('ansicht')).toHaveAttribute('data-lade-hinweis', 'serverAntwortetNicht');
    } finally { vi.useRealTimers(); }
  });

  it('@AB-062 Zeile 4 [App] der Abruf hängt, das Gerät kennt das Turnier nicht: die Platzhalter, nach 5 Sekunden „Laden dauert länger“, nach dem Zeitlimit (8 Sekunden) die Fehlerseite (Zeile 5), nie „kein Recht“', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    try {
      const cloud = createFakeCloud(stand());
      cloud.fake.getWithMatchRevisions.mockImplementationOnce(() => new Promise(() => undefined));
      baue(cloud);
      oeffne();
      await act(async () => { await vi.advanceTimersByTimeAsync(100); });
      expect(screen.getByTestId('arbeitsplatz-laedt-turnier')).not.toHaveTextContent('Laden dauert länger');

      await act(async () => { await vi.advanceTimersByTimeAsync(4_800); });
      expect(screen.getByTestId('arbeitsplatz-laedt-turnier')).not.toHaveTextContent('Laden dauert länger');
      await act(async () => { await vi.advanceTimersByTimeAsync(200); });
      expect(screen.getByTestId('arbeitsplatz-laedt-turnier')).toHaveTextContent('Laden dauert länger');
      expect(screen.queryByTestId('arbeitsplatz-kein-recht')).toBeNull();

      await act(async () => { await vi.advanceTimersByTimeAsync(CLOUD_READ_TIMEOUT_MS - 5_000); });
      expect(screen.getByTestId('arbeitsplatz-laden-fehlgeschlagen')).toBeInTheDocument();
      expect(screen.queryByTestId('arbeitsplatz-kein-recht')).toBeNull();
    } finally { vi.useRealTimers(); }
  });
});
