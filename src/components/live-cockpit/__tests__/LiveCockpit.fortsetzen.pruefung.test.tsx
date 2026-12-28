/**
 * @SL-147 Schlusszeilen (Regel 28.12.2026), @SL-258: „Spiel fortsetzen“ wartet sichtbar auf die Datenbank, wenn der Abpfiff dort schon
 * angekommen ist – mit echter Engine. Der Ausgang dieses Tests bestätigt, solange „Netz“ da ist; die Antworten auf das Fortsetzen
 * (angenommen, zur Klärung, abgelehnt) bucht er wie der echte Sender. Vorher gerätelokal „Live“ (Befunde C-FORTSETZEN-OHNE-NETZ-*).
 * Ebene `[App]`. Die Regel selbst: `core/match/client/__tests__/fortsetzenPruefung.test.ts`; Server: Cloud-E2E `fortsetzen-pruefung`.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { initRealDeI18n } from '../../../test/realDeI18n';
import { looseVs } from '../../../test/matchSlotFixtures';
import { MatchCommands, OutboxSender, matchCopyKey, type BatchResolution } from '../../../core/match/client';
import { acceptAll } from '../../../core/match/client/__tests__/outboxHarness';
import { vergesseWiederOffen } from '../model/wiederOffenMerker';
import { vergesseQuittierte } from '../model/pruefungQuittiert';
import { Harness } from './engineHarness';
import { HARNESS_CTX, HARNESS_MATCH_ID, anpfiff, eintraegeImLog, halte, harnessContext, storeSender, warteSperre, type SenderFabrik } from './engineHarnessSupport';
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
vi.mock('../../../features/hallenton/useHallStatus', () => ({
  useHallStatus: () => ({ stand: 'aktuell', antwort: null, lautsprecherBekannt: true, letzteSprecher: [], felder: {}, testtonAnfordern: vi.fn(), gehoert: vi.fn() }),
}));

const SPIEL_11 = {
  groupPhaseGameDuration: 12, gamePeriods: 2, halftimeBreak: 1,
  matches: [{ id: HARNESS_MATCH_ID, ...looseVs('teama', 'teamb'), round: 1, field: 1, matchNumber: 11 }],
};
const ABPFIFF_HAND = 180_000;
const zu = (ms: number): void => { vi.setSystemTime(T0 + ms); };
const zustand = (): HTMLElement => screen.getByTestId('scoreboard-state');
const reopens = () => eintraegeImLog().filter((e) => e.type === 'REOPEN');
const stand = () => harnessContext().engine.view(HARNESS_MATCH_ID)?.result.state;
const hinweis = (): HTMLElement | null => screen.queryByTestId('fortsetzen-pruefung');

/** Ausgang mit Netz-Schalter: ist „Netz“ da, nimmt der Server alles Wartende an; sonst bleibt es liegen. */
const netz = { da: true };
const netzSender: SenderFabrik = (store, konto, turnier) => {
  const basis = storeSender(store, konto, turnier);
  return {
    ...basis,
    kick: async (matchId?: string) => {
      if (netz.da && matchId) {
        await antworte({ ackedIds: (await store.load(konto, matchId))?.pending.map((e) => e.id) ?? [] });
      }
      await basis.kick(matchId);
    },
  };
};

/** Antwort des Servers buchen wie der `OutboxSender` (Store, dann Ansicht der Engine). */
async function antworte(antwort: Partial<BatchResolution>): Promise<void> {
  const { store, engine, accountId } = harnessContext();
  await store.resolveBatch(matchCopyKey(accountId, HARNESS_MATCH_ID), { ackedIds: [], rejected: [], reviewIds: [], ...antwort });
  await engine.notifyStoreChange(HARNESS_MATCH_ID);
}

