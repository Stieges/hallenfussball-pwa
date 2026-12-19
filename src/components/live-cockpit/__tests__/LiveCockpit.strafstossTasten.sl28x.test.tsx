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
import { OEFFNEN_TASTE } from '../model/strafstossTaste';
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
// Rückgängig des Cockpits (dieselbe Funktion wie Knopf und Strg+Z, auch `onUndoShot` des Dialogs): hier gezählt statt gegen die Engine
const undoZaehler = vi.hoisted(() => ({ aufrufe: vi.fn() }));
vi.mock('../../../hooks/useEngineEventEditing', async (orig) => {
  const echt = await orig<typeof import('../../../hooks/useEngineEventEditing')>();
  return { ...echt, useEngineEventEditing: (...a: Parameters<typeof echt.useEngineEventEditing>) => ({ ...echt.useEngineEventEditing(...a), undoVisible: true, canUndo: true, undo: async () => { undoZaehler.aufrufe(); } }) };
});
// Ohne die 1-s-Sperre (@SL-108), die ein zweites Rückgängig sonst verschluckt: nur so zeigt der Test ein Doppel-Rückgängig
vi.mock('../hooks/useUndoGuard', () => ({ useUndoGuard: (undo: () => Promise<void>) => () => { void undo(); } }));
let aktuelleView: PhaseView | null = null;
vi.mock('../hooks/useEnginePhase', () => ({ useEnginePhase: () => aktuelleView }));

const NORD = 'fc-nord';
const OST = 'sv-sued';
const breite = (px: number): void => { Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: px }); };
const matchMediaAlt = window.matchMedia;

function zeige(nordErst = true, eigene?: Record<string, boolean[]>, extra: Record<string, unknown> = {}) {
  const results: Record<string, boolean[]> = eigene ?? (nordErst ? { [NORD]: [], [OST]: [] } : { [NORD]: [true], [OST]: [] });
  aktuelleView = makePhaseView({
    status: 'shootout', phase: 'shootout',
    shootout: {
      kicks: { [NORD]: results[NORD].length, [OST]: results[OST].length }, goals: { [NORD]: results[NORD].filter(Boolean).length, [OST]: results[OST].filter(Boolean).length }, results,
      entries: [...results[NORD].map((scored, i) => ({ id: `n${i}`, teamId: NORD, scored })), ...results[OST].map((scored, i) => ({ id: `o${i}`, teamId: OST, scored }))], shooters: 3, winner: null,
      nextTeam: results[NORD].length <= results[OST].length ? NORD : OST,
    },
  });
  const props = makeProps(makeLiveMatch({ status: 'PAUSED', homeScore: 1, awayScore: 1, awayTeam: { id: OST, name: 'SC Ost' } }), { onRecordPenaltyShot: vi.fn(), onRecordPenaltyResult: vi.fn(), ...extra });
  render(<LiveCockpit {...props} />);
  return { props, user: userEvent.setup() };
}

beforeEach(() => { undoZaehler.aufrufe.mockClear(); aktuelleView = null; breite(1280); window.matchMedia = (q: string) => new MausMediaQueryList(q); });
afterEach(() => { window.matchMedia = matchMediaAlt; setzeTastenkuerzel(true); breite(1280); });

