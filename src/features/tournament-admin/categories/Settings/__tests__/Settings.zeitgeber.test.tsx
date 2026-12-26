/** C-WIZARD-TIMER-NACH-UNMOUNT: Wer die Einstellungen nach dem Duplizieren verlässt, hinterlässt keinen Zeitgeber. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { hallencupOstGespielt } from '../../../../../core/models/__fixtures__/hallencupOstGespielt';

const navigate = vi.fn();
vi.mock('../../../../auth/hooks/useCan', () => ({ useCan: () => true }));
vi.mock('../../../../../hooks/useTournamentStartState', () => ({ useTournamentStartState: () => ({ state: 'unknown' }) }));
vi.mock('../../../../../hooks', () => ({ useTournaments: () => ({ saveTournament: vi.fn() }) }));
vi.mock('../../../../../hooks/useCopyTournament', () => ({ useCopyTournament: () => () => Promise.resolve({ id: 'neu', title: 'Kopie' }) }));
vi.mock('react-router-dom', () => ({ useNavigate: () => navigate, useInRouterContext: () => false }));
vi.mock('../../../../tournament-management/FieldManagement', () => ({ FieldManagement: () => null }));

import { SettingsCategory } from '../index';

afterEach(() => { vi.useRealTimers(); });

describe('Einstellungen: Verlassen nach dem Duplizieren', () => {
  it('kein Zeitgeber mehr offen, keine nachträgliche Weiterleitung', async () => {
    vi.useFakeTimers();
    const turnier = hallencupOstGespielt();
    const view = render(<SettingsCategory tournamentId={turnier.id} tournament={turnier} onTournamentUpdate={vi.fn()} />);
    await act(async () => { fireEvent.click(screen.getByTestId('duplicate-tournament-button')); });
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    view.unmount();
    expect(vi.getTimerCount()).toBe(0);
    expect(navigate).not.toHaveBeenCalled();
  });
});
