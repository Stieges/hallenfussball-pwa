/**
 * LiveCockpit – „Spiel fortsetzen“ mit Namen, Restfrist und Zeile über dem nächsten Spiel (Plan Spiel fortsetzen, PR-4; Entscheidungen A, B, C).
 * Anforderung `docs/anforderungen/2026-10-02_spiel-leiten.md`: @SL-265, @SL-269, @SL-270, @SL-272, @SL-152, @SL-162; Fenster und Regel D: @SL-271, @AP-015 (Record Arbeitsplatz, Laufendes Spiel).
 * Gerüst wie LiveCockpit.fortsetzen.engine.test.tsx (Spiel 11, 2 × 6 Minuten, von selbst bei 2:1 beendet; echte Engine). Mit `zeigeFolgespiel` zeigt das Cockpit
 * „Spiel 12“, nachdem Tom „Nächstes Spiel“ getippt hat; Spiel 11 bleibt über die echte Regel (`fortsetzbaresSpielOf`) erreichbar.
 * Ebene `[App]`. Zeilen mit „von Hand abgepfiffen“ (@SL-265 Z. 1–3, @SL-269 Z. 2–3) laufen mit echtem Abpfiff von Hand; seit Fortsetzen PR-6 bietet das Gerät Taste und Zeile
 * auch dann an (Befund C-FORTSETZEN-NACH-HANDABPFIFF-FEHLT behoben, vorher `it.fails`). Dieselben Zeilen mit einem Ende von selbst stehen als „Zusatz“ daneben.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { initRealDeI18n } from '../../../test/realDeI18n';
import { looseVs } from '../../../test/matchSlotFixtures';
import { Harness } from './engineHarness';
import { HARNESS_MATCH_ID, anpfiff, eintraegeImLog, halte, warteSperre } from './engineHarnessSupport';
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
// Für Feld 1 ist ein Hallen-Lautsprecher eingetragen (@AP-045)
vi.mock('../../../features/hallenton/useHallStatus', () => ({
  useHallStatus: () => ({
    stand: 'aktuell', antwort: null, lautsprecherBekannt: true, letzteSprecher: [],
    felder: { 1: { art: 'bereit', pruefen: false } },
    testtonAnfordern: vi.fn(), gehoert: vi.fn(),
  }),
}));
vi.mock('../../../hooks/useActorRole', () => ({ useActorRole: () => 'helper' }));
vi.mock('../../../components/ui/Toast/ToastContext', () => ({
  useToast: () => ({ showWarning: vi.fn(), showError: vi.fn(), showInfo: vi.fn() }),
}));

const SPIEL_11 = {
  groupPhaseGameDuration: 12, gamePeriods: 2, halftimeBreak: 1,
  matches: [{ id: HARNESS_MATCH_ID, ...looseVs('teama', 'teamb'), round: 1, field: 1, matchNumber: 11 }],
};
/** Wanduhr: Anpfiff bei 0, Halbzeit bei 6:00, Wiederanpfiff bei 7:00, Ablauf bei 13:00 (Spielzeit 12:00). */
const ABPFIFF = 780_000;
/** Abpfiff von Hand bei Spielzeit 3:00 (Wanduhr 180 s, ein Abschnitt noch nicht zu Ende). */
const ABPFIFF_HAND = 180_000;
const zu = (ms: number): void => { vi.setSystemTime(T0 + ms); };
const zustand = (): HTMLElement => screen.getByTestId('scoreboard-state');
const zeile = (): HTMLElement | null => screen.queryByTestId('match-continue-row');
const taste = (): HTMLElement | null => screen.queryByTestId('match-continue-button');
const reopens = () => eintraegeImLog().filter((e) => e.type === 'REOPEN');
/** Sichtbarer Text, Textstücke verschiedener Elemente durch ein Leerzeichen getrennt */
const text = (el: HTMLElement | null): string => {
  if (el === null) { return ''; }
  const stuecke: string[] = [];
  const lauf = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = lauf.nextNode(); n !== null; n = lauf.nextNode()) { stuecke.push(n.textContent ?? ''); }
  return stuecke.join(' ').replace(/\s+/g, ' ').trim();
};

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

