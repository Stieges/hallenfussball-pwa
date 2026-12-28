/**
 * LiveCockpit – „Spiel fortsetzen“ nach einem Abpfiff von Hand (Fortsetzen PR-6, Befund C-FORTSETZEN-NACH-HANDABPFIFF-FEHLT) mit echter Engine.
 * Anforderung: @AP-015 Z. 1, 2, 4 (`2026-11-30_arbeitsplatz-laufendes-spiel.md`), @AP-045 (Hinweis „Halle informieren“), @SL-074 („mehrfach“), @SL-268 Z. 1 (Abbruch von Hand).
 * Gerüst wie LiveCockpit.fortsetzen.engine.test.tsx: Spiel 11, 2 × 6 Minuten; Tore bei 1:00, 2:00, 2:30 (2:1), bei Spielzeit 3:00 von Hand abgepfiffen.
 * Ebene `[App]`. Der Hallenton (@HT-008) und der Server (@SL-147, @SL-146) haben eigene Tests.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { initRealDeI18n } from '../../../test/realDeI18n';
import { looseVs } from '../../../test/matchSlotFixtures';
import { vergesseWiederOffen } from '../model/wiederOffenMerker';
import { Harness } from './engineHarness';
import { HARNESS_MATCH_ID, anpfiff, eintraegeImLog, halte, warteSperre } from './engineHarnessSupport';
import { T0 } from './enginePhaseFixture';

vi.unmock('i18next');
vi.unmock('react-i18next');
await initRealDeI18n();

const abpfiffTon = vi.hoisted(() => vi.fn());
const lautsprecherAmFeld = vi.hoisted(() => ({ eingetragen: true }));
const netz = vi.hoisted(() => ({ status: 'synced' }));
vi.mock('../../../hooks/useMatchSound', () => ({
  useMatchSound: () => ({ play: abpfiffTon, stop: vi.fn(), testPlay: vi.fn(), activate: vi.fn(), isPlaying: false, isLoading: false, isReady: true, isActivated: true, error: null }),
}));
vi.mock('../../../hooks/useSyncStatus', () => ({
  useSyncStatus: () => ({
    status: netz.status, isSyncing: false, pendingChanges: 0, failedChanges: 0, failedMutations: [],
    syncTournament: vi.fn(), retryFailedMutation: vi.fn(), discardFailedMutation: vi.fn(), isCloudSyncAvailable: false,
  }),
}));
vi.mock('../../../hooks/useActorRole', () => ({ useActorRole: () => 'helper' }));
vi.mock('../../../components/ui/Toast/ToastContext', () => ({
  useToast: () => ({ showWarning: vi.fn(), showError: vi.fn(), showInfo: vi.fn() }),
}));
// Der Stand der Hallen-Lautsprecher (Server): Feld 1 mit oder ohne eingetragenen Lautsprecher
vi.mock('../../../features/hallenton/useHallStatus', () => ({
  useHallStatus: () => ({
    stand: 'aktuell', antwort: null, lautsprecherBekannt: true, letzteSprecher: [],
    felder: lautsprecherAmFeld.eingetragen ? { 1: { art: 'bereit', pruefen: false } } : {},
    testtonAnfordern: vi.fn(), gehoert: vi.fn(),
  }),
}));

const SPIEL_11 = {
  groupPhaseGameDuration: 12, gamePeriods: 2, halftimeBreak: 1,
  matches: [{ id: HARNESS_MATCH_ID, ...looseVs('teama', 'teamb'), round: 1, field: 1, matchNumber: 11 }],
};
/** Abpfiff von Hand bei Spielzeit 3:00 (Wanduhr 180 s). */
const ABPFIFF_HAND = 180_000;
const zu = (ms: number): void => { vi.setSystemTime(T0 + ms); };
const zustand = (): HTMLElement => screen.getByTestId('scoreboard-state');
const taste = (): HTMLElement | null => screen.queryByTestId('match-continue-button');
const reopens = () => eintraegeImLog().filter((e) => e.type === 'REOPEN');
const spielzeit = (): HTMLElement => screen.queryByTestId('scoreboard-kopf-text') ?? screen.getByTestId('scoreboard-clock-sub');

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  zu(0);
  vergesseWiederOffen();
  abpfiffTon.mockClear();
  lautsprecherAmFeld.eingetragen = true;
  netz.status = 'synced';
  vi.stubGlobal('requestAnimationFrame', () => 0);
  vi.stubGlobal('cancelAnimationFrame', () => undefined);
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

