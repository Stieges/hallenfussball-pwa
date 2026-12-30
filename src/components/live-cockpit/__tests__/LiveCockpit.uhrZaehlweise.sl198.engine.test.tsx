/**
 * LiveCockpit: die große Uhr folgt der eingestellten Zählrichtung (@SL-198, Befund C-COCKPIT-UHR-OHNE-ZAEHLWEISE).
 * Echte Engine (fake-indexeddb), echte Verdrahtung über den Harness; gemockt nur Ton, Sync, Rolle und Toast. Zeit über `Date`.
 * Testwerte wörtlich aus @SL-198: 9 Minuten; „als Restzeit“ 5:20 → 5:30, „aufwärts als gespielte Zeit“ 3:40 → 3:50.
 * Zweite Halbzeit, abgelaufen, angehalten, ohne Einstellung und Umstellen im laufenden Spiel.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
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

const NEUN_MINUTEN = { groupPhaseGameDuration: 9, gamePeriods: 1, halftimeBreak: 0 };
const ZWEI_HALBZEITEN = { groupPhaseGameDuration: 18, gamePeriods: 2, halftimeBreak: 1 };
const VORWAERTS = { timerDirection: 'elapsed' as const };
const RUECKWAERTS = { timerDirection: 'countdown' as const };
const zu = (ms: number): void => { vi.setSystemTime(T0 + ms); };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  zu(0);
  vi.stubGlobal('requestAnimationFrame', () => 0);
  vi.stubGlobal('cancelAnimationFrame', () => undefined);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const uhr = (): HTMLElement => screen.getByTestId('scoreboard-clock-rest');
const label = (): HTMLElement => screen.getByTestId('scoreboard-clock-label');
const darunter = (): HTMLElement | null => screen.queryByTestId('scoreboard-clock-sub');
const kopf = (): HTMLElement => screen.getByTestId('scoreboard-kopf-text');
const zustand = (): HTMLElement => screen.getByTestId('scoreboard-state');

async function live(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  await anpfiff(user);
  await waitFor(() => expect(zustand()).toHaveTextContent('Live'));
}

async function zeitDialog(user: ReturnType<typeof userEvent.setup>): Promise<HTMLElement> {
  await user.click(screen.getByTestId('cockpit-more-button'));
  await user.click(screen.getByTestId('mehr-uhr-korrigieren'));
  return screen.findByRole('dialog', { name: /Spielzeit|Zeit/i });
}

/** Uhr → Dialog → „10 Sekunden mehr“ → „Übernehmen“ → Uhr, mit den Zahlen der Beispielzeile. */
async function beispielzeile(user: ReturnType<typeof userEvent.setup>, anzeige: string, danach: string): Promise<void> {
  await waitFor(() => expect(uhr()).toHaveTextContent(anzeige));
  const dialog = await zeitDialog(user);
  const wert = (): HTMLElement => within(dialog).getByTestId('time-adjust-stepper');
  expect(wert()).toHaveTextContent(anzeige);
  await user.click(within(dialog).getByRole('button', { name: '10 Sekunden mehr' }));
  expect(wert()).toHaveTextContent(danach);
  await user.click(within(dialog).getByRole('button', { name: 'Übernehmen' }));
  await waitFor(() => expect(uhr()).toHaveTextContent(danach));
}

