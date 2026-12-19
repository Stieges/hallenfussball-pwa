/**
 * B4 (hf-xos.4) @EK-061 „Eine Korrektur beendet das Fenster für ‚Spiel fortsetzen‘“ (Record `2026-10-02_ergebnisse-korrigieren.md`), Ebene [App]:
 *   Gegeben Spiel 11 ist durch Ablauf mit 2:1 zu Ende gegangen, Toms Cockpit zeigt noch den Endstand
 *   Wenn Olli Spiel 11 nach 15 Sekunden mit dem Grund „Eingabefehler“ auf 2:2 korrigiert
 *   Dann bietet Toms Cockpit „Spiel fortsetzen“ nicht mehr an
 *   Und Toms Endstand zeigt den Stand 2:2 und „korrigiert“ mit Olli und dem Grund „Eingabefehler“
 * Das erste „Dann“ prüft ManagementTab.endstandHalten (Regel) und LiveCockpit.fortsetzen.engine (Zusatz); hier das zweite „Und“ (Gerüst wie dort).
 * Der Name „Olli“ kommt am Server aus dem Verlauf; im Gerüst gibt es keinen Server, geprüft wird Stand 2:2, „korrigiert“ und der Grund.
 * Befund C-ZUSAMMENFASSUNG-NACH-KORREKTUR.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { EngineEvent } from '../../../core/match/types';
import { initRealDeI18n } from '../../../test/realDeI18n';
import { looseVs } from '../../../test/matchSlotFixtures';
import { Harness } from './engineHarness';
import { HARNESS_MATCH_ID, anpfiff, harnessContext, warteSperre } from './engineHarnessSupport';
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
vi.mock('../../../components/ui/Toast/ToastContext', () => ({
  useToast: () => ({ showWarning: vi.fn(), showError: vi.fn(), showInfo: vi.fn() }),
}));

/** Spiel 11, zwei Abschnitte zu je 6 Minuten, 1 Minute Pause (stabile Referenz für das Gerüst). */
const SPIEL_11 = {
  groupPhaseGameDuration: 12, gamePeriods: 2, halftimeBreak: 1,
  matches: [{ id: HARNESS_MATCH_ID, ...looseVs('teama', 'teamb'), round: 1, field: 1, matchNumber: 11 }],
};
/** Wanduhr: Anpfiff bei 0, Halbzeit bei 6:00, Wiederanpfiff bei 7:00, Ablauf bei 13:00 (Spielzeit 12:00). */
const ABPFIFF = 780_000;
const zu = (ms: number): void => { vi.setSystemTime(T0 + ms); };
const zustand = (): HTMLElement => screen.getByTestId('scoreboard-state');
const fortsetzenTaste = (): HTMLElement | null => screen.queryByTestId('match-continue-button');

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  zu(0);
  vi.stubGlobal('requestAnimationFrame', () => 0);
  vi.stubGlobal('cancelAnimationFrame', () => undefined);
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

async function tor(user: ReturnType<typeof userEvent.setup>, seite: 'home' | 'away', stand: string): Promise<void> {
  await user.click(await screen.findByTestId(`goal-button-${seite}`));
  await warteSperre();
  await user.keyboard('{Escape}');
  await waitFor(() => expect(screen.getByTestId('scoreboard-score')).toHaveTextContent(stand));
}

/** Spiel 11 bis zum Abpfiff von selbst mit 2:1 (Tom hält in der letzten Minute nicht an). */
async function vonSelbstBeendetBei21(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  await anpfiff(user);
  await waitFor(() => expect(zustand()).toHaveTextContent('Live'));
  zu(60_000); await tor(user, 'home', '1:0');
  zu(120_000); await tor(user, 'away', '1:1');
  zu(360_000);
  await waitFor(() => expect(zustand()).toHaveTextContent('Halbzeit'));
  zu(420_000);
  await user.click(screen.getByTestId('match-wiederanpfiff-button'));
  await waitFor(() => expect(zustand()).toHaveTextContent('Live'));
  zu(480_000); await tor(user, 'home', '2:1');
  zu(ABPFIFF);
  await waitFor(() => expect(zustand()).toHaveTextContent('Ende'));
}

describe('@EK-061 Toms Endstand nach der Korrektur', () => {
  // ROT-OFFEN, Befund C-ZUSAMMENFASSUNG-NACH-KORREKTUR: die Tafel zeigt 2:2, ein Hinweis „korrigiert“ mit Grund steht nirgends im Endstand.
  it.fails('@EK-061 [App] Befund C-ZUSAMMENFASSUNG-NACH-KORREKTUR: Olli korrigiert Spiel 11 nach 15 Sekunden mit „Eingabefehler“ auf 2:2: Toms Endstand zeigt 2:2 und „korrigiert“ mit dem Grund', async () => {
    const user = userEvent.setup();
    render(<Harness turnier={SPIEL_11} gastKonto />);
    await vonSelbstBeendetBei21(user);
    zu(ABPFIFF + 15_000);
    const kontext = harnessContext();
    const stand = kontext.engine.view(HARNESS_MATCH_ID)?.result.state;
    const korrektur = { id: 'korrektur-b4', type: 'CORRECTION', actor: 'leitung', at: Date.now(), section: 2, clockMs: 720_000, payload: { scores: { teama: 2, teamb: 2 }, reason: 'input_error', basedOn: stand?.lastScoreEventId ?? null } } as EngineEvent;
    await act(async () => {
      await kontext.store.addConfirmedLocal(kontext.accountId, HARNESS_MATCH_ID, korrektur);
      await kontext.engine.notifyStoreChange(HARNESS_MATCH_ID);
    });
    await waitFor(() => expect(screen.getByTestId('scoreboard-score')).toHaveTextContent('2:2'));
    expect(fortsetzenTaste()).toBeNull();
    const text = document.body.textContent ?? '';
    expect(text).toMatch(/korrigiert/i);
    expect(text).toMatch(/Eingabefehler/);
  });
});
