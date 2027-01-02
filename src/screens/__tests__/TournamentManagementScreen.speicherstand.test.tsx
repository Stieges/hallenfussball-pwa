/**
 * Die Turnierverwaltung zeigt ehrlich, ob eine Änderung gespeichert ist (@FU-126, @FU-004, @FU-157, @FU-158, @FU-109).
 * Echter Bildschirm, echtes `OfflineRepository` mit echter Warteschlange, echte DE-Texte; nachgebaut ist nur der Server.
 * Aus dem Wortlaut der Szenarien, Record `plattform/2026-09-24_fundament-gemeinsamer-stand.md`.
 */
import 'fake-indexeddb/auto';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { ContextType } from 'react';

vi.unmock('i18next');
vi.unmock('react-i18next');

vi.mock('../../features/auth/hooks/useAuth', () => ({ useAuth: () => ({ user: null, isAuthenticated: false, isGuest: true }) }));
vi.mock('../../features/auth/hooks/useCan', () => ({ useCan: () => true }));
vi.mock('../../hooks/useAutoRecompletion', () => ({ useAutoRecompletion: () => undefined }));
vi.mock('../../hooks/useIsMobile', () => ({ useIsMobile: () => false }));
vi.mock('../../components/layout/AuthSection', () => ({ AuthSection: () => null }));
vi.mock('../../features/offene-punkte/OffenePunkteEinstieg', () => ({ OffenePunkteEinstieg: () => null }));
vi.mock('../../features/tournament-management/standings/StandingTieProvider', () => ({ StandingTieProvider: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock('../../features/tournament-management/group-completion/GroupCompletionProvider', () => ({ GroupCompletionProvider: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock('../../features/tournament-finish/components/FinishTournamentSection', () => ({ FinishTournamentSection: () => null }));
vi.mock('../../features/tournament-management/ScheduleTab', () => ({ ScheduleTab: () => <p>Spielplan-Tab</p> }));
vi.mock('../../features/tournament-management/TabellenTabMitAdresse', () => ({ TabellenTabMitAdresse: () => <p>Tabellen-Tab</p> }));
vi.mock('../../features/tournament-management/TeamsTab', () => ({ TeamsTab: () => <p>Teams-Tab</p> }));
vi.mock('../../features/tournament-management/MonitorsConfigTab', () => ({ MonitorsConfigTab: () => <p>Monitor-Tab</p> }));
vi.mock('../../features/tournament-management/SponsorManagement', () => ({ SponsorManagement: () => null }));
vi.mock('../../features/tournament-management/FieldManagement', () => ({ FieldManagement: () => null }));

import { initRealDeI18n } from '../../test/realDeI18n';
import { neuerSpeicher } from '../../test/geraetSpeicher';
import { ToastProvider } from '../../components/ui/Toast';
import { RepositoryContext } from '../../core/contexts/RepositoryContext';
import { OfflineRepository } from '../../core/repositories/OfflineRepository';
import { LocalStorageRepository } from '../../core/repositories/LocalStorageRepository';
import { LocalStorageLiveMatchRepository } from '../../core/repositories/LocalStorageLiveMatchRepository';
import type { SupabaseRepository } from '../../core/repositories/SupabaseRepository';
import { AuthenticationError, OptimisticLockError } from '../../core/errors';
import { createMockMatch, createMockTeam, createMockTournament } from '../../test/factories';
import { testUuid } from '../../test/testIds';
import { teamSlot } from '../../core/models/matchSlot';
import type { Tournament } from '../../types/tournament';
import { TournamentManagementScreen } from '../TournamentManagementScreen';

await initRealDeI18n();

const ID = 'live-cup';
const teams = ['FC Nord', 'SV Süd'].map((name, i) => createMockTeam({ id: testUuid(31 + i), name, group: 'A' }));
const startCup = (): Tournament => ({
  ...createMockTournament({
    id: ID, teams, numberOfGroups: 1, numberOfFields: 1, lifecycleStatus: 'fixed',
    matches: [createMockMatch({ id: testUuid(301), matchNumber: 1, slotA: teamSlot(teams[0].id), slotB: teamSlot(teams[1].id) })],
  }),
  status: 'published', title: 'Live-Cup', date: '2027-02-06', startDate: '2027-02-06', startTime: '09:00',
  location: { name: 'Sporthalle Nord' }, sportId: 'football-indoor', version: 1, serverVersion: 1,
});

type Antwort = 'ok' | 'konflikt' | 'anmeldung' | 'ungueltig';

/** Nachgebauter Server: ein Stand mit Version, `antwort` bestimmt, was er beim Speichern tut. */
function fakeCloud() {
  const state = { antwort: 'ok' as Antwort, server: startCup(), gesendet: 0 };
  const methods: Record<string, unknown> = {
    get: () => Promise.resolve(structuredClone(state.server)),
    getWithMatchRevisions: () => Promise.resolve({ tournament: structuredClone(state.server), matchRevisions: new Map<string, number>() }),
    save: async (t: Tournament) => {
      await Promise.resolve();
      state.gesendet += 1;
      if (state.antwort === 'konflikt') {
        state.server = { ...state.server, location: { name: 'Marias Halle' }, version: 2, serverVersion: 2 };
        state.antwort = 'ok';
        throw new OptimisticLockError('save_tournament: conflict');
      }
      if (state.antwort === 'ungueltig') { throw Object.assign(new Error('invalid input'), { code: '22007' }); }
      if (state.antwort === 'anmeldung') { throw new AuthenticationError('Sitzung beendet'); }
      const version = (state.server.version ?? 1) + 1;
      state.server = { ...structuredClone(t), version, serverVersion: version };
      return version;
    },
  };
  const repo = new Proxy(methods, {
    get: (ziel, name: string) => ziel[name] ?? (() => Promise.resolve(name.startsWith('list') ? [] : null)),
  }) as unknown as SupabaseRepository;
  return { state, repo };
}

const online = (wert: boolean): void => {
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => wert });
  window.dispatchEvent(new Event(wert ? 'online' : 'offline'));
};

async function aufbauen(options: { reiter?: string; konto?: boolean; weiteresTurnier?: boolean } = {}) {
  const cloud = fakeCloud();
  const lokal = new LocalStorageRepository();
  await lokal.save(startCup());
  const konto = options.konto ?? true;
  const offline = konto ? new OfflineRepository(lokal, cloud.repo) : null;
  const repositories = {
    tournamentRepository: offline ?? lokal, liveMatchRepository: new LocalStorageLiveMatchRepository(),
    isRealtimeEnabled: false, supabaseLiveMatchRepo: null, publicLiveMatchRepo: null,
  } as unknown as ContextType<typeof RepositoryContext>;
  render(
    <ToastProvider>
      <MemoryRouter initialEntries={[`/tournament/${ID}/${options.reiter ?? 'settings'}`]}>
        <RepositoryContext.Provider value={repositories}>
          <TournamentManagementScreen tournamentId={ID} onNavigateToLogin={vi.fn()} onNavigateToRegister={vi.fn()} onNavigateToProfile={vi.fn()} />
        </RepositoryContext.Provider>
      </MemoryRouter>
    </ToastProvider>,
  );
  await screen.findByText('Live-Cup', { exact: true });
  return { cloud, offline, lokal };
}

async function ortSpeichern(ort: string): Promise<void> {
  if (!screen.queryByLabelText(/^Veranstaltungsort/)) { fireEvent.click(screen.getByText('Metadaten bearbeiten')); }
  fireEvent.change(screen.getByLabelText(/^Veranstaltungsort/), { target: { value: ort } });
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Speichern' })); await Promise.resolve(); });
}

const speicherstand = (): string => screen.getByTestId('settings-save-state').textContent;
const reiterWechseln = (name: string): void => { fireEvent.click(screen.getByTestId(`desktop-tab-${name}`)); };

/** `safeLocalStorage` hält den Speicher-Mock aus `setup.dom.ts` seit dem Laden fest: dessen Methoden bekommen hier einen echten Inhalt. */
function leererGeraetespeicher(): void {
  const speicher = neuerSpeicher();
  vi.mocked(window.localStorage.getItem).mockImplementation((key) => speicher.getItem(key));
  vi.mocked(window.localStorage.setItem).mockImplementation((key, value) => { speicher.setItem(key, value); });
  vi.mocked(window.localStorage.removeItem).mockImplementation((key) => { speicher.removeItem(key); });
}

describe('Turnierverwaltung: ehrlicher Speicherstand', () => {
  beforeEach(() => { leererGeraetespeicher(); online(true); });
  afterEach(() => { online(true); });

  it('@FU-157 Server bestätigt → „Gespeichert“, kein Hinweis im Kopf', async () => {
    const { cloud } = await aufbauen();
    await ortSpeichern('Halle Z4-4');
    await waitFor(() => { expect(speicherstand()).toBe('Gespeichert'); });
    expect(cloud.state.server.location.name).toBe('Halle Z4-4');
    expect(screen.queryByTestId('tournament-sync-line')).toBeNull();
    expect(screen.queryByTestId('engine-outbox-waiting')).toBeNull();
  });

  it('@FU-157 @FU-002 ohne Netz → „Auf dem Gerät gespeichert“ und „1 Eintrag wartet“; mit Netz → „Gespeichert“', async () => {
    const { cloud } = await aufbauen();
    act(() => { online(false); });
    await ortSpeichern('Halle Z4-4');
    await waitFor(() => { expect(speicherstand()).toBe('Auf dem Gerät gespeichert'); });
    expect(screen.getByLabelText(/^Veranstaltungsort/)).toHaveValue('Halle Z4-4');
    expect((await screen.findByTestId('engine-outbox-waiting')).textContent).toBe('1 Eintrag wartet');
    expect(cloud.state.gesendet).toBe(0);

    act(() => { online(true); });
    await waitFor(() => { expect(speicherstand()).toBe('Gespeichert'); });
    expect(screen.queryByTestId('engine-outbox-waiting')).toBeNull();
  });

  it('@FU-157 ohne Konto → „Gespeichert“, kein Hinweis', async () => {
    await aufbauen({ konto: false });
    await ortSpeichern('Halle Z4-4');
    await waitFor(() => { expect(speicherstand()).toBe('Gespeichert'); });
    expect(screen.queryByTestId('tournament-sync-line')).toBeNull();
  });

  it('@FU-157 @FU-126 @FU-004 Konflikt in den Einstellungen → „Nicht übernommen“ mit Grund im Kopf, Eingabe bleibt sichtbar', async () => {
    const { cloud } = await aufbauen();
    cloud.state.antwort = 'konflikt';
    await ortSpeichern('Halle Z4-4');
    const zeile = await screen.findByTestId('tournament-sync-line', {}, { timeout: 10000 });
    expect(zeile.textContent).toContain('Nicht übernommen: Turnier wurde inzwischen auf einem anderen Gerät geändert');
    expect(speicherstand()).toBe('Nicht übernommen');
    expect(screen.getByLabelText(/^Veranstaltungsort/)).toHaveValue('Halle Z4-4');
    expect(screen.queryByText('Gespeichert', { exact: true })).toBeNull();
    // der Eintrag bleibt bis zur Klärung, kein neuer Versuch von selbst
    expect(cloud.state.gesendet).toBe(1);
  });

  it('@FU-126 ungültiger Wert → „Nicht übernommen – ungültiger Wert“', async () => {
    const { cloud } = await aufbauen();
    cloud.state.antwort = 'ungueltig';
    await ortSpeichern('Halle Z4-4');
    const zeile = await screen.findByTestId('tournament-sync-line', {}, { timeout: 10000 });
    expect(zeile.textContent).toContain('Nicht übernommen – ungültiger Wert');
  });

  it.each([
    ['spielplan', 'Spielplan-Tab'], ['tabellen', 'Tabellen-Tab'], ['monitor', 'Monitor-Tab'], ['teams', 'Teams-Tab'],
  ])('@FU-126 der Hinweis steht auch im Reiter %s', async (reiter, inhalt) => {
    const { cloud } = await aufbauen();
    cloud.state.antwort = 'konflikt';
    await ortSpeichern('Halle Z4-4');
    await screen.findByTestId('tournament-sync-line', {}, { timeout: 10000 });
    reiterWechseln(reiter);
    expect(await screen.findByText(inhalt)).toBeInTheDocument();
    expect(screen.getByTestId('tournament-sync-line').textContent).toContain('Nicht übernommen');
  });

  it('@FU-109 „Verwerfen und aktuellen Stand laden“: Formular zeigt den Stand des Servers, erneutes Speichern kommt an', async () => {
    const { cloud } = await aufbauen();
    cloud.state.antwort = 'konflikt';
    await ortSpeichern('Halle Z4-4');
    const zeile = await screen.findByTestId('tournament-sync-line', {}, { timeout: 10000 });
    fireEvent.click(within(zeile).getByTestId('sync-status-rejected'));
    const liste = screen.getByTestId('sync-failed-list');
    fireEvent.click(within(liste).getByRole('button', { name: /verwerfen/i }));
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Verwerfen' })); await Promise.resolve(); });

    await waitFor(() => { expect(screen.getByLabelText(/^Veranstaltungsort/)).toHaveValue('Marias Halle'); }, { timeout: 5000 });
    await waitFor(() => { expect(screen.queryByTestId('tournament-sync-line')).toBeNull(); });
    expect(speicherstand()).toBe('Gespeichert');

    await ortSpeichern('Halle Z4-5');
    await waitFor(() => { expect(cloud.state.server.location.name).toBe('Halle Z4-5'); });
    await waitFor(() => { expect(speicherstand()).toBe('Gespeichert'); });
  });

  it('@FU-158 Anmeldung abgelaufen → der Wortlaut im Kopf, weder „gestört“ noch „nicht übernommen“; nach der Anmeldung übertragen', async () => {
    const { cloud, offline } = await aufbauen();
    cloud.state.antwort = 'anmeldung';
    await ortSpeichern('Halle Z4-4');
    const zeile = await screen.findByTestId('tournament-sync-line', {}, { timeout: 10000 });
    expect(zeile.textContent).toContain('Deine Anmeldung ist abgelaufen – bitte melde dich neu an');
    expect(document.body.textContent).not.toMatch(/gestört|nicht übernommen/i);
    expect(speicherstand()).toBe('Auf dem Gerät gespeichert');

    cloud.state.antwort = 'ok';
    await act(async () => { await offline?.mutationQueue.resumeAfterAuth(); });
    await waitFor(() => { expect(screen.queryByTestId('tournament-sync-line')).toBeNull(); });
    expect(cloud.state.server.location.name).toBe('Halle Z4-4');
    expect(speicherstand()).toBe('Gespeichert');
  });

  it('Gegenbeispiel: die Warteschlange hält nur Einträge eines anderen Turniers → dieser Kopf sagt nichts', async () => {
    const { offline } = await aufbauen({ reiter: 'schedule' });
    act(() => { online(false); });
    act(() => {
      offline?.mutationQueue.enqueue('UPDATE_TOURNAMENT_METADATA', { tournamentId: 'anderes', metadata: { title: 'x' } });
    });
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(screen.queryByTestId('tournament-sync-line')).toBeNull();
    expect(screen.queryByTestId('engine-outbox-waiting')).toBeNull();
  });
});
