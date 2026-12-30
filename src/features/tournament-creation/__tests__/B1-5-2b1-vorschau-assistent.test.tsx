/**
 * B1.5 PR 2b-1, Weg durch den Assistenten: Ein gespeichertes „Alle Plätze“ mit 4 Gruppen lässt sich in der Vorschau
 * öffnen, und gespeichert bleibt die ursprüngliche Einstellung (@TM-004, @TM-229; `:teil`, Hinweis folgt mit 2b-2).
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import type { Tournament } from '../../../types/tournament';

vi.unmock('i18next');
vi.unmock('react-i18next');

import { initRealDeI18n } from '../../../test/realDeI18n';
import { testUuid } from '../../../test/testIds';
import { TournamentCreationService } from '../../../core/services/TournamentCreationService';

await initRealDeI18n();

const spies = vi.hoisted(() => ({ saved: [] as unknown[] }));

vi.mock('../../../hooks/useMatchEntryGuard', () => ({ useMatchEntryGuard: () => ({ blocks: () => Promise.resolve(false) }) }));
vi.mock('../../../lib/supabase', () => ({ isSupabaseConfigured: false, supabase: null }));
vi.mock('../../../hooks/useRepository', () => {
  const repository = {
    save: (t: unknown) => { spies.saved.push(structuredClone(t)); return Promise.resolve(); },
    get: () => Promise.resolve(null), getAll: () => Promise.resolve([]), delete: () => Promise.resolve(),
  };
  return { useRepository: () => repository };
});
vi.mock('../../../hooks/useTournaments', () => ({ useTournaments: () => ({ tournaments: [], saveTournament: vi.fn(() => Promise.resolve()) }) }));
vi.mock('../../../hooks/useIsMobile', () => ({ useIsMobile: () => false }));
vi.mock('../../../hooks/useTournamentStartState', () => ({
  useTournamentStartState: () => ({ state: 'not-started', recheck: () => Promise.resolve('not-started' as const) }),
}));
vi.mock('../../../core/contexts/RepositoryContext', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../core/contexts/RepositoryContext')>()),
  useRepositories: () => ({ tournamentRepository: {} }),
}));
vi.mock('../../../lib/pdfExporter', () => ({ exportScheduleToPDF: vi.fn() }));
vi.mock('../../../components/ScheduleDisplay', () => ({ ScheduleDisplay: () => <div data-testid="schedule-display-stub" /> }));
vi.mock('../../../features/auth/hooks/useAuth', () => ({
  useAuth: () => ({ isAuthenticated: false, user: null, signIn: vi.fn(), signOut: vi.fn() }),
}));
vi.mock('../../../features/auth/hooks/useTournamentMembers', () => ({
  useTournamentMembers: () => ({ myMembership: null, members: [], isLoading: false }),
}));

import { TournamentCreationScreen } from '../../../screens/TournamentCreationScreen';
import { ToastProvider } from '../../../components/ui/Toast';

const click = (element: Element): void => { fireEvent.click(element); };

describe('@TM-004:teil Vorschau mit „Alle Plätze“ und 4 Gruppen', () => {
  it('plant aus dem gespeicherten Entwurf dieselbe Finalrunde wie beim Festlegen; gespeichert bleibt „Alle Plätze“', async () => {
    // „Alle Plätze“ ist seit dem Öffnen keine eigene Wahl mehr: so liegt es nur noch in einem gespeicherten Entwurf
    const entwurf = TournamentCreationService.draftFrom({
      title: 'Hallencup Nord', date: '2030-01-05', timeSlot: '09:00', location: { name: 'Sporthalle Nordheim' },
      groupSystem: 'groupsAndFinals', numberOfTeams: 16, numberOfGroups: 4, numberOfFields: 1,
      finalsConfig: { preset: 'all-places' },
      teams: Array.from({ length: 16 }, (_, i) => ({ id: testUuid(i + 1), name: `Team ${String(i + 1)}`, group: 'ABCD'[i % 4] })),
    });
    const element = (
      <TournamentCreationScreen existingTournament={entwurf} onBack={() => undefined} onSave={() => undefined}
        onNavigateToLogin={() => undefined} onNavigateToRegister={() => undefined} onNavigateToProfile={() => undefined} />
    );
    render(
      <MemoryRouter initialEntries={['/tournament/x/edit?step=6']}>
        <ToastProvider><Routes><Route path="*" element={element} /></Routes></ToastProvider>
      </MemoryRouter>
    );
    click(screen.getByTestId('wizard-show-preview'));
    // ein gespeicherter Entwurf wird über das Neu-Planen mit Vorschau erzeugt (@W5-005)
    click(await screen.findByTestId('replan-confirm'));
    await waitFor(() => expect((spies.saved as Tournament[]).some((t) => t.matches.length > 0)).toBe(true));
    const saved = (spies.saved as Tournament[]).filter((t) => t.matches.length > 0).slice(-1)[0];
    expect(saved.finalsConfig?.preset).toBe('all-places');
    expect(saved.matches.filter((m) => m.phase !== 'groupStage')).toHaveLength(4);
  }, 60000);
});