async function tor(user: ReturnType<typeof userEvent.setup>, seite: 'home' | 'away', stand: string): Promise<void> {
  await user.click(await screen.findByTestId(`goal-button-${seite}`));
  await warteSperre();
  await user.keyboard('{Escape}');
  await waitFor(() => expect(screen.getByTestId('scoreboard-score')).toHaveTextContent(stand));
}

/** Spiel 11 mit 2:1 (Tore bei 1:00, 2:00, 2:30), bei Spielzeit 3:00 von Hand abgepfiffen (gedrückt halten, „Beenden“). */
async function vonHandBeendetBei21(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  await anpfiff(user);
  await waitFor(() => expect(zustand()).toHaveTextContent('Live'));
  zu(60_000); await tor(user, 'home', '1:0');
  zu(120_000); await tor(user, 'away', '1:1');
  zu(150_000); await tor(user, 'home', '2:1');
  zu(ABPFIFF_HAND);
  await halte(screen.getByTestId('match-finish-button'));
  await user.click(await screen.findByRole('button', { name: 'Beenden' }));
  await waitFor(() => expect(zustand()).toHaveTextContent('Ende'));
}

async function oeffneDialog(user: ReturnType<typeof userEvent.setup>): Promise<HTMLElement> {
  await user.click(screen.getByTestId('match-continue-button'));
  return screen.findByTestId('resume-finished-dialog');
}

describe('@AP-015 Z. 1 Nach einem Abpfiff von Hand läuft das Spiel mit der Restzeit von vorher weiter', () => {
  it('[App] @AP-015 Z. 1 Spiel 11 von Hand bei 3:00 abgepfiffen, 20 Sekunden danach: „Spiel fortsetzen“ steht, der Dialog hat keinen Regler, „Fortsetzen“ lässt Spiel 11 bei 3:00 weiterlaufen, Stand 2:1, kein zweiter Abpfiff-Ton', async () => {
    const user = userEvent.setup();
    render(<Harness turnier={SPIEL_11} />);
    await vonHandBeendetBei21(user);
    const toeneVorher = abpfiffTon.mock.calls.length;
    zu(ABPFIFF_HAND + 20_000);
    await waitFor(() => expect(taste()).not.toBeNull());
    const dialog = await oeffneDialog(user);
    expect(within(dialog).queryByTestId('resume-rest-stepper')).toBeNull();
    expect(within(dialog).getByTestId('resume-ohne-regler')).toHaveTextContent('Das Spiel läuft mit der Restzeit von vorher weiter: 3:00'); // Abschnitt zu 6:00, 3:00 gespielt
    await user.click(within(dialog).getByTestId('resume-apply'));
    await waitFor(() => expect(zustand()).toHaveTextContent('Live'));
    expect(screen.getByTestId('scoreboard-score')).toHaveTextContent('2:1');
    expect(spielzeit()).toHaveTextContent('3:00');
    expect(reopens()).toHaveLength(1);
    expect(reopens()[0].clockMs).toBe(180_000);
    expect(abpfiffTon.mock.calls.length).toBe(toeneVorher); // beim Fortsetzen erklingt kein zweiter Abpfiff-Ton
  });

  it('[App] Zusatz zu @AP-015 Z. 1 Spiel 11 0,4 Sekunden nach 3:00 von Hand abgepfiffen: Dialog und Uhr zeigen dieselbe Restzeit 3:00 (aufgerundet)', async () => {
    const user = userEvent.setup();
    render(<Harness turnier={SPIEL_11} />);
    await anpfiff(user);
    await waitFor(() => expect(zustand()).toHaveTextContent('Live'));
    zu(ABPFIFF_HAND + 400);
    await halte(screen.getByTestId('match-finish-button'));
    await user.click(await screen.findByRole('button', { name: 'Beenden' }));
    await waitFor(() => expect(zustand()).toHaveTextContent('Ende'));
    zu(ABPFIFF_HAND + 20_400);
    const dialog = await oeffneDialog(user);
    expect(within(dialog).getByTestId('resume-ohne-regler')).toHaveTextContent('Restzeit von vorher weiter: 3:00');
    await user.click(within(dialog).getByTestId('resume-apply'));
    await waitFor(() => expect(zustand()).toHaveTextContent('Live'));
    expect(spielzeit()).toHaveTextContent('3:00');
  });

  it('[App] @AP-015 Z. 4 Spiel 11 von Hand abgepfiffen, 20 Sekunden danach, das Gerät steuert das Feld und wird von einem Helfer bedient: „Spiel fortsetzen“ steht und wirkt', async () => {
    const user = userEvent.setup();
    render(<Harness turnier={SPIEL_11} />); // Rolle der Prüfung: Helfer (useActorRole), kannSteuern: das Gerät steuert das Feld
    await vonHandBeendetBei21(user);
    zu(ABPFIFF_HAND + 20_000);
    const dialog = await oeffneDialog(user);
    await user.click(within(dialog).getByTestId('resume-apply'));
    await waitFor(() => expect(zustand()).toHaveTextContent('Live'));
    expect(reopens()[0].actor).toBe('helper');
  });

  it('[App] @SL-074 Zusatz „mehrfach“ Tom setzt das von Hand abgepfiffene Spiel fort und pfeift es erneut von Hand ab: „Spiel fortsetzen“ steht wieder', async () => {
    const user = userEvent.setup();
    render(<Harness turnier={SPIEL_11} />);
    await vonHandBeendetBei21(user);
    zu(ABPFIFF_HAND + 10_000);
    await user.click(within(await oeffneDialog(user)).getByTestId('resume-apply'));
    await waitFor(() => expect(zustand()).toHaveTextContent('Live'));
    zu(ABPFIFF_HAND + 70_000);
    await halte(screen.getByTestId('match-finish-button'));
    await user.click(await screen.findByRole('button', { name: 'Beenden' }));
    await waitFor(() => expect(zustand()).toHaveTextContent('Ende'));
    zu(ABPFIFF_HAND + 80_000);
    await waitFor(() => expect(taste()).not.toBeNull());
  });
});