describe('@SL-265 Nach dem Abpfiff heißt die Funktion überall „Spiel fortsetzen“ und zeigt ihre Restfrist', () => {
  it('[App] @SL-265 Z. 1 (Abpfiff von Hand) Tom sieht 10 Sekunden nach dem Abpfiff die Taste „Spiel fortsetzen“ mit „noch 20 s“ und kein „Rückgängig“ für den Abpfiff', async () => {
    const user = userEvent.setup();
    render(<Harness turnier={SPIEL_11} />);
    await vonHandBeendetBei21(user);
    zu(ABPFIFF_HAND + 10_000);
    await waitFor(() => expect(screen.getByTestId('match-continue-button-zusatz')).toHaveTextContent('noch 20 s'));
    expect(screen.queryByRole('button', { name: /Rückgängig/ })).toBeNull();
  });

  it('Zusatz zu @SL-265 Z. 1 (Ende von selbst) Tom sieht 10 Sekunden nach dem Abpfiff die Taste „Spiel fortsetzen“ mit „noch 20 s“ und kein „Rückgängig“ für den Abpfiff', async () => {
    const user = userEvent.setup();
    render(<Harness turnier={SPIEL_11} />);
    await vonSelbstBeendetBei21(user);
    zu(ABPFIFF + 10_000);
    await waitFor(() => expect(screen.getByTestId('match-continue-button-zusatz')).toHaveTextContent('noch 20 s'));
    expect(taste()).toHaveAccessibleName('Spiel fortsetzen'); // die Restfrist gehört nicht zum Namen (keine Ansage jede Sekunde)
    expect(taste()).toHaveAccessibleDescription('noch 20 s');
    expect(screen.queryByRole('button', { name: /Rückgängig/ })).toBeNull();
  });

  it('[App] @SL-265 Z. 2 (Abpfiff von Hand) Tom tippt „Spiel fortsetzen“: der Dialog heißt „Spiel 11 fortsetzen“, die Taste darin „Fortsetzen“', async () => {
    const user = userEvent.setup();
    render(<Harness turnier={SPIEL_11} />);
    await vonHandBeendetBei21(user);
    zu(ABPFIFF_HAND + 10_000);
    await waitFor(() => expect(taste()).not.toBeNull());
    await user.click(taste()!);
    const dialog = await screen.findByTestId('resume-finished-dialog');
    expect(within(dialog).getByRole('heading', { name: 'Spiel 11 fortsetzen' })).toBeInTheDocument();
    expect(within(dialog).getByTestId('resume-apply')).toHaveTextContent('Fortsetzen');
  });

  it('Zusatz zu @SL-265 Z. 2 (Ende von selbst) Tom tippt „Spiel fortsetzen“: der Dialog heißt „Spiel 11 fortsetzen“, die Taste darin „Fortsetzen“', async () => {
    const user = userEvent.setup();
    render(<Harness turnier={SPIEL_11} />);
    await vonSelbstBeendetBei21(user);
    zu(ABPFIFF + 10_000);
    await user.click(screen.getByTestId('match-continue-button'));
    const dialog = await screen.findByTestId('resume-finished-dialog');
    expect(within(dialog).getByRole('heading', { name: 'Spiel 11 fortsetzen' })).toBeInTheDocument();
    expect(within(dialog).getByTestId('resume-apply')).toHaveTextContent('Fortsetzen');
  });

  it('[App] @SL-265 Z. 3 (Abpfiff von Hand) nach „Nächstes Spiel“ steht über dem nächsten Spiel die Zeile „Spiel 11 · Ende 2:1 · Spiel 11 fortsetzen“ mit der verbleibenden Restfrist (hier 20 s)', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<Harness turnier={SPIEL_11} />);
    await vonHandBeendetBei21(user);
    zu(ABPFIFF_HAND + 10_000);
    rerender(<Harness turnier={SPIEL_11} zeigeFolgespiel />);
    await waitFor(() => expect(text(zeile())).toBe('Spiel 11 · Ende 2:1 Spiel 11 fortsetzen noch 20 s'));
  });

  it('Zusatz zu @SL-265 Z. 3 (Ende von selbst) nach „Nächstes Spiel“ steht über dem nächsten Spiel die Zeile „Spiel 11 · Ende 2:1 · Spiel 11 fortsetzen“ mit der verbleibenden Restfrist (hier 20 s)', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<Harness turnier={SPIEL_11} />);
    await vonSelbstBeendetBei21(user);
    zu(ABPFIFF + 10_000);
    rerender(<Harness turnier={SPIEL_11} zeigeFolgespiel />);
    await waitFor(() => expect(zeile()).not.toBeNull());
    expect(text(zeile())).toBe('Spiel 11 · Ende 2:1 Spiel 11 fortsetzen noch 20 s');
  });

  it('[App] @SL-265 Z. 5 (Abpfiff von Hand) Tom als Helfer ohne Steuerrecht sieht im Endstand statt „Spiel fortsetzen“ den Hinweis „Spiel ist beendet – Korrektur über die Turnierleitung“', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<Harness turnier={SPIEL_11} />);
    await vonHandBeendetBei21(user);
    rerender(<Harness turnier={SPIEL_11} kannSteuern={false} />);
    zu(ABPFIFF_HAND + 10_000);
    await waitFor(() => expect(screen.getByTestId('bar-finished')).toHaveTextContent('Spiel ist beendet – Korrektur über die Turnierleitung'));
    expect(taste()).toBeNull();
    expect(zeile()).toBeNull();
  });
});

