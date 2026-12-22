/**
 * LiveCockpit – „Wieder öffnen“ der Turnierleitung nach dem Abpfiff (@SL-075 Schlusssatz Regel D, @FU-133, @AP-015; Abgrenzung @EK-061; Weg für @EK-066).
 * Gleiches Gerüst wie LiveCockpit.fortsetzen.folgespiel.test.tsx: Spiel 11, zwei Abschnitte zu 6 Minuten, durch Ablauf bei 2:1 beendet, echte Engine.
 * Hier ist das Gerät das der Turnierleitung (Olli, `useActorRole` = leitung); ohne Frist, solange auf dem Feld kein nach Spiel 11 angepfiffenes Spiel steht.
 * Die Taste im Korrektur-Dialog (@EK-066 Z. 1) ist NICHT Teil dieses Pakets; hier steht nur der Weg, den sie später nutzt.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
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
vi.mock('../../../hooks/useActorRole', () => ({ useActorRole: () => 'leitung' }));
vi.mock('../../../components/ui/Toast/ToastContext', () => ({
  useToast: () => ({ showWarning: vi.fn(), showError: vi.fn(), showInfo: vi.fn() }),
}));

const SPIEL_11 = {
  groupPhaseGameDuration: 12, gamePeriods: 2, halftimeBreak: 1,
  matches: [{ id: HARNESS_MATCH_ID, ...looseVs('teama', 'teamb'), round: 1, field: 1, matchNumber: 11 }],
};
/** Wanduhr: Anpfiff bei 0, Halbzeit bei 6:00, Wiederanpfiff bei 7:00, Ablauf bei 13:00 (Spielzeit 12:00). */
const ABPFIFF = 780_000;
const MINUTE = 60_000;
const zu = (ms: number): void => { vi.setSystemTime(T0 + ms); };
const zustand = (): HTMLElement => screen.getByTestId('scoreboard-state');
const wiederOeffnenTaste = (): HTMLElement | null => screen.queryByTestId('match-reopen-button');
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

/** Spiel 11 bis zum Abpfiff von selbst mit 2:1. */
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