function ohneNetz(): void {
  netz.da = false;
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  act(() => { window.dispatchEvent(new Event('offline')); });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  zu(0);
  netz.da = true;
  localStorage.clear();
  vergesseWiederOffen();
  vergesseQuittierte();
  vi.stubGlobal('requestAnimationFrame', () => 0);
  vi.stubGlobal('cancelAnimationFrame', () => undefined);
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

type User = ReturnType<typeof userEvent.setup>;

async function tor(user: User, seite: 'home' | 'away', ergebnis: string): Promise<void> {
  await user.click(await screen.findByTestId(`goal-button-${seite}`));
  await warteSperre();
  await user.keyboard('{Escape}');
  await waitFor(() => expect(screen.getByTestId('scoreboard-score')).toHaveTextContent(ergebnis));
}

/** Spiel 11, 1:0, bei Spielzeit 3:00 von Hand abgepfiffen. */
async function abgepfiffen(user: User): Promise<void> {
  await anpfiff(user);
  await waitFor(() => expect(zustand()).toHaveTextContent('Live'));
  zu(60_000); await tor(user, 'home', '1:0');
  zu(ABPFIFF_HAND);
  await halte(screen.getByTestId('match-finish-button'));
  await user.click(await screen.findByRole('button', { name: 'Beenden' }));
  await waitFor(() => expect(zustand()).toHaveTextContent('Ende'));
}

/** 20 Sekunden nach dem Abpfiff „Spiel fortsetzen“ → „Fortsetzen“. */
async function fortsetzen(user: User): Promise<void> {
  zu(ABPFIFF_HAND + 20_000);
  await user.click(await screen.findByTestId('match-continue-button'));
  await user.click(within(await screen.findByTestId('resume-finished-dialog')).getByTestId('resume-apply'));
  await waitFor(() => expect(reopens()).toHaveLength(1));
  await waitFor(() => expect(screen.queryByTestId('resume-finished-dialog')).toBeNull());
}

/** Der Abpfiff ist beim Server, danach ist das Netz weg und Tom setzt fort. */
async function fortgesetztOhneNetz(user: User): Promise<void> {
  await abgepfiffen(user);
  ohneNetz();
  await fortsetzen(user);
}

/** Der echte Ausgang schickt, was auf dem Gerät wartet (wie nach „wieder online“); der Server nimmt alles an. */
async function sendeEcht(): Promise<void> {
  const { store, engine, accountId } = harnessContext();
  const echt = new OutboxSender({
    store, clientFormat: 3, deviceId: 'device-1', now: () => Date.now(), serverNow: () => Date.now(),
    api: { appendMatchEvents: async (_matchId, events) => acceptAll(events) },
    timers: { setTimeout: (callback, ms) => setTimeout(callback, ms), clearTimeout: (handle) => { clearTimeout(handle); } },
    requestCatchUp: () => undefined,
    notifyStoreChange: (matchId) => { void engine.notifyStoreChange(matchId); },
  });
  await act(async () => { await echt.start(accountId); });
  echt.stop();
}

const findeHinweis = (): Promise<HTMLElement> => screen.findByTestId('fortsetzen-pruefung', undefined, { timeout: 3000 });

describe('@SL-147 „Spiel fortsetzen“ ohne Netz, der Abpfiff ist schon bei der Datenbank', () => {
  it('[App] @SL-147 zeigt nach etwa 1 Sekunde „Wartet auf Prüfung“ mit dem Grund; nichts sagt „fortgesetzt“', async () => {
    const user = userEvent.setup();
    render(<Harness senderFabrik={netzSender} turnier={SPIEL_11} />);
    await fortgesetztOhneNetz(user);
    expect(hinweis()).toBeNull(); // nicht sofort: kurze Antworten sollen nicht aufblitzen
    const zeile = await findeHinweis();
    expect(zeile).toHaveTextContent('Spiel 11: Wartet auf Prüfung');
    expect(zeile).toHaveTextContent('Kein Netz – die Uhr steht');
    expect(screen.queryByText('Spiel fortgesetzt')).toBeNull();
    expect(screen.queryByTestId('match-continue-button')).toBeNull();
  });

  it('[App] @SL-147 auch die Turnierleitung sieht währenddessen kein „Wieder öffnen“', async () => {
    const user = userEvent.setup();
    const geruest = render(<Harness senderFabrik={netzSender} turnier={SPIEL_11} istLeitung />);
    await fortgesetztOhneNetz(user);
    await findeHinweis();
    // wie im Turnierbetrieb: nach dem Tipp steht „Spiel fortsetzen“ nicht mehr, also ist die Quittung für „Wieder öffnen“ frei
    geruest.rerender(<Harness senderFabrik={netzSender} turnier={SPIEL_11} istLeitung endstandSteht={false} />);
    expect(screen.queryByRole('button', { name: 'Wieder öffnen' })).toBeNull();
    await act(async () => { await antworte({ rejected: [{ event: reopens()[0], code: 'INVALID_TRANSITION', rejectedAt: T0 }] }); });
    expect(await screen.findByRole('button', { name: 'Wieder öffnen' })).toBeInTheDocument();
  });

  it('[App] @SL-147 die Uhr steht: beendet, auch 10 Sekunden später beim Stand des Abpfiffs', async () => {
    const user = userEvent.setup();
    render(<Harness senderFabrik={netzSender} turnier={SPIEL_11} />);
    await fortgesetztOhneNetz(user);
    await findeHinweis();
    zu(ABPFIFF_HAND + 30_000);
    await warteSperre();
    expect(zustand()).toHaveTextContent('Ende');
    expect(zustand()).not.toHaveTextContent('Live');
    expect(stand()?.clock).toMatchObject({ running: false, elapsedMs: 180_000 });
    expect(screen.queryByTestId('match-pause-button')).toBeNull();
  });

  it('[App] @SL-147 Tor, Karte und Foul sind gesperrt, auch am Cockpit vorbei und per Taste; nichts landet im Speicher', async () => {
    const user = userEvent.setup();
    render(<Harness senderFabrik={netzSender} turnier={SPIEL_11} />);
    await fortgesetztOhneNetz(user);
    await findeHinweis();
    const vorher = eintraegeImLog().length;
    expect(screen.queryByTestId('goal-button-home')).toBeNull();
    await user.keyboard('1');
    await user.keyboard('t');
    const { engine, store, sender, accountId } = harnessContext();
    const befehle = new MatchCommands({ engine, store, sender, accountId });
    for (const befehl of [
      () => befehle.goal(HARNESS_MATCH_ID, HARNESS_CTX, 'helper', 'teama', false),
      () => befehle.card(HARNESS_MATCH_ID, HARNESS_CTX, 'helper', 'teama', 'YELLOW_CARD'),
      () => befehle.foul(HARNESS_MATCH_ID, HARNESS_CTX, 'helper', 'teama'),
    ]) {
      await expect(befehl()).rejects.toMatchObject({ detail: { reason: 'CONTINUE_PENDING' } });
    }
    expect(eintraegeImLog()).toHaveLength(vorher);
  });

  it('[App] @SL-147 nimmt die Datenbank an, läuft Spiel 11 weiter und „Spiel fortgesetzt“ steht da', async () => {
    const user = userEvent.setup();
    render(<Harness senderFabrik={netzSender} turnier={SPIEL_11} />);
    await fortgesetztOhneNetz(user);
    await findeHinweis();
    await act(async () => { await antworte({ ackedIds: [reopens()[0].id] }); });
    await waitFor(() => expect(zustand()).toHaveTextContent('Live'));
    expect(hinweis()).toBeNull();
    expect(await screen.findByText('Spiel 11 fortgesetzt')).toBeInTheDocument();
    expect(screen.getByTestId('goal-button-home')).toBeInTheDocument();
  });

  it('[App] @SL-258 legt die Datenbank es zur Klärung ab, bleibt Spiel 11 beendet; „Verstanden“ räumt die Zeile ab', async () => {
    const user = userEvent.setup();
    render(<Harness senderFabrik={netzSender} turnier={SPIEL_11} />);
    await fortgesetztOhneNetz(user);
    await act(async () => { await antworte({ reviewIds: [reopens()[0].id], reviewReasons: { [reopens()[0].id]: { code: 'AFTER_END' } } }); });
    const zeile = await findeHinweis();
    expect(zeile).toHaveTextContent('Spiel 11 bleibt beendet – wartet auf Prüfung');
    expect(zeile).toHaveTextContent('Turnierleitung');
    expect(zeile).toHaveTextContent('zum Beispiel weil es zu spät ankam oder das Folgespiel läuft');
    expect(zustand()).toHaveTextContent('Ende');
    await user.click(within(zeile).getByTestId('fortsetzen-pruefung-verstanden'));
    expect(hinweis()).toBeNull();
  });

  it.each([
    ['zu spät', 'FORBIDDEN_ACTOR', { reason: 'CONTINUE_WINDOW_EXPIRED' }, 'zu spät angekommen'],
    ['anderes Gerät', 'NOT_CONTROLLER', { reason: 'OTHER_DEVICE' }, 'Ein anderes Gerät leitet das Feld'],
    ['anderer Grund', 'INVALID_TRANSITION', undefined, 'nicht angenommen'],
  ])('[App] @SL-147 lehnt die Datenbank ab (%s), bleibt Spiel 11 beendet; Grund und Weg stehen da', async (_name, code, detail, grund) => {
    const user = userEvent.setup();
    render(<Harness senderFabrik={netzSender} turnier={SPIEL_11} />);
    await fortgesetztOhneNetz(user);
    await act(async () => { await antworte({ rejected: [{ event: reopens()[0], code, ...(detail ? { detail } : {}), rejectedAt: T0 }] }); });
    const zeile = await findeHinweis();
    expect(zeile).toHaveTextContent('Spiel 11 bleibt beendet');
    expect(zeile).toHaveTextContent(grund);
    expect(zeile).toHaveTextContent('Turnierleitung');
    expect(zustand()).toHaveTextContent('Ende');
    expect(screen.queryByText('Spiel fortgesetzt')).toBeNull();
  });

  it('[App] @SL-147 @SL-269 zeigt das Cockpit schon das nächste Spiel, steht die Zeile zu Spiel 11 auch dort', async () => {
    const user = userEvent.setup();
    const geruest = render(<Harness senderFabrik={netzSender} turnier={SPIEL_11} />);
    await fortgesetztOhneNetz(user);
    geruest.rerender(<Harness senderFabrik={netzSender} turnier={SPIEL_11} zeigeFolgespiel />);
    expect(await findeHinweis()).toHaveTextContent('Spiel 11: Wartet auf Prüfung');
    expect(screen.queryByTestId('match-continue-row')).toBeNull();
  });
});

/** 6:00, ein Abschnitt: endet durch Ablauf der Spielzeit. */
const SPIEL_6 = { ...SPIEL_11, groupPhaseGameDuration: 6, gamePeriods: 1, halftimeBreak: 0 };

describe('@SL-074 @SL-147 Ende durch Ablauf, Restzeit eingestellt, Netz weg', () => {
  it('[App] @SL-074 nach 45 s Warten läuft Spiel 11 mit der Restzeit 1:00 weiter', async () => {
    const user = userEvent.setup();
    render(<Harness senderFabrik={netzSender} turnier={SPIEL_6} />);
    await anpfiff(user);
    await waitFor(() => expect(zustand()).toHaveTextContent('Live'));
    zu(360_000);
    await waitFor(() => expect(zustand()).toHaveTextContent('Ende'));
    ohneNetz();
    zu(380_000);
    await user.click(await screen.findByTestId('match-continue-button'));
    const dialog = await screen.findByTestId('resume-finished-dialog');
    expect(within(dialog).getByTestId('resume-rest-stepper')).toHaveTextContent('1:00');
    await user.click(within(dialog).getByTestId('resume-apply'));
    await findeHinweis();
    zu(425_000);
    await sendeEcht();
    await warteSperre();
    await waitFor(() => expect(zustand()).toHaveTextContent('Live'));
    expect(zustand()).not.toHaveTextContent('Ende');
    expect(screen.getByTestId('scoreboard-clock-rest')).toHaveTextContent('1:00');
  });
});

describe('@SL-147 Fixrunde 1: Nebenwege', () => {
  it.each([
    ['„Nächstes Spiel“ ist schon gezeigt und noch nicht angepfiffen', true],
    ['Spiel 11 ist gezeigt', false],
  ])('[App] @SL-147 Annahme, während %s: die Meldung nennt Spiel 11, das Cockpit steht dort', async (_name, folge) => {
    const user = userEvent.setup();
    const onFortgesetzt = vi.fn();
    const geruest = render(<Harness senderFabrik={netzSender} turnier={SPIEL_11} onFortgesetzt={onFortgesetzt} />);
    await fortgesetztOhneNetz(user);
    geruest.rerender(<Harness senderFabrik={netzSender} turnier={SPIEL_11} onFortgesetzt={onFortgesetzt} zeigeFolgespiel={folge} />);
    await findeHinweis();
    onFortgesetzt.mockClear();
    await act(async () => { await antworte({ ackedIds: [reopens()[0].id] }); });
    expect(await screen.findByText('Spiel 11 fortgesetzt')).toBeInTheDocument();
    await waitFor(() => expect(zustand()).toHaveTextContent('Live'));
    expect(onFortgesetzt.mock.calls).toEqual(folge ? [[HARNESS_MATCH_ID]] : []);
  });

  it('[App] @SL-147 beim Warten gibt es weder „Korrigieren“ noch den Stift; nach der Antwort wieder', async () => {
    const user = userEvent.setup();
    render(<Harness senderFabrik={netzSender} turnier={SPIEL_11} istLeitung onKorrigieren={vi.fn()} />);
    await abgepfiffen(user);
    expect(screen.getByTestId('match-correct-button')).toBeInTheDocument();
    ohneNetz();
    await fortsetzen(user);
    await findeHinweis();
    expect(screen.queryByTestId('match-correct-button')).toBeNull();
    expect(screen.queryAllByRole('button', { name: /bearbeiten/i })).toHaveLength(0);
    await act(async () => { await antworte({ rejected: [{ event: reopens()[0], code: 'INVALID_TRANSITION', rejectedAt: T0 }] }); });
    expect(await screen.findByTestId('match-correct-button')).toBeInTheDocument();
  });

  it.each([
    ['Turnierleitung', true, 'Mit „Wieder öffnen“ geht es weiter.'],
    ['Helfer', false, 'Korrektur über die Turnierleitung.'],
  ])('[App] @SL-147 abgelehnt, Gerät der Rolle %s: der Weg passt zur Rolle', async (_name, leitung, weg) => {
    const user = userEvent.setup();
    const geruest = render(<Harness senderFabrik={netzSender} turnier={SPIEL_11} istLeitung={leitung} />);
    await fortgesetztOhneNetz(user);
    geruest.rerender(<Harness senderFabrik={netzSender} turnier={SPIEL_11} istLeitung={leitung} endstandSteht={false} />);
    await act(async () => { await antworte({ rejected: [{ event: reopens()[0], code: 'FORBIDDEN_ACTOR', detail: { reason: 'CONTINUE_WINDOW_EXPIRED' }, rejectedAt: T0 }] }); });
    const zeile = await findeHinweis();
    expect(zeile).toHaveTextContent(`zu spät angekommen. ${weg}`);
  });

  it('[App] @SL-147 abgelehnt, Leitung, das Cockpit zeigt schon das nächste Spiel: der Weg führt in den Spielplan', async () => {
    const user = userEvent.setup();
    const geruest = render(<Harness senderFabrik={netzSender} turnier={SPIEL_11} istLeitung />);
    await fortgesetztOhneNetz(user);
    geruest.rerender(<Harness senderFabrik={netzSender} turnier={SPIEL_11} istLeitung zeigeFolgespiel />);
    await act(async () => { await antworte({ rejected: [{ event: reopens()[0], code: 'FORBIDDEN_ACTOR', detail: { reason: 'CONTINUE_WINDOW_EXPIRED' }, rejectedAt: T0 }] }); });
    expect(await findeHinweis()).toHaveTextContent('Das Ergebnis lässt sich im Spielplan mit „Ergebnis korrigieren“ ändern.');
  });
});

describe('@SL-147 Ohne wartende Prüfung läuft das Spiel wie bisher sofort weiter', () => {
  it('[App] @SL-147 wartet auch der Abpfiff noch auf dem Gerät: Spiel 11 läuft sofort, Tore gehen', async () => {
    const user = userEvent.setup();
    render(<Harness senderFabrik={netzSender} turnier={SPIEL_11} />);
    ohneNetz();
    await abgepfiffen(user);
    await fortsetzen(user);
    await waitFor(() => expect(zustand()).toHaveTextContent('Live'));
    expect(await screen.findByText('Spiel fortgesetzt')).toBeInTheDocument();
    await warteSperre();
    await tor(user, 'away', '1:1');
    expect(hinweis()).toBeNull();
  });

  it('[App] @SL-147 ohne Konto läuft Spiel 11 sofort weiter', async () => {
    const user = userEvent.setup();
    render(<Harness gastKonto turnier={SPIEL_11} />);
    ohneNetz();
    await abgepfiffen(user);
    await fortsetzen(user);
    await waitFor(() => expect(zustand()).toHaveTextContent('Live'));
    expect(hinweis()).toBeNull();
  });
});