describe('@SL-152 Nach dem Abpfiff stehen „Nächstes Spiel“ und „Spiel fortsetzen“ mit der Restfrist, keine Taste zum Bestätigen', () => {
  it('[App] @SL-152 Z. 4 fünf Sekunden nach dem Abpfiff bietet das Cockpit „Nächstes Spiel“ und „Spiel fortsetzen“ mit „noch 25 s“ an, aber keine Taste zum Bestätigen', async () => {
    const user = userEvent.setup();
    render(<Harness turnier={SPIEL_11} />);
    await vonSelbstBeendetBei21(user);
    zu(ABPFIFF + 5_000);
    await waitFor(() => expect(screen.getByTestId('match-continue-button-zusatz')).toHaveTextContent('noch 25 s'));
    expect(screen.getByTestId('match-next-button')).toHaveTextContent('Nächstes Spiel');
    expect(taste()).toHaveTextContent('Spiel fortsetzen');
    expect(screen.queryByRole('button', { name: /Bestätigen/ })).toBeNull();
  });
});

describe('@SL-162 / @SL-269 „Nächstes Spiel“ lässt „Spiel fortsetzen“ als Zeile über dem nächsten Spiel stehen', () => {
  it('[App] @SL-162 Z. 1 fünf Sekunden nach dem Abpfiff steht nach „Nächstes Spiel“ die Zeile „Spiel 11 · Ende 2:1 · Spiel 11 fortsetzen · noch 25 s“ über Spiel 12', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<Harness turnier={SPIEL_11} />);
    await vonSelbstBeendetBei21(user);
    zu(ABPFIFF + 5_000);
    rerender(<Harness turnier={SPIEL_11} zeigeFolgespiel />);
    await waitFor(() => expect(text(zeile())).toBe('Spiel 11 · Ende 2:1 Spiel 11 fortsetzen noch 25 s'));
    expect(taste()).toBeNull(); // die Taste in der Leiste gehört Spiel 11, nicht dem gezeigten Spiel 12
  });

  it('[App] @SL-269 Z. 1 Spiel 11 vor 5 Sekunden von selbst mit 2:1 beendet, „Nächstes Spiel“ getippt: über Spiel 12 steht „Spiel 11 · Ende 2:1 · Spiel 11 fortsetzen · noch 25 s“, Spiel 12 darunter zum Anpfiff bereit', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<Harness turnier={SPIEL_11} />);
    await vonSelbstBeendetBei21(user);
    zu(ABPFIFF + 5_000);
    rerender(<Harness turnier={SPIEL_11} zeigeFolgespiel />);
    await waitFor(() => expect(text(zeile())).toBe('Spiel 11 · Ende 2:1 Spiel 11 fortsetzen noch 25 s'));
    expect(screen.getByTestId('match-start-button')).toBeInTheDocument(); // Spiel 12 steht zum Anpfiff bereit
    const kopf = screen.getByTestId('scoreboard');
    expect(zeile()!.compareDocumentPosition(kopf) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy(); // die Zeile steht über der Tafel von Spiel 12
  });

  it('[App] @SL-269 Z. 2 (Abpfiff von Hand) zwölf Sekunden nach dem Abpfiff steht über Spiel 12 dieselbe Zeile mit „noch 18 s“', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<Harness turnier={SPIEL_11} />);
    await vonHandBeendetBei21(user);
    zu(ABPFIFF_HAND + 12_000);
    rerender(<Harness turnier={SPIEL_11} zeigeFolgespiel />);
    await waitFor(() => expect(text(zeile())).toBe('Spiel 11 · Ende 2:1 Spiel 11 fortsetzen noch 18 s'));
  });

  it('Zusatz zu @SL-269 Z. 2 (Ende von selbst) zwölf Sekunden nach dem Abpfiff steht dieselbe Zeile mit „noch 18 s“ da', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<Harness turnier={SPIEL_11} />);
    await vonSelbstBeendetBei21(user);
    zu(ABPFIFF + 12_000);
    rerender(<Harness turnier={SPIEL_11} zeigeFolgespiel />);
    await waitFor(() => expect(text(zeile())).toBe('Spiel 11 · Ende 2:1 Spiel 11 fortsetzen noch 18 s'));
  });

  it('[App] @SL-269 Z. 3 Teil 1 (Abpfiff von Hand) Olli sieht dieselbe Zeile mit „noch 18 s“', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<Harness turnier={SPIEL_11} istLeitung />);
    await vonHandBeendetBei21(user);
    zu(ABPFIFF_HAND + 12_000);
    rerender(<Harness turnier={SPIEL_11} istLeitung zeigeFolgespiel />);
    await waitFor(() => expect(text(zeile())).toBe('Spiel 11 · Ende 2:1 Spiel 11 fortsetzen noch 18 s'));
  });

  it('Zusatz zu @SL-269 Z. 3 Teil 1 (Ende von selbst) Olli sieht dieselbe Zeile mit „noch 18 s“', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<Harness turnier={SPIEL_11} istLeitung />);
    await vonSelbstBeendetBei21(user);
    zu(ABPFIFF + 12_000);
    rerender(<Harness turnier={SPIEL_11} istLeitung zeigeFolgespiel />);
    await waitFor(() => expect(text(zeile())).toBe('Spiel 11 · Ende 2:1 Spiel 11 fortsetzen noch 18 s'));
  });
  it.todo('[App] @SL-269 Z. 3 Teil 2: Olli sieht zusätzlich „Zuletzt: Spiel 11 · 2:1 · Korrigieren“, Tom nicht – nicht gebaut, Befund C-ANZEIGE-ZULETZT-SPIEL-FEHLT (Bead hf-bm3; Plan 2.8, teilweise)');

  it('[App] @SL-269 Z. 4 (Abpfiff von Hand) Tom als Helfer ohne Steuerrecht: über Spiel 12 steht keine Zeile „Spiel fortsetzen“, sondern „Spiel ist beendet – Korrektur über die Turnierleitung“', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<Harness turnier={SPIEL_11} />);
    await vonHandBeendetBei21(user);
    zu(ABPFIFF_HAND + 12_000);
    rerender(<Harness turnier={SPIEL_11} kannSteuern={false} zeigeFolgespiel />);
    const hinweis = await screen.findByTestId('match-continue-row-turnierleitung');
    expect(hinweis).toHaveTextContent('Spiel ist beendet – Korrektur über die Turnierleitung');
    expect(zeile()).toBeNull();
    expect(screen.queryByRole('button', { name: /fortsetzen/i })).toBeNull();
  });
});

