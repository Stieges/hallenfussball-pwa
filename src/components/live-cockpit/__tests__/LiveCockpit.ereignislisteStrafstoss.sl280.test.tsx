/**
 * @SL-280 [App] Verdrahtung: `LiveCockpit` → `LegacyPlayArea` (Liste neben dem Cockpit) und `CockpitOverlays` (Blatt „Ereignisse“) reichen
 * `match.shootoutKicks` an die Liste weiter. Fehlt das Prop an einer der beiden Stellen, wird dieser Test rot (Mutationsprobe im PR-Text).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { initRealDeI18n } from '../../../test/realDeI18n';
import { LiveCockpit } from '../LiveCockpit';
import { makeLiveMatch, makeProps } from './cockpitFixtures';

vi.unmock('i18next');
vi.unmock('react-i18next');
await initRealDeI18n();

vi.mock('../../../hooks/useMatchSound', () => ({
  useMatchSound: () => ({ play: vi.fn(), stop: vi.fn(), testPlay: vi.fn(), activate: vi.fn(), isPlaying: false, isLoading: false, isReady: true, isActivated: true, error: null }),
}));
vi.mock('../../../hooks/useSyncStatus', () => ({
  useSyncStatus: () => ({
    status: 'synced', isSyncing: false, pendingChanges: 0, failedChanges: 0, failedMutations: [],
    syncTournament: vi.fn(), retryFailedMutation: vi.fn(), discardFailedMutation: vi.fn(), isCloudSyncAvailable: false,
  }),
}));
vi.mock('../../../hooks/useActorRole', () => ({ useActorRole: () => 'helper' }));
vi.mock('../hooks/useEnginePhase', () => ({ useEnginePhase: () => null }));

const spiel = () => makeLiveMatch({
  status: 'FINISHED', homeScore: 1, awayScore: 1,
  shootoutKicks: [{ id: 'k1', teamId: 'fc-nord', scored: true, shooterNumber: 7 }, { id: 'k2', teamId: 'sv-sued', scored: false }],
});

function breite(px: number): void {
  Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: px });
}

beforeEach(() => { breite(1280); });

describe('@SL-280 [App] LiveCockpit reicht die Schüsse an die Ereignisliste', () => {
  it('@SL-280 Laptop: die Liste neben dem Cockpit zeigt die Schüsse unter „Strafstoßschießen“', () => {
    render(<LiveCockpit {...makeProps(spiel())} />);
    expect(screen.getByTestId('event-shootout-heading')).toHaveTextContent('Strafstoßschießen');
    expect(screen.getAllByTestId('event-shootout-kick').map((k) => k.textContent?.replace(/\u00a0/g, ' '))).toEqual(['Treffer FC Nord, #7', 'Fehlschuss SV Süd']);
  });

  it('@SL-280 Handy: das Blatt „Ereignisse“ zeigt die Schüsse unter „Strafstoßschießen“', async () => {
    breite(390);
    render(<LiveCockpit {...makeProps(spiel())} />);
    expect(screen.queryByTestId('event-shootout')).not.toBeInTheDocument();
    await userEvent.click(screen.getByTestId('match-event-log-button'));
    expect(await screen.findByTestId('event-shootout-heading')).toHaveTextContent('Strafstoßschießen');
    expect(screen.getAllByTestId('event-shootout-kick')).toHaveLength(2);
  });
});
