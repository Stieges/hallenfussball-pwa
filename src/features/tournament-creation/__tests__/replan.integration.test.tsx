/**
 * B-02 Paket A – Integrations-Test des Ablaufs @W5-005/@W5-007:
 * Feld hinzufügen → Vorschau mit Endzeit → Bestätigen ersetzt den Plan.
 * Gegenbeispiel: Abbrechen lässt den Plan unverändert.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { Tournament } from '../../../types/tournament';
import { generateFullSchedule } from '../../../core/generators';

const spies = vi.hoisted(() => ({
  publishTournament: vi.fn<(override?: Partial<Tournament>) => Promise<Tournament>>(),
  setFormData: vi.fn(),
  onSave: vi.fn(),
  existing: undefined as Tournament | undefined,
  startState: 'not-started',
  recheck: vi.fn<() => Promise<'not-started' | 'started' | 'unknown'>>(),
  formDataOverride: undefined as Partial<Tournament> | undefined,
}));

vi.mock('../../../lib/supabase', () => ({
  isSupabaseConfigured: false,
  supabase: null,
}));

vi.mock('../../../hooks/useRepository', () => ({
  useRepository: () => ({
    save: vi.fn(() => Promise.resolve()),
    get: vi.fn(() => Promise.resolve(null)),
    getAll: vi.fn(() => Promise.resolve([])),
    delete: vi.fn(() => Promise.resolve()),
  }),
}));

vi.mock('../../../hooks/useTournaments', () => ({
  useTournaments: () => ({ saveTournament: vi.fn(() => Promise.resolve()) }),
}));

vi.mock('../../../hooks/useIsMobile', () => ({ useIsMobile: () => false }));

vi.mock('../../../hooks/useTournamentStartState', () => ({
  useTournamentStartState: () => ({
    state: spies.startState,
    recheck: spies.recheck,
  }),
}));

// Merge Spur A/B: AuthSection meldet seit A-07c ueber useGuardedLogout ab, der useRepositories() liest
// (Muster wie AuthSection.test.tsx); hier ohne Konto-Queue.
vi.mock('../../../core/contexts/RepositoryContext', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../core/contexts/RepositoryContext')>()),
  useRepositories: () => ({ tournamentRepository: {} }),
}));

vi.mock('../../../lib/pdfExporter', () => ({ exportScheduleToPDF: vi.fn() }));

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
  useTournamentMembers: () => ({
    myMembership: null,
    members: [],
    isLoading: false,
  }),
}));

vi.mock('../../../hooks/useTournamentWizard', async () => {
  // wie der echte Assistent: createDraftTournament liefert den ergänzten Entwurf (createDraft), nicht die rohen Eingaben
  const { TournamentCreationService } = await vi.importActual<typeof import('../../../core/services/TournamentCreationService')>(
    '../../../core/services/TournamentCreationService');
  return {
  useTournamentWizard: (t?: Tournament) => {
    const base = t ?? spies.existing;
    if (!base) {
      throw new Error('Test-Setup fehlt: existingTournament');
    }
    // formData spiegelt die Strukturänderung: Feld hinzufügen (1 → 2)
    const formData = spies.formDataOverride ?? { ...base, numberOfFields: 2 };
    return {
      step: 6,
      formData,
      visitedSteps: new Set([1, 2, 3, 4, 5, 6]),
      stepErrors: {},
      scheduleError: null,
      hasResults: false,
      lastSavedDataRef: { current: '' },
      setStep: vi.fn(),
      setFormData: spies.setFormData,
      setScheduleError: vi.fn(),
      updateForm: vi.fn(),
      handleStepChange: vi.fn(),
      handleNavigateToStep: vi.fn(),
      canGoNext: () => true,
      canNavigateToStep: () => true,
      validateStep: () => [],
      addTeam: vi.fn(),
      removeTeam: vi.fn(),
      updateTeam: vi.fn(),
      movePlacementLogic: vi.fn(),
      togglePlacementLogic: vi.fn(),
      reorderPlacementLogic: vi.fn(),
      handleTournamentTypeChange: vi.fn(),
      handleResetTournament: vi.fn(),
      createDraftTournament: () => TournamentCreationService.draftFrom(formData),
      saveDraft: vi.fn(() => Promise.resolve(base)),
      publishTournament: spies.publishTournament,
    };
  },
};
});

// A-08f3e4 Fixrunde 1: Turnier ohne Einträge (@FU-090 Gegenbeispiel) – ohne Spiel-Engine sperrte der Wächter die Neuplanung.
vi.mock('../../../hooks/useMatchEntryGuard', () => ({
  useMatchEntryGuard: () => ({ blocks: async () => false, read: async () => ({ matches: [], unreadable: false }), notify: () => undefined, isGuest: false }),
}));

import { TournamentCreationScreen } from '../../../screens/TournamentCreationScreen';
import { ToastProvider } from '../../../components/ui/Toast';
import { testUuid } from '../../../test/testIds';

const baseTournament = (): Tournament =>
  ({
    id: 't1',
    title: 'Test Cup',
    ageClass: 'U13',
    sport: 'football',
    tournamentType: 'classic',
    mode: 'roundRobin',
    groupSystem: 'roundRobin',
    date: '2030-01-01',
    timeSlot: '09:00',
    startDate: '2030-01-01',
    startTime: '09:00',
    numberOfTeams: 4,
    numberOfFields: 1,
    numberOfGroups: 1,
    groupPhaseGameDuration: 10,
    groupPhaseBreakDuration: 2,
    finalRoundGameDuration: 10,
    finalRoundBreakDuration: 2,
    breakBetweenPhases: 0,
    placementLogic: [],
    teams: [
      { id: testUuid(1), name: 'A' },
      { id: testUuid(2), name: 'B' },
      { id: testUuid(3), name: 'C' },
      { id: testUuid(4), name: 'D' },
    ],
    matches: [],
    status: 'published',
    publishedAt: '2026-10-04T08:00:00Z',
    isKidsTournament: false,
    hideScoresForPublic: false,
    hideRankingsForPublic: false,
    resultMode: 'goals',
    pointSystem: { win: 3, draw: 1, loss: 0 },
    finals: { final: true, thirdPlace: false, fifthSixth: false, seventhEighth: false },
    location: { name: 'Halle' },
    createdAt: '2026-10-04T08:00:00Z',
    updatedAt: '2026-10-04T08:00:00Z',
    lastVisitedStep: 6,
  }) as unknown as Tournament;

const established = (base: Tournament = baseTournament()): Tournament => {
  return {
    ...base,
    matches: generateFullSchedule(base).allMatches.map((m, index) => ({
      id: m.id,
      round: index + 1,
      field: m.field,
      teamA: m.originalTeamA,
      teamB: m.originalTeamB,
      slotA: m.slotA,
      slotB: m.slotB,
      scheduledTime: m.startTime,
    })),
  };
};

const renderScreen = (existing: Tournament, quickEditMode = false) =>
  render(
    <MemoryRouter>
      <ToastProvider>
        <TournamentCreationScreen
          onBack={vi.fn()}
          onSave={spies.onSave}
          existingTournament={existing}
          quickEditMode={quickEditMode}
          onNavigateToLogin={vi.fn()}
          onNavigateToRegister={vi.fn()}
          onNavigateToProfile={vi.fn()}
        />
      </ToastProvider>
    </MemoryRouter>
  );

describe('B-02 Paket A – Neuplanen im Wizard mit Vorschau (Integration)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    spies.existing = established();
    spies.startState = 'not-started';
    spies.recheck.mockResolvedValue('not-started');
    spies.formDataOverride = undefined;
    spies.publishTournament.mockImplementation((override?: Partial<Tournament>) =>
      Promise.resolve({ ...spies.existing, ...override } as Tournament)
    );
  });

  it('@W5-005 – Feld hinzufügen → Vorschau mit Endzeit → Bestätigen ersetzt den Plan und veröffentlicht', async () => {
    const current = spies.existing ?? established();
    renderScreen(current);

    fireEvent.click(screen.getByTestId('wizard-show-preview'));

    const endTime = await screen.findByTestId('replan-end-time');
    expect(endTime).toBeInTheDocument();
    expect(endTime.textContent).toMatch(/\d{2}:\d{2}/);
    expect(screen.getByTestId('replan-confirm')).toBeEnabled();

    fireEvent.click(screen.getByTestId('replan-confirm'));

    await waitFor(() => {
      expect(spies.publishTournament).toHaveBeenCalledWith(
        expect.objectContaining({ matches: expect.any(Array) })
      );
    });
    const override = spies.publishTournament.mock.calls[0][0]!;
    // Der bestätigte Plan ist der neue: Das hinzugefügte Feld wird genutzt
    expect((override.matches ?? []).some((m) => m.field === 2)).toBe(true);
    expect(current.matches.some((m) => m.field === 2)).toBe(false);
  });

  it('@TM-152 Rundenzahl 1 → 3 vor dem Anpfiff: „Speichern & Zurück“ öffnet die Neuplanung, nach Bestätigen 45 Spiele', async () => {
    const six = established({
      ...baseTournament(),
      numberOfTeams: 6,
      teams: [1, 2, 3, 4, 5, 6].map((n) => ({ id: testUuid(n), name: `Team ${String(n)}` })),
    });
    expect(six.matches).toHaveLength(15);
    spies.existing = six;
    spies.formDataOverride = { ...six, numberOfRounds: 3 };
    renderScreen(six, true);

    fireEvent.click(screen.getByTestId('quickedit-save'));
    await screen.findByTestId('replan-end-time');
    fireEvent.click(screen.getByTestId('replan-confirm'));

    await waitFor(() => {
      expect(spies.publishTournament).toHaveBeenCalledWith(expect.objectContaining({ matches: expect.any(Array) }));
    });
    expect(spies.publishTournament.mock.calls[0][0]?.matches).toHaveLength(45);
  });

  it('@W5-007 – Gegenbeispiel: Abbrechen lässt den Plan unverändert', async () => {
    const current = spies.existing ?? established();
    renderScreen(current);

    fireEvent.click(screen.getByTestId('wizard-show-preview'));
    await screen.findByTestId('replan-end-time');

    fireEvent.click(screen.getByTestId('replan-cancel'));
    // @GB-028: ausstehende Änderungen gehen nur nach Rückfrage verloren
    fireEvent.click(await screen.findByRole('button', { name: /(^|:)(Verwerfen|pendingReplan\.discard)$/ }));

    await waitFor(() => {
      expect(spies.setFormData).toHaveBeenCalledWith(current);
    });
    expect(spies.publishTournament).not.toHaveBeenCalled();
    expect(spies.onSave).not.toHaveBeenCalled();
  });

  it('W1 (a) – Mock liefert started: Vorschau wird verweigert, Bestätigen veröffentlicht nicht', async () => {
    spies.startState = 'started';
    spies.recheck.mockResolvedValue('started');
    const current = spies.existing ?? established();
    renderScreen(current);

    fireEvent.click(screen.getByTestId('wizard-show-preview'));
    await screen.findByTestId('replan-blocked');
    expect(screen.getByTestId('replan-confirm')).toBeDisabled();

    fireEvent.click(screen.getByTestId('replan-confirm'));

    expect(spies.publishTournament).not.toHaveBeenCalled();
    expect(spies.onSave).not.toHaveBeenCalled();
  });

  it('W1 (b) – Anpfiff zwischen Öffnen und Bestätigen: recheck verhindert das Veröffentlichen', async () => {
    spies.startState = 'not-started';
    spies.recheck.mockResolvedValue('started');
    const current = spies.existing ?? established();
    renderScreen(current);

    fireEvent.click(screen.getByTestId('wizard-show-preview'));
    await screen.findByTestId('replan-end-time');
    expect(screen.getByTestId('replan-confirm')).toBeEnabled();

    fireEvent.click(screen.getByTestId('replan-confirm'));

    await waitFor(() => {
      expect(spies.recheck).toHaveBeenCalledTimes(1);
    });
    expect(spies.publishTournament).not.toHaveBeenCalled();
    await screen.findByTestId('replan-blocked');
  });

  it('E2 – nur Metadaten geändert: Speichern & Zurück speichert direkt', async () => {
    const current = spies.existing ?? established();
    spies.formDataOverride = { ...current, title: 'Nur Titel geaendert' };
    renderScreen(current, true);

    fireEvent.click(screen.getByTestId('quickedit-save'));

    await waitFor(() => {
      expect(spies.publishTournament).toHaveBeenCalled();
    });
    expect(screen.queryByTestId('replan-panel')).not.toBeInTheDocument();
  });

  it('E2 – Struktur geaendert: Speichern & Zurück fuehrt ins Neuplanen-Panel', async () => {
    const current = spies.existing ?? established();
    spies.formDataOverride = { ...current, numberOfFields: 3 };
    renderScreen(current, true);

    fireEvent.click(screen.getByTestId('quickedit-save'));

    await screen.findByTestId('replan-panel');
    expect(spies.publishTournament).not.toHaveBeenCalled();
  });

  it('E2 – Gruppenzahl geaendert: Speichern & Zurück fuehrt ins Neuplanen-Panel', async () => {
    const current = spies.existing ?? established();
    spies.formDataOverride = { ...current, numberOfGroups: 2 };
    renderScreen(current, true);

    fireEvent.click(screen.getByTestId('quickedit-save'));

    await screen.findByTestId('replan-panel');
    expect(spies.publishTournament).not.toHaveBeenCalled();
  });

  it('E2 – Startzeit geaendert: Speichern & Zurück fuehrt ins Neuplanen-Panel', async () => {
    const current = spies.existing ?? established();
    spies.formDataOverride = { ...current, timeSlot: '10:30', startTime: '10:30' };
    renderScreen(current, true);

    fireEvent.click(screen.getByTestId('quickedit-save'));

    await screen.findByTestId('replan-panel');
    expect(spies.publishTournament).not.toHaveBeenCalled();
  });

  it('E2 – Datum geaendert: Speichern & Zurück fuehrt ins Neuplanen-Panel', async () => {
    const current = spies.existing ?? established();
    spies.formDataOverride = { ...current, date: '2030-02-02' };
    renderScreen(current, true);

    fireEvent.click(screen.getByTestId('quickedit-save'));

    await screen.findByTestId('replan-panel');
    expect(spies.publishTournament).not.toHaveBeenCalled();
  });
});