describe('@AP-015 Z. 2 Nach dem Ablauf der Spielzeit stellt Tom die Restzeit ein', () => {
  it('[App] @AP-015 Z. 2 Spiel 11 durch Zeitablauf beendet, 20 Sekunden danach: der Dialog behält den Regler für die Restzeit', async () => {
    const user = userEvent.setup();
    render(<Harness turnier={{ ...SPIEL_11, groupPhaseGameDuration: 6, gamePeriods: 1 }} />);
    await anpfiff(user);
    await waitFor(() => expect(zustand()).toHaveTextContent('Live'));
    zu(360_000);
    await waitFor(() => expect(zustand()).toHaveTextContent('Ende'));
    zu(380_000);
    const dialog = await oeffneDialog(user);
    expect(within(dialog).getByTestId('resume-rest-stepper')).toBeInTheDocument();
    expect(within(dialog).queryByTestId('resume-ohne-regler')).toBeNull();
  });
});

describe('@SL-268 Ein von Hand abgebrochenes Spiel lässt sich innerhalb der 30 Sekunden fortsetzen', () => {
  it('[App] @SL-268 Z. 1 / @AP-015 Z. 13 Abbruch wegen einer Verletzung von Hand abgepfiffen, 15 Sekunden danach, Toms Gerät steuert Feld 1: „Spiel fortsetzen“ steht, Spiel 11 läuft nach „Fortsetzen“ weiter (die Taste wie nach jedem Ende)', async () => {
    const user = userEvent.setup();
    render(<Harness turnier={SPIEL_11} />);
    await vonHandBeendetBei21(user);
    zu(ABPFIFF_HAND + 15_000);
    await user.click(within(await oeffneDialog(user)).getByTestId('resume-apply'));
    await waitFor(() => expect(zustand()).toHaveTextContent('Live'));
  });

  it('[App] @SL-268 Z. 2 Abbruch von Hand abgepfiffen, 45 Sekunden danach: „Spiel fortsetzen“ steht nicht mehr', async () => {
    const user = userEvent.setup();
    render(<Harness turnier={SPIEL_11} />);
    await vonHandBeendetBei21(user);
    zu(ABPFIFF_HAND + 45_000);
    await waitFor(() => expect(taste()).toBeNull());
  });

  it('[App] @SL-268 Z. 3 Abbruch von Hand abgepfiffen, 15 Sekunden danach, Tom als Helfer ohne Steuerrecht: das Cockpit bietet „Spiel fortsetzen“ nicht an, sondern den Weg über die Turnierleitung', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<Harness turnier={SPIEL_11} />);
    await vonHandBeendetBei21(user);
    rerender(<Harness turnier={SPIEL_11} kannSteuern={false} />);
    zu(ABPFIFF_HAND + 15_000);
    await waitFor(() => expect(screen.getByTestId('bar-finished')).toHaveTextContent('Korrektur über die Turnierleitung'));
    expect(taste()).toBeNull();
  });
});

