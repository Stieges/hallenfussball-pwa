/**
 * B1.5 PR 2a – kann die eingestellte Finalrunde nicht erzeugt werden, öffnen die Exporte trotzdem
 * (Record Turniermodi, @TM-180).
 */
import 'fake-indexeddb/auto';
import { describe, it, expect, vi } from 'vitest';
vi.mock('../../../../auth/hooks/useCan', () => ({ useCan: () => true, useCanState: () => ({ allowed: true, isLoading: false }) }));
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.unmock('i18next');
vi.unmock('react-i18next');

import { initRealDeI18n } from '../../../../../test/realDeI18n';
import { ToastProvider } from '../../../../../components/ui/Toast';
import { createMockTeams, createMockTournament } from '../../../../../test/factories';
import { ExportsCategory } from '../index';

await initRealDeI18n();

const teams = createMockTeams(12, 3);
const tournament = createMockTournament({
  teams, numberOfTeams: 12, numberOfGroups: 3, groupSystem: 'groupsAndFinals', finalsConfig: { preset: 'top-4' }, matches: [],
});

describe('@TM-180:teil Exporte bei nicht erzeugbarer Finalrunde', () => {
  it('@TM-180:teil die Seite erscheint', () => {
    render(
      <ToastProvider>
        <ExportsCategory tournamentId={tournament.id} tournament={tournament} onTournamentUpdate={vi.fn()} onMatchesUpdate={vi.fn()} />
      </ToastProvider>, { wrapper: MemoryRouter },
    );

    expect(screen.getByText('Spielplan als PDF')).toBeInTheDocument();
  });
});
