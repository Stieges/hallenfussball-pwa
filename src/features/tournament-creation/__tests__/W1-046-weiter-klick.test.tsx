/**
 * @W1-046 "Zügiges Weiterklicken im Assistenten geht nicht verloren" (Befund C-ASSISTENT-WEITER-KLICK-VERLOREN): Der
 * Inhalt eines Schritts steht im selben Zug wie der Schritt, ohne Zwischenanzeige „Lade...“, durch die „Weiter“ wegspringt.
 * Jeder Fall lädt den Bildschirm frisch (`vi.resetModules`), denn ein nachgeladener Schritt zeigt den Platzhalter nur beim
 * ersten Öffnen. Nach dem Klick wird bewusst ohne `await` geprüft.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { Tournament } from '../../../types/tournament';

const repoSpies = vi.hoisted(() => ({
  save: vi.fn<(data: Tournament) => Promise<void>>(),
  get: vi.fn<(id: string) => Promise<Tournament | null>>(),
  getAll: vi.fn<() => Promise<Tournament[]>>(),
  delete: vi.fn<(id: string) => Promise<void>>(),
  updateMatches: vi.fn<(id: string, updates: unknown[]) => Promise<void>>(),
}));

vi.mock('../../../lib/supabase', () => ({
  isSupabaseConfigured: false,
  supabase: null,
}));

vi.mock('../../../hooks/useRepository', () => ({
  useRepository: () => repoSpies,
}));

vi.mock('../../../hooks/useTournaments', () => ({
  useTournaments: () => ({ tournaments: [], saveTournament: vi.fn(() => Promise.resolve()) }),
}));

vi.mock('../../../hooks/useIsMobile', () => ({ useIsMobile: () => false }));

vi.mock('../../../hooks/useTournamentStartState', () => ({
  useTournamentStartState: () => ({
    state: 'not-started',
    recheck: vi.fn(() => Promise.resolve('not-started' as const)),
  }),
}));

// Merge Spur A/B: AuthSection meldet seit A-07c ueber useGuardedLogout ab, der useRepositories() liest
// (Muster wie AuthSection.test.tsx); hier ohne Konto-Queue.
vi.mock('../../../core/contexts/RepositoryContext', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../core/contexts/RepositoryContext')>()),
  useRepositories: () => ({ tournamentRepository: {} }),
}));

vi.mock('../../../lib/pdfExporter', () => ({ exportScheduleToPDF: vi.fn() }));

vi.mock('../../../core/generators', () => ({
  generateFullSchedule: () => ({ allMatches: [], warnings: [] }),
}));

vi.mock('../../../components/ScheduleDisplay', () => ({
  ScheduleDisplay: () => <div data-testid="schedule-display-stub" />,
}));

vi.mock('../../../components/RefereeAssignmentEditor', () => ({
  RefereeAssignmentEditor: () => <div data-testid="referee-editor-stub" />,
}));

vi.mock('../../../features/auth/hooks/useAuth', () => ({
  useAuth: () => ({
    isAuthenticated: true,
    user: { id: 'user-1', email: 'o@example.org', name: 'Olli' },
    signIn: vi.fn(),
    signOut: vi.fn(),
  }),
}));

vi.mock('../../../features/auth/hooks/useTournamentMembers', () => ({
  useTournamentMembers: () => ({ myMembership: null, members: [], isLoading: false }),
}));

function baseTournament(): Tournament {
  return {
    id: 't1',
    title: 'Wintercup',
    ageClass: 'U13',
    sport: 'football',
    sportId: 'football',
    tournamentType: 'classic',
    mode: 'roundRobin',
    groupSystem: 'roundRobin',
    date: '2030-01-01',
    timeSlot: '09:00',
    startDate: '2030-01-01',
    startTime: '09:00',
    numberOfTeams: 2,
    numberOfFields: 1,
    numberOfGroups: 1,
    groupPhaseGameDuration: 10,
    groupPhaseBreakDuration: 2,
    finalRoundGameDuration: 10,
    finalRoundBreakDuration: 2,
    breakBetweenPhases: 0,
    placementLogic: [
      { id: 'points', enabled: true },
      { id: 'goalDifference', enabled: true },
      { id: 'goalsFor', enabled: true },
      { id: 'directComparison', enabled: false },
    ],
    teams: [
      { id: '1', name: 'A' },
      { id: '2', name: 'B' },
    ],
    matches: [],
    status: 'published',
    publishedAt: '2026-10-01T08:00:00Z',
    isKidsTournament: false,
    hideScoresForPublic: false,
    hideRankingsForPublic: false,
    resultMode: 'goals',
    pointSystem: { win: 3, draw: 1, loss: 0 },
    finals: { final: true, thirdPlace: false, fifthSixth: false, seventhEighth: false },
    location: { name: 'Halle' },
    createdAt: '2026-10-04T08:00:00Z',
    updatedAt: '2026-10-04T08:00:00Z',
    lastVisitedStep: 2,
  } as unknown as Tournament;
}


/** Gültiger Entwurf mit allen Pflichtangaben. */
const entwurf = (): Tournament => ({ ...baseTournament(), status: 'draft', publishedAt: undefined, lastVisitedStep: 1 }) as unknown as Tournament;

