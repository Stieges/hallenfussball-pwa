/** C-WIZARD-TIMER-NACH-UNMOUNT: „Kopiert“ und „Gespeichert“ der Sichtbarkeit lassen beim Schließen keinen Zeitgeber offen. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import type { Tournament } from '../../../../../types/tournament';
import { ToastProvider } from '../../../../../components/ui/Toast';

vi.mock('../../../../../hooks/useRepository', () => ({
  useRepository: () => ({ makeTournamentPublic: vi.fn(), makeTournamentPrivate: vi.fn(), regenerateShareCode: vi.fn() }),
}));
vi.mock('../../../../../lib/supabase', () => ({ isSupabaseConfigured: true }));
vi.mock('../../../../auth/hooks/useMyTournamentRole', () => ({ useMyTournamentRole: () => ({ role: 'owner', isLoading: false }) }));

import { VisibilityCategory } from '../index';

const tournament = {
  id: 'cup', title: 'Cup', status: 'published', publishedAt: '2026-02-01T10:00:00.000Z', isPublic: true, shareCode: 'ABC123', teams: [], matches: [],
} as unknown as Tournament;

beforeEach(() => {
  vi.useFakeTimers();
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.resolve() }, configurable: true });
});
afterEach(() => { vi.useRealTimers(); });

describe('Sichtbarkeit: Schließen während „Kopiert“', () => {
  it('kein Zeitgeber mehr offen', async () => {
    const view = render(<ToastProvider><VisibilityCategory tournamentId="cup" tournament={tournament} onTournamentUpdate={vi.fn()} /></ToastProvider>);
    fireEvent.click(screen.getByText('admin:visibility.title'));
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'admin:visibility.copy' })); });
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    view.unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('Sichtbarkeit: Schließen während „Gespeichert“', () => {
  it('kein Zeitgeber mehr offen', () => {
    const view = render(<ToastProvider><VisibilityCategory tournamentId="cup" tournament={tournament} onTournamentUpdate={vi.fn()} /></ToastProvider>);
    fireEvent.click(screen.getByTestId('visibility-scores-toggle'));
    expect(screen.getByText('admin:visibility.saved')).toBeTruthy();
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    view.unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
