/**
 * LiveCockpit – angehaltene Uhr mit echter Engine (PR-06): gestrichelter Rahmen um Stand und Uhr und „angehalten seit …“ bei Pause im laufenden
 * Abschnitt; „Weiter“ ist die Haupttaste und löscht Rahmen und Hinweis; Ansage „Uhr angehalten“ für Bildschirmleser. Echte Engine (fake-indexeddb),
 * gemockt nur Ton, Sync-Anzeige, Rolle. Datum über `vi.setSystemTime`, Zeitgeber der Seite echt (der Takt der Zeile ist 250 ms).
 * Tests aus dem Gherkin (docs/anforderungen/2026-11-30_arbeitsplatz-laufendes-spiel.md): @AP-018, @AP-019, @AP-022, @AP-023 (Zeile „Uhr angehalten“).
 * Das zweite Gerät (@AP-020) deckt `tests/e2e/cloud/uhr-angehalten.cloud.spec.ts` ab, die Rechnung `model/__tests__/angehaltenSeit.test.ts`.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { initRealDeI18n } from '../../../test/realDeI18n';
import { Harness } from './engineHarness';
import { anpfiff } from './engineHarnessSupport';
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

type Nutzer = ReturnType<typeof userEvent.setup>;
const ZWEI_ABSCHNITTE = { groupPhaseGameDuration: 12, gamePeriods: 2, halftimeBreak: 1 };
const GERAETE: [string, number][] = [['Laptop 1280 px', 1280], ['Handy 390 px', 390]];
const zu = (ms: number): void => { vi.setSystemTime(T0 + ms); };
const breite = (px: number): void => { Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: px }); };
const tafel = (): HTMLElement => screen.getByTestId('scoreboard');
const rahmen = (): HTMLElement => screen.getByTestId('scoreboard-rahmen');
const zeile = (): HTMLElement => screen.getByTestId('scoreboard-clock-label');
const zustand = (): HTMLElement => screen.getByTestId('scoreboard-state');

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  zu(0);
  vi.stubGlobal('requestAnimationFrame', () => 0);
  vi.stubGlobal('cancelAnimationFrame', () => undefined);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  breite(1280);
});

/** Spiel läuft, bei 3:12 Spielzeit hält Olli die Uhr an. */
async function anhalten(user: Nutzer): Promise<void> {
  await anpfiff(user);
  await waitFor(() => expect(zustand()).toHaveTextContent('Live'));
  zu(192_000);
  await user.click(screen.getByTestId('match-pause-button'));
  await waitFor(() => expect(tafel()).toHaveAttribute('data-zustand', 'angehalten'));
}