describe('@SL-270 Ein Tipp auf „Spiel 11 fortsetzen“ in der Zeile über dem nächsten Spiel lässt Spiel 11 wieder laufen', () => {
  it('[App] @SL-270 15 Sekunden nach dem Abpfiff: Tipp auf „Spiel 11 fortsetzen“, Restzeit 0:40, „Fortsetzen“ → Spiel 11 läuft bei Spielzeit 5:20 weiter, Stand 2:1, die Zeile ist weg', async () => {
    const user = userEvent.setup();
    const onFortgesetzt = vi.fn();
    const { rerender } = render(<Harness turnier={SPIEL_11} onFortgesetzt={onFortgesetzt} />);
    await vonSelbstBeendetBei21(user);
    zu(ABPFIFF + 15_000);
    rerender(<Harness turnier={SPIEL_11} zeigeFolgespiel onFortgesetzt={onFortgesetzt} />);
    await waitFor(() => expect(text(zeile())).toBe('Spiel 11 · Ende 2:1 Spiel 11 fortsetzen noch 15 s'));
    await user.click(screen.getByTestId('match-continue-row-button'));
    const dialog = await screen.findByTestId('resume-finished-dialog');
    expect(within(dialog).getByRole('heading', { name: 'Spiel 11 fortsetzen' })).toBeInTheDocument();
    await user.click(within(dialog).getByTestId('resume-rest-stepper-minus'));
    await user.click(within(dialog).getByTestId('resume-rest-stepper-minus'));
    expect(within(dialog).getByTestId('resume-rest-stepper')).toHaveTextContent('0:40');
    await user.click(within(dialog).getByTestId('resume-apply'));
    await waitFor(() => expect(onFortgesetzt).toHaveBeenCalledWith(HARNESS_MATCH_ID));
    await waitFor(() => expect(zustand()).toHaveTextContent('Live'));
    expect(screen.getByTestId('scoreboard-score')).toHaveTextContent('2:1');
    expect(screen.queryByTestId('scoreboard-kopf-text') ?? screen.getByTestId('scoreboard-clock-sub')).toHaveTextContent('5:20');
    expect(reopens()).toHaveLength(1);
    expect(reopens()[0].clockMs).toBe(360_000 + 320_000);
    expect(zeile()).toBeNull();
  });
});

