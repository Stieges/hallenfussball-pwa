/**
 * @W2A-084, Befund B1 der Prüfung: „Abbrechen“ in „Neuplanung prüfen“ stellt den gespeicherten Stand wieder her. Bei einem
 * Entwurf muss das derselbe angeglichene Stand sein wie beim Öffnen, sonst ist „Punkte“ wieder aus und wird so festgelegt.
 * Echter Bildschirm, echter useTournamentWizard; nur die Datenhaltung und die Anmeldung sind ersetzt.
 */
import { useEffect } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, useNavigate } from 'react-router-dom';
import type { Tournament } from '../../../types/tournament';
import { testUuid } from '../../../test/testIds';

const repoSpies = vi.hoisted(() => ({
  save: vi.fn<(data: Tournament) => Promise<void>>(),
  get: vi.fn<(id: string) => Promise<Tournament | null>>(),
  getAll: vi.fn<() => Promise<Tournament[]>>(),
  delete: vi.fn<(id: string) => Promise<void>>(),
  updateMatches: vi.fn<(id: string, updates: unknown[]) => Promise<void>>(),
}));

vi.mock('../../../lib/supabase', () => ({ isSupabaseConfigured: false, supabase: null }));
vi.mock('../../../hooks/useRepository', () => ({ useRepository: () => repoSpies }));
vi.mock('../../../hooks/useTournaments', () => ({ useTournaments: () => ({ saveTournament: vi.fn(() => Promise.resolve()) }) }));
vi.mock('../../../hooks/useIsMobile', () => ({ useIsMobile: () => false }));
vi.mock('../../../hooks/useTournamentStartState', () => ({
  useTournamentStartState: () => ({ state: 'not-started', recheck: vi.fn(() => Promise.resolve('not-started' as const)) }),
}));
vi.mock('../../../hooks/useMatchEntryGuard', () => ({
  useMatchEntryGuard: () => ({ blocks: async () => false, read: async () => ({ matches: [], unreadable: false }), notify: () => undefined, isGuest: false }),
}));
vi.mock('../../../core/contexts/RepositoryContext', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../core/contexts/RepositoryContext')>()),
  useRepositories: () => ({ tournamentRepository: {} }),
}));
vi.mock('../../../lib/pdfExporter', () => ({ exportScheduleToPDF: vi.fn() }));
vi.mock('../../../components/ScheduleDisplay', () => ({ ScheduleDisplay: () => <div data-testid="schedule-display-stub" /> }));
vi.mock('../../../components/RefereeAssignmentEditor', () => ({ RefereeAssignmentEditor: () => <div data-testid="referee-editor-stub" /> }));
vi.mock('../../../features/auth/hooks/useAuth', () => ({
  useAuth: () => ({ isAuthenticated: true, user: { id: 'user-1', email: 'o@example.org', name: 'Olli' }, signIn: vi.fn(), signOut: vi.fn() }),
}));
vi.mock('../../../features/auth/hooks/useTournamentMembers', () => ({
  useTournamentMembers: () => ({ myMembership: null, members: [], isLoading: false }),
}));

import { TournamentCreationScreen } from '../../../screens/TournamentCreationScreen';
import { ToastProvider } from '../../../components/ui/Toast';

const turnier = (extra: Partial<Tournament> = {}): Tournament => ({
  id: 't1', title: 'Probe-Cup', ageClass: 'U13', sport: 'football', sportId: 'football-indoor', tournamentType: 'classic',
  mode: 'classic', groupSystem: 'roundRobin', date: '2030-01-01', timeSlot: '09:00', startDate: '2030-01-01', startTime: '09:00',
  numberOfTeams: 4, numberOfFields: 1, numberOfGroups: 1, groupPhaseGameDuration: 10, groupPhaseBreakDuration: 2,
  finalRoundGameDuration: 10, finalRoundBreakDuration: 2, breakBetweenPhases: 0,
  placementLogic: [{ id: 'points', enabled: false }, { id: 'goalDifference', enabled: true }, { id: 'goalsFor', enabled: true }],
  teams: ['A', 'B', 'C', 'D'].map((name, i) => ({ id: testUuid(i + 1), name: `Team ${name}` })), matches: [], status: 'draft',
  isKidsTournament: false, hideScoresForPublic: false, hideRankingsForPublic: false, resultMode: 'goals',
  pointSystem: { win: 3, draw: 1, loss: 0 }, finals: { final: false, thirdPlace: false, fifthSixth: false, seventhEighth: false },
  location: { name: 'Halle' }, createdAt: '2026-10-04T08:00:00Z', updatedAt: '2026-10-04T08:00:00Z', lastVisitedStep: 6,
  ...extra,
} as unknown as Tournament);

