/** C-WIZARD-TIMER-NACH-UNMOUNT: Der „Gespeichert“-Hinweis der Meta-Daten lässt beim Schließen keinen Zeitgeber offen. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import type { Tournament } from '../../../../../types/tournament';

vi.mock('../../../../auth/hooks/useCan', () => ({ useCan: () => true }));
vi.mock('../../../../../hooks/useTournamentStartState', () => ({ useTournamentStartState: () => ({ state: 'unknown' }) }));

import { MetadataCategory } from '../index';

const tournament = {
  id: 't1', title: 'Cup', status: 'published', teams: [], matches: [], startDate: '2026-03-01', startTime: '10:00', location: { name: 'Halle' },
} as unknown as Tournament;

afterEach(() => { vi.useRealTimers(); });

describe('Meta-Daten: Schließen während „Gespeichert“', () => {
  it('kein Zeitgeber mehr offen', () => {
    vi.useFakeTimers();
    const view = render(<MetadataCategory tournamentId="t1" tournament={tournament} onTournamentUpdate={vi.fn()} />);
    fireEvent.change(screen.getByTestId('metadata-rulebook'), { target: { value: 'Neu' } });
    act(() => { fireEvent.click(screen.getByRole('button', { name: 'admin:metadata.saveChanges' })); });
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    view.unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
