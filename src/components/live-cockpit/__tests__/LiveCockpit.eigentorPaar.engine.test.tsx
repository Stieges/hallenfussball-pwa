/**
 * hf-gi8h (@FU-147, @FU-151, @SL-022): Wächter für die Paar-Regel am Server. „Tor“ → „Eigentor“ sendet mit den echten Befehlen
 * des Cockpits GOAL, RETRACT, OWN_GOAL in dieser Reihenfolge, das Eigentor mit der Kennung des Gegners; Rücknahme und Eigentor
 * haben eine Gerätezeit (`at`), die höchstens 5 s auseinanderliegt – auch wenn die Auswahl lange offen war
 * (`match_engine.review_route`, Migration 20261227_001). Echte Engine (fake-indexeddb), echte Verdrahtung.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { initRealDeI18n } from '../../../test/realDeI18n';
import type { EngineEvent } from '../../../core/match';
import { Harness } from './engineHarness';
import { anpfiff, eintraegeImLog, warteSperre } from './engineHarnessSupport';
import { T0 } from './enginePhaseFixture';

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
vi.mock('../../../components/ui/Toast/ToastContext', () => ({ useToast: () => ({ showWarning: vi.fn(), showError: vi.fn(), showInfo: vi.fn() }) }));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(T0);
  vi.stubGlobal('requestAnimationFrame', () => 0);
  vi.stubGlobal('cancelAnimationFrame', () => undefined);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const vomTyp = (type: EngineEvent['type']): EngineEvent[] => eintraegeImLog().filter((e) => e.type === type);

describe('@FU-147 @SL-022 „Tor Heim“ → „Eigentor“ mit den Befehlen des Cockpits', () => {
  it('GOAL, RETRACT, OWN_GOAL (Gast) in dieser Reihenfolge; Rücknahme und Eigentor höchstens 5 s Gerätezeit auseinander', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await anpfiff(user);
    await waitFor(() => expect(screen.getByTestId('scoreboard-state')).toHaveTextContent('Live'));
    await user.click(screen.getByTestId('goal-button-home'));
    await waitFor(() => expect(screen.getByTestId('scoreboard-score')).toHaveTextContent('1:0'));
    await warteSperre();
    vi.setSystemTime(T0 + 60_000); // die Auswahl blieb eine Minute offen
    await user.click(within(screen.getByTestId('number-picker')).getByRole('button', { name: 'Eigentor (SV Beta)' }));
    await waitFor(() => expect(vomTyp('OWN_GOAL')).toHaveLength(1));

    const paar = eintraegeImLog().filter((e) => ['GOAL', 'RETRACT', 'OWN_GOAL'].includes(e.type));
    expect(paar.map((e) => e.type)).toEqual(['GOAL', 'RETRACT', 'OWN_GOAL']);
    const [tor, ruecknahme, eigentor] = paar;
    expect(tor.teamId).toBe('teama');
    expect(ruecknahme.targetId).toBe(tor.id);
    expect(eigentor.teamId).toBe('teamb');
    expect(Math.abs(eigentor.at - ruecknahme.at)).toBeLessThanOrEqual(5_000);
    expect(eigentor.at - tor.at).toBeGreaterThanOrEqual(60_000);
  });
});