const navigation: { goTo: (step: number) => void } = { goTo: () => undefined };
const Navigation = () => {
  const navigate = useNavigate();
  useEffect(() => { navigation.goTo = (step) => { void navigate(`/?step=${String(step)}`); }; }, [navigate]);
  return null;
};

const renderWizard = (existing: Tournament) => render(
  <MemoryRouter initialEntries={['/?step=6']}>
    <ToastProvider>
      <Navigation />
      <TournamentCreationScreen existingTournament={existing} onBack={vi.fn()} onSave={vi.fn()}
        onNavigateToLogin={vi.fn()} onNavigateToRegister={vi.fn()} onNavigateToProfile={vi.fn()} />
    </ToastProvider>
  </MemoryRouter>,
);

async function vorschauAbbrechen(): Promise<void> {
  fireEvent.click(screen.getByTestId('wizard-show-preview'));
  fireEvent.click(await screen.findByTestId('replan-cancel'));
  await waitFor(() => { expect(screen.queryByTestId('replan-cancel')).toBeNull(); });
}

/** Zu den Tabellenregeln (Schritt Modus) und die Zeile „Punkte“ holen. */
async function punkteZeile(): Promise<HTMLElement> {
  act(() => { navigation.goTo(3); });
  fireEvent.click(await screen.findByRole('button', { name: /Tabellenregeln|tableRules/ }));
  return (await screen.findAllByRole('listitem')).find((el) => /^(Punkte|Points|placementLogic)/.test(el.getAttribute('aria-label') ?? ''))
    ?? screen.getAllByRole('listitem')[0];
}

const pointsOf = (tournament: Tournament | undefined) => tournament?.placementLogic.find((c) => c.id === 'points')?.enabled;

beforeEach(() => {
  vi.clearAllMocks();
  repoSpies.save.mockResolvedValue(undefined);
});

describe('@W2A-084 „Abbrechen“ in „Neuplanung prüfen“', () => {
  it('Entwurf mit „Punkte“ aus: danach weiter „immer an“ und so festgelegt', async () => {
    renderWizard(turnier());
    await vorschauAbbrechen();

    const zeile = await punkteZeile();
    expect(within(zeile).getByText(/immer an|placementLogic\.alwaysOn/)).toBeVisible();
    expect(within(zeile).queryByRole('button', { name: /Kriterium|criterion|placementLogic\.(de)?activate/i })).toBeNull();

    act(() => { navigation.goTo(6); });
    fireEvent.click(await screen.findByTestId('wizard-show-preview'));
    fireEvent.click(await screen.findByTestId('replan-confirm'));
    await waitFor(() => { expect(repoSpies.save.mock.calls.at(-1)?.[0].status).toBe('published'); });
    expect(pointsOf(repoSpies.save.mock.calls.at(-1)?.[0])).toBe(true);
  });

  it('Gegenbeispiel: ein festgelegtes Turnier behält „Punkte“ aus', async () => {
    renderWizard(turnier({ status: 'published', publishedAt: '2026-10-01T08:00:00Z' }));
    await vorschauAbbrechen();

    const zeile = await punkteZeile();
    expect(within(zeile).queryByText(/immer an|placementLogic\.alwaysOn/)).toBeNull();
    expect(within(zeile).getByRole('button', { name: /Kriterium aktivieren|activate criterion|placementLogic\.activate/i })).toBeVisible();
    expect(repoSpies.save).not.toHaveBeenCalled();
  });
});