describe('@SL-281 [App] Am Laptop öffnet und schließt Olli den Strafstoß-Dialog per Taste', () => {
  it('@SL-281 E öffnet den zugeklappten Dialog; Esc schließt ihn ohne Rückfrage; die Fläche zeigt den Stand weiter', async () => {
    const { user } = zeige();
    await user.keyboard('{Escape}');
    expect(screen.queryByTestId('penalty-shootout-dialog')).toBeNull();
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.getByTestId('strafstoss-flaeche')).toBeInTheDocument();
    await user.keyboard(OEFFNEN_TASTE.toLowerCase());
    expect(screen.getByTestId('penalty-shootout-dialog')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByTestId('penalty-shootout-dialog')).toBeNull();
  });
  it('@SL-281 „mit den bisher erfassten Schüssen“: Esc und erneutes Öffnen lassen den erfassten Schuss stehen, es wird nichts zurückgenommen', async () => {
    const { user } = zeige(false);
    expect(screen.getByTestId('penalty-shot-1-home')).toHaveAttribute('data-state', 'scored');
    await user.keyboard('{Escape}');
    expect(screen.queryByTestId('penalty-shootout-dialog')).toBeNull();
    await user.keyboard(OEFFNEN_TASTE.toLowerCase());
    expect(screen.getByTestId('penalty-shot-1-home')).toHaveAttribute('data-state', 'scored');
    expect(screen.getByTestId('penalty-score-home')).toHaveTextContent('1');
    expect(undoZaehler.aufrufe).not.toHaveBeenCalled();
  });
  it('@SL-281 der Knopf „Schüsse erfassen“ trägt die Öffnen-Taste als Hinweis (mit Maus)', async () => {
    const { user } = zeige();
    await user.keyboard('{Escape}');
    expect(screen.getByTestId('penalty-taste-oeffnen')).toHaveTextContent(OEFFNEN_TASTE);
    expect(screen.getByTestId('penalty-open')).toHaveAttribute('aria-keyshortcuts', OEFFNEN_TASTE);
  });
  it('@SL-281 Gegenbeispiel: E im Eingabefeld öffnet nichts', async () => {
    const { user } = zeige();
    await user.keyboard('{Escape}');
    const feld = document.createElement('input');
    document.body.appendChild(feld);
    feld.focus();
    await user.keyboard(OEFFNEN_TASTE.toLowerCase());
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

describe('@SL-284 [App] Strg/Cmd+Z im Cockpit nimmt genau einen Schuss zurück', () => {
  it('@SL-284 mit drei erfassten Schüssen ruft Strg+Z im offenen Dialog die Rücknahme genau einmal auf (kein zweites Rückgängig aus dem Cockpit-Kürzel)', async () => {
    const { user } = zeige(true, { [NORD]: [true, false], [OST]: [true] });
    await user.keyboard('{Control>}z{/Control}');
    await new Promise((r) => { setTimeout(r, 50); });
    expect(undoZaehler.aufrufe).toHaveBeenCalledTimes(1);
  });
});

describe('@SL-285 [App] Im offenen Strafstoß-Dialog wirken nur seine eigenen Tasten', () => {
  it.each([['1'], ['f'], [' '], ['2'], ['j'], ['v']])('@SL-285 Taste „%s“: kein Schuss, kein Eintrag, keine Nummer, Dialog bleibt offen', async (k) => {
    const { user, props } = zeige();
    await user.keyboard(k);
    expect(props.onRecordPenaltyShot).not.toHaveBeenCalled();
    expect(screen.getByTestId('penalty-shootout-dialog')).toBeInTheDocument();
    expect(screen.getByTestId('penalty-shooter-number')).toHaveValue('');
    expect(screen.getByTestId('penalty-nummer-hinweis')).toBeEmptyDOMElement();
  });
});

describe('@SL-286 [App] Sichtbar und abschaltbar wie die übrigen Kürzel', () => {
  it('@SL-286 Laptop mit Maus: Hinweise an „Tor“ und „Daneben“', () => {
    zeige();
    expect(screen.getByTestId('penalty-taste-tor')).toBeInTheDocument();
    expect(screen.getByTestId('penalty-taste-daneben')).toBeInTheDocument();
  });
  it('@SL-286 Schalter „Tastenkürzel“ aus: keine Hinweise, T/D und die Öffnen-Taste wirken nicht, Esc schließt', async () => {
    setzeTastenkuerzel(false);
    const { user, props } = zeige();
    expect(screen.queryByTestId('penalty-taste-tor')).toBeNull();
    await user.keyboard('d7'); // Enter bliebe auf dem fokussierten Knopf ein gewöhnlicher Knopfdruck, darum ohne Enter
    expect(screen.getByTestId('penalty-nummer-hinweis')).toBeEmptyDOMElement();
    expect(props.onRecordPenaltyShot).not.toHaveBeenCalled();
    await user.keyboard('{Escape}');
    expect(screen.queryByTestId('penalty-shootout-dialog')).toBeNull();
    await user.keyboard(OEFFNEN_TASTE.toLowerCase());
    expect(screen.queryByTestId('penalty-shootout-dialog')).toBeNull();
    expect(screen.queryByTestId('penalty-taste-oeffnen')).toBeNull();
  });
  it('@SL-286 Handy (390 px, ohne Tastatur): keine Hinweise, E öffnet nichts', async () => {
    breite(390);
    window.matchMedia = matchMediaAlt;
    const { user } = zeige();
    expect(screen.queryByTestId('penalty-taste-tor')).toBeNull();
    await user.keyboard('{Escape}');
    await user.keyboard(OEFFNEN_TASTE.toLowerCase());
    expect(screen.queryByTestId('penalty-shootout-dialog')).toBeNull();
  });
});