describe('@SL-198 Die Uhr zeigt dieselbe Zeit wie der Dialog und ändert sich in derselben Richtung', () => {
  it('„aufwärts als gespielte Zeit“: Uhr 3:40 → Dialog 3:40 → „10 Sekunden mehr“ → 3:50 → „Übernehmen“ → Uhr 3:50', async () => {
    const user = userEvent.setup();
    render(<Harness turnier={NEUN_MINUTEN} einstellungen={VORWAERTS} zeitKorrektur />);
    await live(user);
    zu(220_000); // gespielt 3:40
    await beispielzeile(user, '3:40', '3:50');
    expect(label()).toHaveTextContent('Gespielt');
    expect(darunter()).toHaveTextContent('Restzeit 5:10');
  });

  it('„als Restzeit (Countdown)“: Uhr 5:20 → Dialog 5:20 → „10 Sekunden mehr“ → 5:30 → Uhr 5:30', async () => {
    const user = userEvent.setup();
    render(<Harness turnier={NEUN_MINUTEN} einstellungen={RUECKWAERTS} zeitKorrektur />);
    await live(user);
    zu(220_000);
    await beispielzeile(user, '5:20', '5:30');
    expect(label()).toHaveTextContent('Restzeit');
    expect(kopf()).toHaveTextContent('Gespielt 3:30');
  });

  it('zweite Halbzeit: die Uhr zählt die gespielte Zeit des Abschnitts, nicht die des ganzen Spiels', async () => {
    const user = userEvent.setup();
    render(<Harness turnier={ZWEI_HALBZEITEN} einstellungen={VORWAERTS} zeitKorrektur />);
    await live(user);
    zu(540_000); // erste Halbzeit vorbei
    await waitFor(() => expect(zustand()).toHaveTextContent('Halbzeit'));
    zu(600_000);
    await user.click(screen.getByTestId('match-wiederanpfiff-button'));
    await waitFor(() => expect(zustand()).toHaveTextContent('Live'));
    zu(820_000); // 3:40 im zweiten Abschnitt
    await beispielzeile(user, '3:40', '3:50');
  });

  it('angehalten: die Uhr zeigt weiter die gespielte Zeit, Beschriftung „angehalten seit …“, darunter die Restzeit', async () => {
    const user = userEvent.setup();
    render(<Harness turnier={NEUN_MINUTEN} einstellungen={VORWAERTS} zeitKorrektur />);
    await live(user);
    zu(220_000);
    await waitFor(() => expect(uhr()).toHaveTextContent('3:40'));
    await user.click(screen.getByTestId('match-pause-button'));
    await waitFor(() => expect(label()).toHaveTextContent(/angehalten seit \d+:\d{2}/));
    expect(uhr()).toHaveTextContent('3:40');
    expect(darunter()).toHaveTextContent('Restzeit 5:20');
  });

  it('abgelaufen: „Zeit abgelaufen“, die große Zahl ist die volle Abschnittszeit, der Dialog zeigt dieselbe', async () => {
    const user = userEvent.setup();
    render(<Harness turnier={NEUN_MINUTEN} einstellungen={VORWAERTS} zeitKorrektur />);
    await live(user);
    zu(530_000);
    await waitFor(() => expect(uhr()).toHaveTextContent('8:50'));
    await user.click(screen.getByTestId('match-pause-button')); // angehalten: kein automatisches Ende
    const dialog = await zeitDialog(user);
    await user.click(within(dialog).getByRole('button', { name: '10 Sekunden mehr' }));
    await user.click(within(dialog).getByRole('button', { name: 'Übernehmen' }));

    await waitFor(() => expect(label()).toHaveTextContent('Zeit abgelaufen'));
    expect(uhr()).toHaveTextContent('9:00');
    const nochmal = await zeitDialog(user);
    expect(within(nochmal).getByTestId('time-adjust-stepper')).toHaveTextContent('9:00');
  });

  it('Gegenbeispiel ohne Einstellung: Restzeit wie bisher, die gespielte Zeit steht in der Kopfzeile', async () => {
    const user = userEvent.setup();
    render(<Harness turnier={NEUN_MINUTEN} />);
    await live(user);
    zu(220_000);
    await waitFor(() => expect(uhr()).toHaveTextContent('5:20'));
    expect(label()).toHaveTextContent('Restzeit');
    expect(kopf()).toHaveTextContent('Gespielt 3:40');
    expect(darunter()).toBeNull();
  });

  it('„vorwärts“: die gespielte Zeit steht nur einmal da (nicht zusätzlich in der Kopfzeile)', async () => {
    const user = userEvent.setup();
    render(<Harness turnier={NEUN_MINUTEN} einstellungen={VORWAERTS} />);
    await live(user);
    zu(220_000);
    await waitFor(() => expect(uhr()).toHaveTextContent('3:40'));
    expect(kopf()).not.toHaveTextContent('Gespielt');
    expect(screen.getByTestId('scoreboard')).not.toHaveTextContent(/3:40.*3:40/);
  });

  it('Umstellen im laufenden Spiel wirkt sofort, hin und zurück', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<Harness turnier={NEUN_MINUTEN} einstellungen={RUECKWAERTS} />);
    await live(user);
    zu(220_000);
    await waitFor(() => expect(uhr()).toHaveTextContent('5:20'));
    rerender(<Harness turnier={NEUN_MINUTEN} einstellungen={VORWAERTS} />);
    expect(uhr()).toHaveTextContent('3:40');
    expect(label()).toHaveTextContent('Gespielt');
    rerender(<Harness turnier={NEUN_MINUTEN} einstellungen={RUECKWAERTS} />);
    expect(uhr()).toHaveTextContent('5:20');
    expect(label()).toHaveTextContent('Restzeit');
  });
});