async function oeffneAssistent(schritt: number): Promise<void> {
  const { TournamentCreationScreen } = await import('../../../screens/TournamentCreationScreen');
  const { ToastProvider } = await import('../../../components/ui/Toast');
  render(
    <MemoryRouter initialEntries={[`/?step=${schritt}`]}>
      <ToastProvider>
        <TournamentCreationScreen
          existingTournament={entwurf()}
          onBack={vi.fn()}
          onSave={vi.fn()}
          onNavigateToLogin={vi.fn()}
          onNavigateToRegister={vi.fn()}
          onNavigateToProfile={vi.fn()}
        />
      </ToastProvider>
    </MemoryRouter>
  );
}

/** Das erste Laden eines frischen Moduls dauert länger als die Vorgabe; nach dem Klick wird gar nicht gewartet. */
const ERSTES_LADEN = { timeout: 20_000 };

/** Überschrift je Schritt 1 bis 5 (die Test-Übersetzung liefert Schlüssel mit Namensraum). */
const UEBERSCHRIFT: Record<number, RegExp> = {
  1: /^wizard:step3\.title$/,
  2: /^wizard:step1\.title$/,
  3: /^wizard:step2\.title$/,
  4: /wizard:groupsAndFields\.fieldSection\.title/,
  5: /^wizard:step4\.title$/,
};
const ueberschrift = (schritt: number) => screen.queryAllByRole('heading', { name: UEBERSCHRIFT[schritt] });
const weiter = () => fireEvent.click(screen.getByRole('button', { name: /(^|:)navigation\.next$/ }));
const zurueck = () => fireEvent.click(screen.getByRole('button', { name: /(^|:)navigation\.back$/ }));

beforeEach(() => {
  vi.clearAllMocks();
  vi.resetModules();
});

describe('@W1-046 Zügiges Weiterklicken im Assistenten geht nicht verloren', { timeout: 40_000 }, () => {
  it.each([1, 2, 3, 4])('@W1-046 „Weiter“ von Schritt %i zeigt den nächsten Schritt sofort, ohne „Lade...“', async (von) => {
    await oeffneAssistent(von);
    expect(await screen.findAllByRole('heading', { name: UEBERSCHRIFT[von] }, ERSTES_LADEN)).not.toHaveLength(0);

    weiter();

    expect(screen.queryByText('Lade...')).toBeNull();
    expect(ueberschrift(von + 1)).not.toHaveLength(0);
  });

  it('@W1-046 zweimal „Weiter“ direkt nacheinander öffnet den übernächsten Schritt', async () => {
    await oeffneAssistent(2);
    expect(await screen.findAllByRole('heading', { name: UEBERSCHRIFT[2] }, ERSTES_LADEN)).not.toHaveLength(0);

    weiter();
    expect(screen.queryByText('Lade...')).toBeNull();
    weiter();

    expect(screen.queryByText('Lade...')).toBeNull();
    expect(ueberschrift(4)).not.toHaveLength(0);
  });

  it('@W1-046 „Zurück“ zeigt den vorigen Schritt sofort, ohne „Lade...“', async () => {
    await oeffneAssistent(3);
    expect(await screen.findAllByRole('heading', { name: UEBERSCHRIFT[3] }, ERSTES_LADEN)).not.toHaveLength(0);

    zurueck();

    expect(screen.queryByText('Lade...')).toBeNull();
    expect(ueberschrift(2)).not.toHaveLength(0);
  });
});
