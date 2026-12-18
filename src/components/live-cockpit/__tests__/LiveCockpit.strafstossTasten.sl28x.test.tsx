/**
 * @SL-281, @SL-282, @SL-283, @SL-285, @SL-286 [App]: Tasten des Strafstoß-Dialogs im Cockpit am Laptop (Engine-Ansicht gemockt wie in
 * `LiveCockpit.strafstossErfassen.test.tsx`). Baut auf @SL-153, @SL-141 bis @SL-144, @SL-189 auf.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { initRealDeI18n } from '../../../test/realDeI18n';
import { MausMediaQueryList } from '../../../test/mausMediaQueryList';
import { LiveCockpit } from '../LiveCockpit';
import { setzeTastenkuerzel } from '../hooks/useTastenkuerzelAn';
import type { PhaseView } from '../../../core/match/client/phaseView';
import { makeLiveMatch, makePhaseView, makeProps } from './cockpitFixtures';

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
let aktuelleView: PhaseView | null = null;
vi.mock('../hooks/useEnginePhase', () => ({ useEnginePhase: () => aktuelleView }));

const NORD = 'fc-nord';
const OST = 'sv-sued';
const breite = (px: number): void => { Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: px }); };
const matchMediaAlt = window.matchMedia;

function zeige(nordErst = true) {
  const results: Record<string, boolean[]> = nordErst ? { [NORD]: [], [OST]: [] } : { [NORD]: [true], [OST]: [] };
  aktuelleView = makePhaseView({
    status: 'shootout', phase: 'shootout',
    shootout: {
      kicks: { [NORD]: results[NORD].length, [OST]: 0 }, goals: { [NORD]: results[NORD].filter(Boolean).length, [OST]: 0 }, results,
      entries: results[NORD].map((scored, i) => ({ id: `n${i}`, teamId: NORD, scored })), shooters: 3, winner: null, nextTeam: nordErst ? NORD : OST,
    },
  });
  const props = makeProps(makeLiveMatch({ status: 'PAUSED', homeScore: 1, awayScore: 1, awayTeam: { id: OST, name: 'SC Ost' } }), { onRecordPenaltyShot: vi.fn(), onRecordPenaltyResult: vi.fn() });
  render(<LiveCockpit {...props} />);
  return { props, user: userEvent.setup() };
}

beforeEach(() => { aktuelleView = null; breite(1280); window.matchMedia = (q: string) => new MausMediaQueryList(q); });
afterEach(() => { window.matchMedia = matchMediaAlt; setzeTastenkuerzel(true); breite(1280); });

describe('@SL-281 [App] Am Laptop öffnet und schließt Olli den Strafstoß-Dialog per Taste', () => {
  it('@SL-281 S öffnet den zugeklappten Dialog; Esc schließt ihn ohne Rückfrage; die Fläche zeigt den Stand weiter', async () => {
    const { user } = zeige();
    await user.keyboard('{Escape}');
    expect(screen.queryByTestId('penalty-shootout-dialog')).toBeNull();
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.getByTestId('strafstoss-flaeche')).toBeInTheDocument();
    await user.keyboard('s');
    expect(screen.getByTestId('penalty-shootout-dialog')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByTestId('penalty-shootout-dialog')).toBeNull();
  });
  it('@SL-281 der Knopf „Schüsse erfassen“ trägt S als Hinweis (mit Maus)', async () => {
    const { user } = zeige();
    await user.keyboard('{Escape}');
    expect(screen.getByTestId('penalty-taste-oeffnen')).toHaveTextContent('S');
    expect(screen.getByTestId('penalty-open')).toHaveAttribute('aria-keyshortcuts', 'S');
  });
  it('@SL-281 Gegenbeispiel: S im Eingabefeld öffnet nichts', async () => {
    const { user } = zeige();
    await user.keyboard('{Escape}');
    const feld = document.createElement('input');
    document.body.appendChild(feld);
    feld.focus();
    await user.keyboard('s');
    expect(screen.queryByTestId('penalty-shootout-dialog')).toBeNull();
    feld.remove();
  });
});

describe('@SL-282 [App] Der Schuss geht als Ereignis an die Engine', () => {
  it('@SL-282 T, 7, Enter → Treffer von FC Nord mit Nr. 7', async () => {
    const { user, props } = zeige();
    await user.keyboard('t7{Enter}');
    expect(props.onRecordPenaltyShot).toHaveBeenCalledExactlyOnceWith('match-11', 'home', true, 7);
  });
  it('@SL-283 SC Ost ist am Schuss: D und Enter ohne Ziffer → Fehlschuss ohne Nummer', async () => {
    const { user, props } = zeige(false);
    await user.keyboard('d{Enter}');
    expect(props.onRecordPenaltyShot).toHaveBeenCalledExactlyOnceWith('match-11', 'away', false, undefined);
  });
});

describe('@SL-285 [App] Im offenen Strafstoß-Dialog wirken nur seine eigenen Tasten', () => {
  it.each([['1'], ['f'], [' '], ['2'], ['j'], ['v']])('@SL-285 Taste „%s“: kein Schuss, kein Eintrag, keine Nummer, Dialog bleibt offen', async (k) => {
    const { user, props } = zeige();
    await user.keyboard(k);
    expect(props.onRecordPenaltyShot).not.toHaveBeenCalled();
    expect(screen.getByTestId('penalty-shootout-dialog')).toBeInTheDocument();
    expect(screen.getByTestId('penalty-shooter-number')).toHaveValue('');
    expect(screen.queryByTestId('penalty-nummer-hinweis')).toBeNull();
  });
});

describe('@SL-286 [App] Sichtbar und abschaltbar wie die übrigen Kürzel', () => {
  it('@SL-286 Laptop mit Maus: Hinweise an „Tor“ und „Daneben“', () => {
    zeige();
    expect(screen.getByTestId('penalty-taste-tor')).toBeInTheDocument();
    expect(screen.getByTestId('penalty-taste-daneben')).toBeInTheDocument();
  });
  it('@SL-286 Schalter „Tastenkürzel“ aus: keine Hinweise, T/D/Enter und S wirken nicht, Esc schließt', async () => {
    setzeTastenkuerzel(false);
    const { user, props } = zeige();
    expect(screen.queryByTestId('penalty-taste-tor')).toBeNull();
    await user.keyboard('d7'); // Enter bliebe auf dem fokussierten Knopf ein gewöhnlicher Knopfdruck, darum ohne Enter
    expect(screen.queryByTestId('penalty-nummer-hinweis')).toBeNull();
    expect(props.onRecordPenaltyShot).not.toHaveBeenCalled();
    await user.keyboard('{Escape}');
    expect(screen.queryByTestId('penalty-shootout-dialog')).toBeNull();
    await user.keyboard('s');
    expect(screen.queryByTestId('penalty-shootout-dialog')).toBeNull();
    expect(screen.queryByTestId('penalty-taste-oeffnen')).toBeNull();
  });
  it('@SL-286 Handy (390 px, ohne Tastatur): keine Hinweise, S öffnet nichts', async () => {
    breite(390);
    window.matchMedia = matchMediaAlt;
    const { user } = zeige();
    expect(screen.queryByTestId('penalty-taste-tor')).toBeNull();
    await user.keyboard('{Escape}');
    await user.keyboard('s');
    expect(screen.queryByTestId('penalty-shootout-dialog')).toBeNull();
  });
});