describe('@AP-045 Nach „Spiel fortsetzen“ steht kurz „Spiel wieder offen – Halle informieren“', () => {
  it('[App] @AP-045 Für Feld 1 ist ein Hallen-Lautsprecher eingetragen: nach dem angenommenen „Spiel fortsetzen“ steht der Hinweis „Spiel wieder offen – Halle informieren“ (die 10 Sekunden: Hauptfall im Hook-Test `useWiederOffenHinweis`)', async () => {
    const user = userEvent.setup();
    render(<Harness turnier={SPIEL_11} />);
    await vonHandBeendetBei21(user);
    expect(screen.queryByTestId('match-reopened-hint')).toBeNull();
    zu(ABPFIFF_HAND + 20_000);
    await user.click(within(await oeffneDialog(user)).getByTestId('resume-apply'));
    expect(await screen.findByTestId('match-reopened-hint')).toHaveTextContent('Spiel wieder offen – Halle informieren');
    zu(ABPFIFF_HAND + 20_000 + 9_000);
    expect(screen.getByTestId('match-reopened-hint')).toBeInTheDocument();
  });

  it('[App] @AP-045 Aber ohne eingetragenen Hallen-Lautsprecher erscheint der Hinweis nicht', async () => {
    lautsprecherAmFeld.eingetragen = false;
    const user = userEvent.setup();
    render(<Harness turnier={SPIEL_11} />);
    await vonHandBeendetBei21(user);
    zu(ABPFIFF_HAND + 20_000);
    await user.click(within(await oeffneDialog(user)).getByTestId('resume-apply'));
    await waitFor(() => expect(zustand()).toHaveTextContent('Live'));
    expect(screen.queryByTestId('match-reopened-hint')).toBeNull();
  });
});

describe('@SL-147 Schlusszeile: „Spiel fortsetzen“ ohne Netz', () => {
  /** Ohne Netz (die Datenbank antwortet nie): 20 Sekunden nach dem Abpfiff „Fortsetzen“; der Eintrag wartet auf dem Gerät. */
  async function ohneNetzFortgesetzt(): Promise<void> {
    const user = userEvent.setup();
    render(<Harness turnier={SPIEL_11} />);
    await vonHandBeendetBei21(user);
    netz.status = 'offline';
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    zu(ABPFIFF_HAND + 20_000);
    await user.click(within(await oeffneDialog(user)).getByTestId('resume-apply'));
    await waitFor(() => expect(reopens()).toHaveLength(1));
    await waitFor(() => expect(screen.queryByTestId('resume-finished-dialog')).toBeNull());
  }

  // Wächter für die beiden `it.fails` darunter: derselbe Ablauf muss durchlaufen, sonst wären sie aus dem falschen Grund „erfüllt“.
  it('[App] @SL-147 Ausgangslage ohne Netz: das Fortsetzen ist gewählt und wartet als genau ein Eintrag auf dem Gerät', async () => {
    await ohneNetzFortgesetzt();
    expect(reopens()).toHaveLength(1);
  });

  // Befund-Vorschlag C-FORTSETZEN-OHNE-NETZ-KEIN-PRUEFHINWEIS
  it.fails('[App] @SL-147 ohne Netz zeigt das Gerät bis zur Antwort der Datenbank „wartet auf Prüfung“', async () => {
    await ohneNetzFortgesetzt();
    expect(await screen.findByText(/wartet auf Prüfung/i)).toBeInTheDocument();
  });

  // Befund-Vorschlag C-FORTSETZEN-OHNE-NETZ-UHR-LAEUFT
  it.fails('[App] @SL-147 ohne Netz gilt die Uhr von Spiel 11 nicht als fortgesetzt (kein „Live“, solange die Datenbank nicht bestätigt hat)', async () => {
    await ohneNetzFortgesetzt();
    await expect(waitFor(() => expect(zustand()).toHaveTextContent('Live'))).rejects.toThrow();
  });
});
