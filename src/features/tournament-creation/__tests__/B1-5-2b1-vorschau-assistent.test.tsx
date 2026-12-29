/**
 * B1.5 PR 2b-1, Weg durch den Assistenten: Ein gespeichertes „Alle Plätze“ mit 4 Gruppen lässt sich in der Vorschau
 * öffnen, und gespeichert bleibt die ursprüngliche Einstellung (@TM-004, @TM-229; `:teil`, Hinweis folgt mit 2b-2).
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import type { Tournament } from '../../../types/tournament';

vi.mock('../../../core/generators/finalsSwitches', () => ({
  FINALS_ALLOCATION_ENABLED: false, FINALS_ROUND_OF_16_ENABLED: false, FINALS_NEW_TEMPLATES_ENABLED: true,
}));
vi.unmock('i18next');
vi.unmock('react-i18next');

import { initRealDeI18n } from '../../../test/realDeI18n';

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
const weiter = (): void => click(screen.getByRole('button', { name: 'Weiter' }));

function stepper(label: string, clicks: number): void {
  const group = screen.getByText(label, { selector: 'label' }).parentElement!;
  for (let i = 0; i < clicks; i++) { click(within(group).getByRole('button', { name: '+' })); }
}

describe('@TM-004:teil Vorschau mit „Alle Plätze“ und 4 Gruppen', () => {
  it('öffnet mit derselben Finalrunde wie beim Festlegen; gespeichert bleibt „Alle Plätze“', async () => {
    const element = (
      <TournamentCreationScreen onBack={() => undefined} onSave={() => undefined} onNavigateToLogin={() => undefined}
        onNavigateToRegister={() => undefined} onNavigateToProfile={() => undefined} />
    );
    const { container } = render(
      <MemoryRouter initialEntries={['/tournament/new']}>
        <ToastProvider><Routes><Route path="/tournament/new" element={element} /></Routes></ToastProvider>
      </MemoryRouter>
    );
    const [titel, ort, datum, uhrzeit] = Array.from(container.querySelectorAll('input[required]'));
    fireEvent.change(titel, { target: { value: 'Hallencup Nord' } });
    fireEvent.change(ort, { target: { value: 'Sporthalle Nordheim' } });
    fireEvent.change(datum, { target: { value: '2030-01-05' } });
    fireEvent.change(uhrzeit, { target: { value: '09:00' } });
    weiter();
    click(screen.getByTestId('wizard-type-classic'));
    weiter();
    fireEvent.change(screen.getByLabelText('Grundsystem'), { target: { value: 'groupsAndFinals' } });
    stepper('Anzahl Teams', 12);
    stepper('Anzahl Gruppen', 2);
    stepper('Anzahl Felder', 1);
    click(screen.getAllByRole('button', { name: /Finalrunde/ }).filter((b) => b.hasAttribute('aria-expanded')).slice(-1)[0]);
    if (!screen.queryByTestId('finals-preset-all-places')) { click(screen.getByTestId('finals-advanced-options-toggle')); }
    click(screen.getByTestId('finals-preset-all-places'));
    weiter();
    weiter();
    click(screen.getByTestId('wizard-generate-teams'));
    click(screen.getAllByTestId('wizard-auto-assign-groups')[0]);
    weiter();
    click(screen.getByTestId('wizard-show-preview'));
    click(await screen.findByTestId('preview-publish'));
    await waitFor(() => expect((spies.saved as Tournament[]).some((t) => t.status === 'published')).toBe(true));
    const published = (spies.saved as Tournament[]).filter((t) => t.status === 'published').slice(-1)[0];
    expect(published.finalsConfig?.preset).toBe('all-places');
    expect(published.matches.filter((m) => m.phase !== 'groupStage')).toHaveLength(4);
  }, 60000);
});
