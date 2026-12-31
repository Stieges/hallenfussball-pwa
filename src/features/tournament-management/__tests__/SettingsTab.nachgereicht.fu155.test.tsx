/**
 * @FU-155 + @FU-134: Der nach dem Öffnen nachgereichte Stand des Servers überschreibt keine angefangene Eingabe.
 * Echter Hook, echtes `OfflineRepository`, Fake-Cloud, echtes Formular.
 */
import { describe, it, expect, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Tournament } from '../../../core/models/types';
import { initRealDeI18n } from '../../../test/realDeI18n';

vi.unmock('i18next');
vi.unmock('react-i18next');
await initRealDeI18n();

const stores = vi.hoisted(() => ({ raw: new Map<string, unknown>() }));
const repo = vi.hoisted((): { current: unknown } => ({ current: null }));
// Kanäle als Ersatz: der Test lässt Turnier-Kanal und Änderungssignal selbst beitreten
const kanal = vi.hoisted(() => ({ live: false, turnier: (_status: string): void => undefined, signal: (): void => undefined }));
vi.mock('../../../hooks/useRealtimeTournament', () => ({
  useRealtimeTournament: (_id: string | undefined, options: { onStatusChange: (status: string) => void }) => {
    kanal.turnier = options.onStatusChange;
    return { isConnected: false, status: 'disconnected' };
  },
}));
vi.mock('../../../core/realtime/displaySignal', () => ({
  subscribeDisplaySignal: (_id: string, _on: () => void, _client: unknown, options: { beimErstenBeitritt: () => void }) => {
    kanal.signal = options.beimErstenBeitritt;
    return () => undefined;
  },
}));
vi.mock('../../../core/storage/StorageFactory', () => ({
  createStorage: () => Promise.resolve({
    get: (key: string) => Promise.resolve(structuredClone(stores.raw.get(key))),
    set: (key: string, value: unknown) => { stores.raw.set(key, structuredClone(value)); return Promise.resolve(); },
  }),
}));
vi.mock('../../../lib/sentry', () => ({ captureFeatureError: vi.fn() }));
vi.mock('../../../core/contexts/RepositoryContext', async (original) => ({
  ...(await original<typeof import('../../../core/contexts/RepositoryContext')>()),
  useIsRealtimeEnabled: () => false,
  useOptionalLiveMatchRepository: () => null,
  useRepositories: () => ({ tournamentRepository: repo.current, isRealtimeEnabled: kanal.live }),
}));
vi.mock('../../match-engine/useMatchEngineContext', () => ({ useMatchEngineContextOptional: () => null }));
vi.mock('../../auth/hooks/useAuth', () => ({ useAuth: () => ({ isAuthenticated: false }) }));
vi.mock('../../auth/hooks/useTournamentMembers', () => ({ useTournamentMembers: () => ({ myMembership: null, isLoading: false }) }));
vi.mock('../../../hooks/useTournaments', () => ({ useTournaments: () => ({ saveTournament: vi.fn(() => Promise.resolve()), tournaments: [] }) }));

import { useTournamentManager } from '../../../hooks/useTournamentManager';
import { OfflineRepository } from '../../../core/repositories/OfflineRepository';
import { LocalStorageRepository } from '../../../core/repositories/LocalStorageRepository';
import { createFakeCloud } from '../../../test/fakeCloudRepository';
import { createMockMatch, createMockTournament } from '../../../test/factories';
import { SettingsTab } from '../SettingsTab';

const stand = (overrides: Partial<Tournament>): Tournament => createMockTournament({
  id: 't1', title: 'Live-Cup', ownerId: 'olli', version: 3, status: 'published', matches: [],
  location: { name: 'Halle Süd', city: 'Musterstadt' }, ...overrides,
});

function Verwaltung() {
  const { tournament } = useTournamentManager('t1');
  return tournament ? <SettingsTab tournament={tournament} onTournamentUpdate={vi.fn()} /> : null;
}

describe('@FU-155 @FU-134 nachgereichter Stand und angefangene Eingabe', () => {
  const spiele = [createMockMatch({ id: 'm1', matchStatus: 'scheduled' })];

  it('Ollis getippter Ort bleibt stehen, der neue Titel vom Server erscheint', async () => {
    // ohne Spiele läse der Hook ohnehin frisch nach (@W5-042); mit einem Spiel wirkt allein das Nachreichen
    stores.raw.set('tournaments', [stand({ matches: spiele })]);
    const cloud = createFakeCloud({ tournament: stand({ version: 4, title: 'Live-Cup Ost', matches: spiele }), revisions: new Map() });
    const antwort = cloud.holdNextRead();
    const offline = new OfflineRepository(new LocalStorageRepository(), cloud.fake as never, 'olli');
    repo.current = offline;

    render(<Verwaltung />);
    fireEvent.click(await screen.findByText('Metadaten bearbeiten'));
    fireEvent.change(screen.getByLabelText(/^Veranstaltungsort/), { target: { value: 'Ollis Halle' } });
    antwort.release();

    await waitFor(() => expect(screen.getByLabelText<HTMLInputElement>(/Turniername/).value).toBe('Live-Cup Ost'));
    expect(screen.getByLabelText<HTMLInputElement>(/^Veranstaltungsort/).value).toBe('Ollis Halle');
    offline.mutationQueue.dispose();
  });

  it('beim Nachlesen nach dem Verbinden bleibt der getippte Ort stehen, der neue Titel erscheint', async () => {
    kanal.live = true;
    stores.raw.set('tournaments', [stand({ matches: spiele })]);
    const cloud = createFakeCloud({ tournament: stand({ matches: spiele }), revisions: new Map() });
    const offline = new OfflineRepository(new LocalStorageRepository(), cloud.fake as never, 'olli');
    repo.current = offline;

    render(<Verwaltung />);
    fireEvent.click(await screen.findByText('Metadaten bearbeiten'));
    fireEvent.change(screen.getByLabelText(/^Veranstaltungsort/), { target: { value: 'Ollis Halle' } });
    cloud.setState({ tournament: stand({ version: 4, title: 'Live-Cup Ost', matches: spiele }), revisions: new Map() });
    act(() => { kanal.turnier('connected'); kanal.signal(); });

    await waitFor(() => expect(screen.getByLabelText<HTMLInputElement>(/Turniername/).value).toBe('Live-Cup Ost'), { timeout: 3000 });
    expect(screen.getByLabelText<HTMLInputElement>(/^Veranstaltungsort/).value).toBe('Ollis Halle');
    offline.mutationQueue.dispose();
  });
});
