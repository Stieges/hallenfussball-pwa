/**
 * @W4-010: Den Grund der Pause („Mindestpause“) sieht nur die Turnierleitung; Helfer und andere sehen nur die Zeiten.
 * Echte Kette useCan -> hasPermission; die Tabelle ist eine Attrappe, hier zählt, was der Reiter ihr mitgibt.
 */
import { describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const role = vi.hoisted((): { current: string } => ({ current: 'owner' }));
vi.mock('../../auth/hooks/useMyTournamentRole', () => ({ useMyTournamentRole: () => ({ role: role.current, isLoading: false }) }));
vi.mock('../../schedule-editor', () => ({ ScheduleEditor: () => null }));
const displayProps = vi.hoisted((): { current: Record<string, unknown> } => ({ current: {} }));
vi.mock('../../../components/ScheduleDisplay', () => ({ ScheduleDisplay: (props: Record<string, unknown>) => { displayProps.current = props; return null; } }));
const mockContext = {
  tournamentRepository: {},
  liveMatchRepository: { getAll: vi.fn().mockResolvedValue(new Map()) },
  isRealtimeEnabled: true,
  supabaseLiveMatchRepo: { getAll: vi.fn().mockResolvedValue(new Map()), subscribe: vi.fn(), unsubscribe: vi.fn(), unsubscribeAll: vi.fn() },
  publicLiveMatchRepo: null as unknown,
};
vi.mock('../../../core/contexts/RepositoryContext', () => ({ useRepositories: () => mockContext }));

import { generateFullSchedule } from '../../../core/generators';
import { asStored, cupNord } from '../../../core/generators/__tests__/finalsMindestpauseKit';
import { ToastProvider } from '../../../components/ui/Toast';
import { ScheduleTab } from '../ScheduleTab';

describe('@W4-010:teil Grund der Pause im Reiter „Spielplan“', () => {
  it.each([
    ['owner', true],
    ['co-admin', true],
    ['collaborator', false],
    ['helper', false],
    ['viewer', false],
    ['trainer', false],
  ])('Rolle %s: Grund zeigen = %s', (name, expected) => {
    role.current = name;
    const tournament = asStored(cupNord());
    render(
      <MemoryRouter initialEntries={['/schedule']}><ToastProvider>
        <ScheduleTab
          tournament={tournament} schedule={generateFullSchedule(tournament)} currentStandings={[]}
          onTournamentUpdate={vi.fn()} onLocalTournamentUpdate={vi.fn()} onMatchesUpdate={vi.fn()} onNavigateToCockpit={vi.fn()}
        />
      </ToastProvider></MemoryRouter>,
    );

    expect(displayProps.current.showRestReason).toBe(expected);
  });
});