describe.each(GERAETE)('Angehaltene Uhr am %s', (_name, px) => {
  beforeEach(() => { breite(px); });

  it('@AP-018 die Uhr steht bei 3:12: gestrichelter Rahmen um Stand und Uhr, daneben „angehalten seit 0:23“, und die Sekunden zählen mit', async () => {
    const user = userEvent.setup();
    render(<Harness turnier={ZWEI_ABSCHNITTE} />); await anhalten(user);
    expect(rahmen()).toContainElement(screen.getByTestId('scoreboard-clock'));
    expect(rahmen()).toContainElement(screen.getByTestId('scoreboard-box-links'));
    expect(rahmen()).toContainElement(screen.getByTestId('scoreboard-box-rechts'));
    // die Uhr steht bei 3:12 gespielter Zeit: Restzeit im 6-Minuten-Abschnitt 2:48
    expect(screen.getByTestId('scoreboard-clock-rest')).toHaveTextContent('2:48');
    zu(192_000 + 23_000);
    await waitFor(() => expect(zeile()).toHaveTextContent('angehalten seit 0:23'));
    zu(192_000 + 24_000);
    await waitFor(() => expect(zeile()).toHaveTextContent('angehalten seit 0:24'));
    expect(screen.getByTestId('scoreboard-clock-rest')).toHaveTextContent('2:48');
  });

  it('@AP-018 „Weiter“ ist die hervorgehobene Taste (Haupttaste) bei angehaltener Uhr', async () => {
    const user = userEvent.setup();
    render(<Harness turnier={ZWEI_ABSCHNITTE} />); await anhalten(user);
    const weiter = screen.getByTestId('match-resume-button');
    expect(weiter).toHaveAttribute('data-rolle', 'haupt');
    expect(weiter).toHaveTextContent('Weiter');
  });

  it('@AP-022 mit „Weiter“ läuft die Uhr, der Rahmen ist weg, und „angehalten seit …“ steht nicht mehr da', async () => {
    const user = userEvent.setup();
    render(<Harness turnier={ZWEI_ABSCHNITTE} />); await anhalten(user);
    zu(192_000 + 23_000);
    await waitFor(() => expect(zeile()).toHaveTextContent('angehalten seit 0:23'));
    await user.click(screen.getByTestId('match-resume-button'));
    await waitFor(() => expect(tafel()).toHaveAttribute('data-zustand', 'normal'));
    expect(screen.getByTestId('scoreboard-clock')).toHaveAttribute('data-steht', 'false');
    expect(screen.queryByText(/angehalten seit/)).toBeNull();
    expect(screen.getByTestId('match-pause-button')).toBeInTheDocument();
  });

  it('@AP-023 die Ansage „Uhr angehalten“ steht im Statusbereich, sobald die Uhr angehalten wird (vorher leer, nach „Weiter“ wieder leer)', async () => {
    const user = userEvent.setup();
    render(<Harness turnier={ZWEI_ABSCHNITTE} />);
    await anpfiff(user);
    await waitFor(() => expect(zustand()).toHaveTextContent('Live'));
    const ansage = screen.getByTestId('scoreboard-ansage');
    expect(ansage).toBeEmptyDOMElement();
    zu(192_000);
    await user.click(screen.getByTestId('match-pause-button'));
    await waitFor(() => expect(screen.getByTestId('scoreboard-ansage')).toHaveTextContent('Uhr angehalten'));
    expect(screen.getByTestId('scoreboard-ansage')).toHaveAttribute('role', 'status');
    await user.click(screen.getByTestId('match-resume-button'));
    await waitFor(() => expect(screen.getByTestId('scoreboard-ansage')).toBeEmptyDOMElement());
  });
});

describe('@AP-019 Den Rahmen gibt es nur bei einer Pause im laufenden Abschnitt', () => {
  it('@AP-019 pausiert, im laufenden Abschnitt: steht der Rahmen', async () => {
    const user = userEvent.setup();
    render(<Harness turnier={ZWEI_ABSCHNITTE} />); await anhalten(user);
    expect(tafel()).toHaveAttribute('data-zustand', 'angehalten');
  });

  it('@AP-019 in der Halbzeitpause: steht kein Rahmen', async () => {
    const user = userEvent.setup();
    render(<Harness turnier={ZWEI_ABSCHNITTE} />);
    await anpfiff(user);
    await waitFor(() => expect(zustand()).toHaveTextContent('Live'));
    zu(360_000);
    await waitFor(() => expect(zustand()).toHaveTextContent('Halbzeit'));
    expect(tafel()).toHaveAttribute('data-zustand', 'normal');
    expect(screen.queryByText(/angehalten seit/)).toBeNull();
  });

  it('@AP-019 noch nicht angepfiffen: steht kein Rahmen', async () => {
    render(<Harness turnier={ZWEI_ABSCHNITTE} />);
    await screen.findByTestId('match-start-button');
    expect(screen.queryByTestId('scoreboard')?.getAttribute('data-zustand') ?? 'normal').toBe('normal');
    expect(screen.queryByText(/angehalten seit/)).toBeNull();
  });

  it('@AP-019 beendet: steht kein Rahmen', async () => {
    const user = userEvent.setup();
    render(<Harness turnier={ZWEI_ABSCHNITTE} />);
    await anpfiff(user);
    await waitFor(() => expect(zustand()).toHaveTextContent('Live'));
    zu(720_000);
    await waitFor(() => expect(zustand()).toHaveTextContent('Halbzeit'));
    zu(780_000);
    await user.click(await screen.findByTestId('match-wiederanpfiff-button'));
    await waitFor(() => expect(zustand()).toHaveTextContent('Live'));
    zu(780_000 + 360_000);
    await waitFor(() => expect(zustand()).toHaveTextContent('Ende'));
    expect(screen.queryByTestId('scoreboard')?.getAttribute('data-zustand') ?? 'normal').toBe('normal');
    expect(screen.queryByText(/angehalten seit/)).toBeNull();
  });
});
