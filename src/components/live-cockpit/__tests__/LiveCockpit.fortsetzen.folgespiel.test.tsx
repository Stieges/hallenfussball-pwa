/**
 * LiveCockpit – „Spiel fortsetzen“ entfällt, sobald auf demselben Feld ein anderes Spiel angepfiffen ist (@SL-075 Z. 1, @AP-015).
 * Gleiche Werte und Gerüst wie LiveCockpit.fortsetzen.engine.test.tsx: Spiel 11, zwei Abschnitte zu 6 Minuten, durch Ablauf bei 2:1
 * beendet; 20 Sekunden nach dem Abpfiff wäre „Spiel fortsetzen“ da. Das Cockpit bekommt von außen gesagt, ob das Folgespiel 12 desselben
 * Felds angepfiffen ist (`folgespielAmFeld`, Quelle `folgespielAmFeldOf`, dort getestet).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { initRealDeI18n } from '../../../test/realDeI18n';
import { looseVs } from '../../../test/matchSlotFixtures';
import { Harness } from './engineHarness';
import { HARNESS_MATCH_ID, anpfiff, eintraegeImLog, warteSperre } from './engineHarnessSupport';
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
const reopens = () => eintraegeImLog().filter((e) => e.type === 'REOPEN');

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

describe('@SL-075 Z. 1 Nach dem Anpfiff des nächsten Spiels desselben Felds bietet Toms Gerät „Spiel fortsetzen“ nicht an', () => {
  it('[App] @SL-075 Z. 1 das nächste Spiel 12 auf demselben Feld ist schon angepfiffen, Spiel 11 vor 20 Sekunden beendet → kein „Spiel fortsetzen“', async () => {
    const user = userEvent.setup();
    render(<Harness turnier={SPIEL_11} folgespielAmFeld />);
    await vonSelbstBeendetBei21(user);
    zu(ABPFIFF + 20_000);
    expect(fortsetzenTaste()).toBeNull();
    expect(screen.getByTestId('match-next-button')).toBeInTheDocument(); // „Nächstes Spiel“ geht jederzeit
    expect(reopens()).toHaveLength(0);
  });

  it('Gegenbeispiele (nur die Durchreichung): ohne „Folgespiel am Feld“ von außen bleibt „Spiel fortsetzen“ – die fachlichen Fälle (@AP-015 noch nicht angepfiffen, @AP-015 Feld 2, früher beendet) prüfen folgespielAmFeldOf (useFolgespielAmFeld.test.ts) und ManagementTab.endstandHalten.test.tsx', async () => {
    const user = userEvent.setup();
    render(<Harness turnier={SPIEL_11} folgespielAmFeld={false} />);
    await vonSelbstBeendetBei21(user);
    zu(ABPFIFF + 20_000);
    expect(fortsetzenTaste()).toHaveTextContent('Spiel fortsetzen');
  });

  it('Anpfiff von einem anderen Gerät kommt an, nachdem die Taste schon stand: sie verschwindet', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<Harness turnier={SPIEL_11} />);
    await vonSelbstBeendetBei21(user);
    zu(ABPFIFF + 10_000);
    expect(fortsetzenTaste()).not.toBeNull();
    rerender(<Harness turnier={SPIEL_11} folgespielAmFeld />);
    await waitFor(() => expect(fortsetzenTaste()).toBeNull());
  });

  it('Das Blatt „Spiel fortsetzen“ ist schon offen, als der Anpfiff des Folgespiels ankommt: es schließt ohne Befehl, nichts wird gesendet', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<Harness turnier={SPIEL_11} />);
    await vonSelbstBeendetBei21(user);
    zu(ABPFIFF + 10_000);
    await user.click(screen.getByTestId('match-continue-button'));
    expect(await screen.findByTestId('resume-finished-dialog')).toBeInTheDocument();
    rerender(<Harness turnier={SPIEL_11} folgespielAmFeld />);
    await waitFor(() => expect(screen.queryByTestId('resume-finished-dialog')).toBeNull());
    expect(fortsetzenTaste()).toBeNull();
    expect(reopens()).toHaveLength(0);
  });

  it('Zusammenspiel „Endstand halten“: Spiel 11 steht im Endstand (30 Sekunden), das Folgespiel läuft schon → die Taste fehlt, „Nächstes Spiel“ bleibt', async () => {
    const user = userEvent.setup();
    render(<Harness turnier={SPIEL_11} endstandSteht folgespielAmFeld />);
    await vonSelbstBeendetBei21(user);
    zu(ABPFIFF + 5_000);
    expect(zustand()).toHaveTextContent('Ende');
    expect(fortsetzenTaste()).toBeNull();
    expect(screen.getByTestId('match-next-button')).toHaveTextContent('Nächstes Spiel');
  });

  it('Zusatz [App] @SL-266 Z. 1/2/4: ist ein K.-o.-Folgespiel auf einem anderen Feld angepfiffen, fehlt „Spiel fortsetzen“, „Korrigieren“ der Turnierleitung bleibt erreichbar (die Quelle der Sperre prüft useEndstandFortsetzen.koFolgespiel.test.tsx)', async () => {
    const user = userEvent.setup();
    const onKorrigieren = vi.fn();
    render(<Harness turnier={SPIEL_11} endstandSteht folgespielAmFeld istLeitung onKorrigieren={onKorrigieren} />);
    await vonSelbstBeendetBei21(user);
    zu(ABPFIFF + 10_000);
    expect(fortsetzenTaste()).toBeNull();
    await user.click(screen.getByTestId('match-correct-button'));
    expect(onKorrigieren).toHaveBeenCalledWith(HARNESS_MATCH_ID);
    expect(reopens()).toHaveLength(0);
  });
});