describe('@SL-272 Die Taste zum Wechseln nach dem Abpfiff heißt „Nächstes Spiel“, das „Weiter“ gehört der Uhr', () => {
  it('[App] @SL-272 Z. 1 Spiel 11 vor 5 Sekunden von selbst beendet: „Nächstes Spiel“ und „Spiel fortsetzen“, aber keine Taste „Weiter“', async () => {
    const user = userEvent.setup();
    render(<Harness turnier={SPIEL_11} />);
    await vonSelbstBeendetBei21(user);
    zu(ABPFIFF + 5_000);
    expect(screen.getByRole('button', { name: 'Nächstes Spiel' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Spiel fortsetzen' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Weiter' })).toBeNull();
  });

  it('[App] @SL-272 Z. 2 Spiel 11 läuft und die Uhr ist angehalten: „Weiter“ für die Uhr, aber keine Taste „Nächstes Spiel“', async () => {
    const user = userEvent.setup();
    render(<Harness turnier={SPIEL_11} />);
    await anpfiff(user);
    await waitFor(() => expect(zustand()).toHaveTextContent('Live'));
    await user.click(await screen.findByTestId('match-pause-button'));
    expect(await screen.findByRole('button', { name: 'Weiter' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Nächstes Spiel' })).toBeNull();
  });

  it('[App] @SL-272 Z. 3 „Nächstes Spiel“ getippt, Spiel 12 steht bereit: „Anpfiff“ und die Zeile „Spiel fortsetzen“, aber keine Taste „Weiter“', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<Harness turnier={SPIEL_11} />);
    await vonSelbstBeendetBei21(user);
    zu(ABPFIFF + 5_000);
    rerender(<Harness turnier={SPIEL_11} zeigeFolgespiel />);
    await waitFor(() => expect(zeile()).not.toBeNull());
    expect(screen.getByTestId('match-start-button')).toHaveTextContent('Anpfiff');
    expect(screen.getByRole('button', { name: 'Spiel 11 fortsetzen' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Weiter' })).toBeNull();
  });
});

describe('Zusatz zu @SL-271 Z. 1: die Zeile folgt im Cockpit selbst der Zeit der Engine-Ansicht', () => {
  it('Zusatz zu @SL-271 Z. 1 (Anzeige im Cockpit; das Fenster selbst prüft ManagementTab.endstandHalten) 30 Sekunden nach dem Abpfiff ist die Zeile weg, ohne dass jemand etwas getippt hat; Spiel 12 steht zum Anpfiff bereit', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<Harness turnier={SPIEL_11} />);
    await vonSelbstBeendetBei21(user);
    zu(ABPFIFF + 5_000);
    rerender(<Harness turnier={SPIEL_11} zeigeFolgespiel />);
    await waitFor(() => expect(zeile()).not.toBeNull());
    zu(ABPFIFF + 30_000);
    await waitFor(() => expect(zeile()).toBeNull());
    expect(screen.getByTestId('match-start-button')).toBeInTheDocument();
  });
});

describe('@SL-278 Ist die Leibchen-Karte von Spiel 12 offen, weicht die Zeile „Spiel fortsetzen“ und kommt nach dem Schließen wieder', () => {
  const karte = (): HTMLElement | null => screen.queryByTestId('leibchen-karte');
  /** Fensterbreite: Handy 390 px (Karte unter der Tafel), Laptop 1440 px (Karte neben der Tafel, ab 1024 px). */
  const breite = (px: number): void => { Object.defineProperty(window, 'innerWidth', { configurable: true, value: px }); };
  beforeEach(() => { breite(390); });
  afterEach(() => { breite(1024); });
  /** Gegeben: Spiel 11 vor 5 Sekunden mit 2:1 beendet, „Nächstes Spiel“ getippt, die Leibchen-Zeile von Spiel 12 steht (Wahl getroffen), darüber die Zeile „noch 25 s“. */
  const aufgebaut = async () => {
    const user = userEvent.setup();
    const { rerender } = render(<Harness turnier={SPIEL_11} />);
    await vonSelbstBeendetBei21(user);
    zu(ABPFIFF + 5_000);
    rerender(<Harness turnier={SPIEL_11} zeigeFolgespiel leibchenKarte="zu" />);
    await waitFor(() => expect(text(zeile())).toBe('Spiel 11 · Ende 2:1 Spiel 11 fortsetzen noch 25 s'));
    expect(karte()).toBeNull();
    return user;
  };

  it('[App] @SL-278 Schritt 1: Tom öffnet die Karte von Spiel 12 über „Ändern“: die Zeile „Spiel fortsetzen“ ist ausgeblendet', async () => {
    const user = await aufgebaut();
    await user.click(screen.getByTestId('leibchen-aendern'));
    await waitFor(() => expect(karte()).not.toBeNull());
    expect(zeile()).toBeNull();
    expect(screen.queryByTestId('match-continue-row-turnierleitung')).toBeNull();
  });

  it('[App] @SL-278 Schritt 2: Tom schließt die Karte nach 10 Sekunden (15 Sekunden nach dem Abpfiff): die Zeile steht wieder da mit „noch 15 s“, die Frist lief hinter der Karte weiter', async () => {
    const user = await aufgebaut();
    await user.click(screen.getByTestId('leibchen-aendern'));
    await waitFor(() => expect(karte()).not.toBeNull());
    zu(ABPFIFF + 15_000);
    await user.click(screen.getByTestId('leibchen-keine'));
    await waitFor(() => expect(text(zeile())).toBe('Spiel 11 · Ende 2:1 Spiel 11 fortsetzen noch 15 s'));
    expect(karte()).toBeNull();
  });

  it('[App] @SL-278 Schritt 3: die Frist ist abgelaufen, während die Karte offen war: nach dem Schließen erscheint die Zeile nicht wieder', async () => {
    const user = await aufgebaut();
    await user.click(screen.getByTestId('leibchen-aendern'));
    await waitFor(() => expect(karte()).not.toBeNull());
    zu(ABPFIFF + 31_000);
    await user.click(screen.getByTestId('leibchen-keine'));
    await waitFor(() => expect(screen.getByTestId('leibchen-zeile')).toBeInTheDocument());
    expect(zeile()).toBeNull();
    expect(screen.queryByTestId('match-continue-row-turnierleitung')).toBeNull();
  });

  it('[App] @SL-278 Aber (Karte schon offen): steht die Karte nach „Nächstes Spiel“ schon offen (gleiche Trikots, nicht entschieden), erscheint die Zeile erst nach dem Schließen der Karte, solange die Frist läuft', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<Harness turnier={SPIEL_11} />);
    await vonSelbstBeendetBei21(user);
    zu(ABPFIFF + 5_000);
    rerender(<Harness turnier={SPIEL_11} zeigeFolgespiel leibchenKarte="offen" />);
    await waitFor(() => expect(karte()).not.toBeNull());
    expect(zeile()).toBeNull();
    zu(ABPFIFF + 10_000);
    // der Harness übernimmt die Wahl nicht selbst: die Entscheidung „keine Leibchen“ kommt als Datenstand, die Karte schließt sich
    rerender(<Harness turnier={SPIEL_11} zeigeFolgespiel leibchenKarte="zu" />);
    await waitFor(() => expect(text(zeile())).toBe('Spiel 11 · Ende 2:1 Spiel 11 fortsetzen noch 20 s'));
    expect(karte()).toBeNull();
  });

  it('[App] @SL-278 Aber (ab 1024 Pixel): am Laptop steht die Karte neben der Tafel, die Zeile bleibt bei offener Karte stehen, „Spiel 11 fortsetzen“ lässt sich tippen', async () => {
    breite(1440);
    const user = userEvent.setup();
    const { rerender } = render(<Harness turnier={SPIEL_11} />);
    await vonSelbstBeendetBei21(user);
    zu(ABPFIFF + 5_000);
    rerender(<Harness turnier={SPIEL_11} zeigeFolgespiel leibchenKarte="offen" />);
    await waitFor(() => expect(karte()).not.toBeNull());
    expect(text(zeile())).toBe('Spiel 11 · Ende 2:1 Spiel 11 fortsetzen noch 25 s');
    await user.click(screen.getByTestId('match-continue-row-button'));
    expect(await screen.findByTestId('resume-finished-dialog')).toBeInTheDocument();
  });
});

describe('@AP-045 Der Hinweis „Halle informieren“ folgt auch dem Fortsetzen über die Zeile über dem nächsten Spiel', () => {
  it('[App] @AP-045 Zusatz (Zeile) Spiel 11 von Hand abgepfiffen, „Nächstes Spiel“ getippt, 15 Sekunden nach dem Abpfiff über die Zeile fortgesetzt: der Hinweis „Spiel wieder offen – Halle informieren“ steht', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<Harness turnier={SPIEL_11} />);
    await vonHandBeendetBei21(user);
    zu(ABPFIFF_HAND + 15_000);
    rerender(<Harness turnier={SPIEL_11} zeigeFolgespiel />);
    await waitFor(() => expect(zeile()).not.toBeNull());
    await user.click(screen.getByTestId('match-continue-row-button'));
    const dialog = await screen.findByTestId('resume-finished-dialog');
    await user.click(within(dialog).getByTestId('resume-apply'));
    await waitFor(() => expect(zustand()).toHaveTextContent('Live'));
    expect(await screen.findByTestId('match-reopened-hint')).toHaveTextContent('Halle informieren');
  });
});