describe('@FU-133 Wieder öffnen nur mit Grund und solange auf dem Feld kein später angepfiffenes Spiel steht', () => {
  it('[App] @FU-133 Z. 1 / @SL-075 Spiel 11 vor 20 Minuten beendet, auf Feld 1 nichts nach ihm angepfiffen (Olli): „Wieder öffnen“ steht da; ohne Grund wird nichts gesendet, mit Grund läuft das Spiel mit 2:1 weiter und der Grund steht im Eintrag', async () => {
    const user = userEvent.setup();
    render(<Harness turnier={SPIEL_11} istLeitung endstandSteht={false} onKorrigieren={vi.fn()} />);
    await vonSelbstBeendetBei21(user);
    zu(ABPFIFF + 20 * MINUTE);
    expect(screen.queryByTestId('match-continue-button')).toBeNull(); // die 30 Sekunden sind lange um
    await waitFor(() => expect(wiederOeffnenTaste()).toHaveTextContent('Wieder öffnen'));
    await user.click(await screen.findByTestId('match-reopen-button'));
    const dialog = await screen.findByTestId('reopen-dialog');
    await user.click(within(dialog).getByTestId('reopen-apply'));
    expect(within(dialog).getByTestId('reopen-reason-error')).toHaveTextContent('Bitte einen Grund aus der Auswahl wählen');
    expect(reopens()).toHaveLength(0);
    await user.selectOptions(within(dialog).getByTestId('reopen-reason'), 'input_error');
    await user.click(within(dialog).getByTestId('reopen-apply'));
    await waitFor(() => expect(zustand()).toHaveTextContent('Live'));
    expect(screen.getByTestId('scoreboard-score')).toHaveTextContent('2:1');
    expect(screen.queryByTestId('reopen-dialog')).toBeNull();
    expect(reopens()).toHaveLength(1);
    expect(reopens()[0].payload).toEqual({ reason: 'input_error' });
    // @FU-133 Z. 1 „läuft Spiel 9 ab der Spielzeit des Abpfiffs weiter“: nach Ablauf stellt die Leitung die Restzeit ein (Vorbelegung 1:00 vor dem Ende des Abschnitts) – 12:00 minus 1:00
    expect(reopens()[0].clockMs).toBe(11 * MINUTE);
  });

  it('[App] @FU-133 „Sonstiges“ braucht einen Freitext; mit ihm steht „other: …“ als Grund im Eintrag', async () => {
    const user = userEvent.setup();
    render(<Harness turnier={SPIEL_11} istLeitung endstandSteht={false} />);
    await vonSelbstBeendetBei21(user);
    zu(ABPFIFF + 20 * MINUTE);
    await user.click(await screen.findByTestId('match-reopen-button'));
    const dialog = await screen.findByTestId('reopen-dialog');
    await user.selectOptions(within(dialog).getByTestId('reopen-reason'), 'other');
    await user.click(within(dialog).getByTestId('reopen-apply'));
    expect(within(dialog).getByTestId('reopen-reason-error')).toHaveTextContent('Bitte den Grund beschreiben');
    expect(reopens()).toHaveLength(0);
    expect(within(dialog).getByTestId('reopen-note')).toHaveAttribute('maxlength', '500');
    expect(within(dialog).getByTestId('reopen-note-grenze')).toHaveTextContent('höchstens 500 Zeichen');
    await user.type(within(dialog).getByTestId('reopen-note'), 'Tor nicht gezählt');
    await user.click(within(dialog).getByTestId('reopen-apply'));
    await waitFor(() => expect(zustand()).toHaveTextContent('Live'));
    expect(reopens()[0].payload).toEqual({ reason: 'other: Tor nicht gezählt' });
  });

  it('[App] @FU-133 „Abbrechen“ schließt den Dialog und sendet nichts, das Spiel bleibt beendet', async () => {
    const user = userEvent.setup();
    render(<Harness turnier={SPIEL_11} istLeitung endstandSteht={false} />);
    await vonSelbstBeendetBei21(user);
    zu(ABPFIFF + 20 * MINUTE);
    await user.click(await screen.findByTestId('match-reopen-button'));
    await user.click(within(await screen.findByTestId('reopen-dialog')).getByTestId('reopen-cancel'));
    await waitFor(() => expect(screen.queryByTestId('reopen-dialog')).toBeNull());
    expect(zustand()).toHaveTextContent('Ende');
    expect(reopens()).toHaveLength(0);
  });

  it('[App] @FU-133 Z. 2 / @SL-075 Spiel 12 auf Feld 1 ist nach Spiel 11 angepfiffen (Olli): „Wieder öffnen“ steht nicht da, „Korrigieren“ bleibt', async () => {
    const user = userEvent.setup();
    render(<Harness turnier={SPIEL_11} istLeitung endstandSteht={false} folgespielAmFeld onKorrigieren={vi.fn()} />);
    await vonSelbstBeendetBei21(user);
    zu(ABPFIFF + 20 * MINUTE);
    expect(wiederOeffnenTaste()).toBeNull();
    // @FU-133 Z. 2 „… und nennt den Grund“: die Leitung liest, warum die Taste fehlt, und dass „Korrigieren“ bleibt
    expect(screen.getByTestId('match-reopen-gesperrt-hinweis')).toHaveTextContent('Auf Feld 1 ist nach diesem Spiel schon ein anderes Spiel angepfiffen – „Wieder öffnen“ geht nicht mehr, „Korrigieren“ bleibt möglich');
    expect(screen.getByTestId('match-correct-button')).toBeInTheDocument();
    expect(reopens()).toHaveLength(0);
  });

  it('Gegenprobe [App] @FU-133 Z. 1 ohne späteres Spiel auf dem Feld: „Wieder öffnen“ steht da und kein Hinweis auf eine Sperre; Tom (Helfer) bekommt den Hinweis der Leitung nie', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<Harness turnier={SPIEL_11} istLeitung endstandSteht={false} onKorrigieren={vi.fn()} />);
    await vonSelbstBeendetBei21(user);
    zu(ABPFIFF + 20 * MINUTE);
    await waitFor(() => expect(wiederOeffnenTaste()).not.toBeNull());
    expect(screen.queryByTestId('match-reopen-gesperrt-hinweis')).toBeNull();
    rerender(<Harness turnier={SPIEL_11} endstandSteht={false} folgespielAmFeld />);
    await waitFor(() => expect(screen.getByTestId('bar-finished')).toBeInTheDocument());
    expect(screen.queryByTestId('match-reopen-gesperrt-hinweis')).toBeNull();
  });

  it('[App] @FU-133 Z. 4 Tom (Helfer) sieht „Wieder öffnen“ nie, auch wenn auf dem Feld nichts angepfiffen ist', async () => {
    const user = userEvent.setup();
    render(<Harness turnier={SPIEL_11} endstandSteht={false} />);
    await vonSelbstBeendetBei21(user);
    zu(ABPFIFF + 20 * MINUTE);
    expect(wiederOeffnenTaste()).toBeNull();
  });

  it('Gegenprobe @SL-075 innerhalb der 30 Sekunden steht „Spiel fortsetzen“ da und „Wieder öffnen“ nicht zusätzlich', async () => {
    const user = userEvent.setup();
    render(<Harness turnier={SPIEL_11} istLeitung endstandSteht />);
    await vonSelbstBeendetBei21(user);
    zu(ABPFIFF + 10_000);
    expect(screen.getByTestId('match-continue-button')).toHaveTextContent('Spiel fortsetzen');
    expect(wiederOeffnenTaste()).toBeNull();
  });

  it('[App] @EK-061 / @EK-066 die 30 Sekunden sind um oder eine Korrektur hat das Fenster beendet (`endstandSteht` fällt): „Spiel fortsetzen“ ist weg, „Wieder öffnen“ steht für die Leitung da', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<Harness turnier={SPIEL_11} istLeitung endstandSteht />);
    await vonSelbstBeendetBei21(user);
    zu(ABPFIFF + 10_000);
    expect(wiederOeffnenTaste()).toBeNull();
    rerender(<Harness turnier={SPIEL_11} istLeitung endstandSteht={false} />);
    await waitFor(() => expect(wiederOeffnenTaste()).not.toBeNull());
    expect(screen.queryByTestId('match-continue-button')).toBeNull();
  });
});
