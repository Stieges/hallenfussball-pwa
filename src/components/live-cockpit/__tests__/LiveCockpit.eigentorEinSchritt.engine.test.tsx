/**
 * @SL-022 (@SL-191): Ein Eigentor zählt nie doppelt und kostet nie ein Tor. Rücknahme des gezählten Tors und Eigentor gehen als EIN
 * Speichervorgang; scheitert er, steht das Tor und die Auswahl bietet „Eigentor“ wieder an. Echte Engine (fake-indexeddb), echte
 * Verdrahtung; die Störung sitzt am Gerätespeicher. Ausgang jedes Tests: 1:0 für FC Alpha, dann „Tor“ FC Alpha (2:0), dann „Eigentor (SV Beta)“.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { initRealDeI18n } from '../../../test/realDeI18n';
import { LocalStoreFullError, MatchCommandRejectedError } from '../../../core/match/client';
import type { EngineEvent } from '../../../core/match';
import { Harness } from './engineHarness';
import { anpfiff, detailsVon, eintraegeImLog, harnessContext, toreImLog, warteSperre } from './engineHarnessSupport';
import { T0 } from './enginePhaseFixture';

vi.unmock('i18next');
vi.unmock('react-i18next');
await initRealDeI18n();

const toast = vi.hoisted(() => ({ showWarning: vi.fn(), showError: vi.fn(), showInfo: vi.fn() }));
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
vi.mock('../../../components/ui/Toast/ToastContext', () => ({ useToast: () => toast }));

const SPEICHER_VOLL = 'Der Gerätespeicher ist voll. Bitte Speicherplatz freigeben.';
const ABGELEHNT = 'Diese Aktion ist gerade nicht möglich.';
const stand = (): HTMLElement => screen.getByTestId('scoreboard-score');
const picker = () => within(screen.getByTestId('number-picker'));
const eigentorKnopf = () => picker().queryByRole('button', { name: 'Eigentor (SV Beta)' });
const vomTyp = (type: EngineEvent['type']): EngineEvent[] => eintraegeImLog().filter((e) => e.type === type);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(T0);
  vi.stubGlobal('requestAnimationFrame', () => 0);
  vi.stubGlobal('cancelAnimationFrame', () => undefined);
  toast.showError.mockClear();
  toast.showWarning.mockClear();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** 1:0 für FC Alpha, dann ein zweiter Tipp auf „Tor“ FC Alpha (2:0) mit offener Nummernauswahl. */
async function bisZurAuswahl(): Promise<ReturnType<typeof userEvent.setup>> {
  const user = userEvent.setup();
  render(<Harness />);
  await anpfiff(user);
  await waitFor(() => expect(screen.getByTestId('scoreboard-state')).toHaveTextContent('Live'));
  await user.click(screen.getByTestId('goal-button-home'));
  await warteSperre();
  await user.keyboard('{Escape}');
  await waitFor(() => expect(stand()).toHaveTextContent('1:0'));
  await user.click(screen.getByTestId('goal-button-home'));
  await waitFor(() => expect(stand()).toHaveTextContent('2:0'));
  await warteSperre();
  return user;
}

/** Der nächste Speichervorgang, der einen Eintrag der Art `typ` enthält, scheitert einmal (einzeln oder im Stapel). */
function speichernScheitert(typ: EngineEvent['type'], fehler: Error, erst: Promise<void> = Promise.resolve()): void {
  const store = harnessContext().store;
  const einzeln = store.addPending.bind(store);
  const stapel = store.addPendingBatch.bind(store);
  let offen = true;
  const stoere = async (events: readonly EngineEvent[]): Promise<void> => {
    if (offen && events.some((e) => e.type === typ)) {
      offen = false;
      await erst;
      throw fehler;
    }
  };
  vi.spyOn(store, 'addPending').mockImplementation(async (konto, spiel, event) => { await stoere([event]); await einzeln(konto, spiel, event); });
  vi.spyOn(store, 'addPendingBatch').mockImplementation(async (konto, spiel, events) => { await stoere(events); await stapel(konto, spiel, events); });
}

function schranke(): { warte: Promise<void>; oeffne: () => Promise<void> } {
  let los: () => void = () => undefined;
  const warte = new Promise<void>((resolve) => { los = resolve; });
  return { warte, oeffne: () => act(async () => { los(); await new Promise((fertig) => { setTimeout(fertig, 50); }); }) };
}

describe('@SL-022 Eigentor in einem Schritt', () => {
  it.each<[string, Error, string]>([
    ['Speicher voll', new LocalStoreFullError(), SPEICHER_VOLL],
    ['einmal abgelehnt', new MatchCommandRejectedError('INVALID_TRANSITION'), ABGELEHNT],
  ])('@SL-022 Speichern scheitert (%s): 2:0 bleibt, nichts gespeichert, eine Meldung; der zweite Versuch gibt genau ein Eigentor', async (_fall, fehler, text) => {
    const user = await bisZurAuswahl();
    speichernScheitert('RETRACT', fehler);
    await user.click(eigentorKnopf()!);
    await waitFor(() => expect(screen.getAllByText(text)).toHaveLength(1));
    await waitFor(() => expect(eigentorKnopf()).not.toBeNull());
    expect(stand()).toHaveTextContent('2:0');
    expect(vomTyp('RETRACT')).toHaveLength(0);
    expect(vomTyp('OWN_GOAL')).toHaveLength(0);
    expect(picker().getByRole('heading')).toHaveTextContent('Rückennummer – Tor FC Alpha');
    expect(toast.showError).not.toHaveBeenCalled();
    expect(toast.showWarning).not.toHaveBeenCalled();

    await user.click(eigentorKnopf()!);
    await waitFor(() => expect(vomTyp('OWN_GOAL')).toHaveLength(1));
    await waitFor(() => expect(stand()).toHaveTextContent('2:0'));
    expect(toreImLog()).toHaveLength(1);
  });

  it('@SL-022 die Rücknahme ginge, das Eigentor scheitert: das Tor steht noch (nie 1:0)', async () => {
    const user = await bisZurAuswahl();
    speichernScheitert('OWN_GOAL', new LocalStoreFullError());
    await user.click(eigentorKnopf()!);
    await waitFor(() => expect(screen.getByText(SPEICHER_VOLL)).toBeInTheDocument());
    await waitFor(() => expect(eigentorKnopf()).not.toBeNull());
    expect(stand()).toHaveTextContent('2:0');
    expect(vomTyp('RETRACT')).toHaveLength(0);
    expect(toreImLog()).toHaveLength(2);
  });

  it('@SL-022 nach dem Fehlschlag geht die Nummer an das stehende Tor von FC Alpha', async () => {
    const user = await bisZurAuswahl();
    speichernScheitert('RETRACT', new LocalStoreFullError());
    await user.click(eigentorKnopf()!);
    await waitFor(() => expect(eigentorKnopf()).not.toBeNull());
    await user.click(picker().getByRole('button', { name: '9' }));
    await waitFor(() => expect(detailsVon(toreImLog()[1].id).playerNumber).toBe(9));
  });

  it('@SL-022 Nummer während des laufenden Vorgangs, dann Fehlschlag: keine Nummer am Tor von FC Alpha', async () => {
    const user = await bisZurAuswahl();
    const s = schranke();
    speichernScheitert('OWN_GOAL', new LocalStoreFullError(), s.warte);
    await user.click(eigentorKnopf()!);
    await user.click(picker().getByRole('button', { name: '4' }));
    await s.oeffne();
    await waitFor(() => expect(screen.getByText(SPEICHER_VOLL)).toBeInTheDocument());
    expect(stand()).toHaveTextContent('2:0');
    expect(vomTyp('AMEND')).toHaveLength(0);
    expect(screen.queryByTestId('number-picker')).toBeNull();
  });

  it('@SL-022 neues Tor, während der alte Vorgang scheitert: das neue Tor und seine Auswahl bleiben unberührt', async () => {
    const user = await bisZurAuswahl();
    const s = schranke();
    speichernScheitert('OWN_GOAL', new LocalStoreFullError(), s.warte);
    await user.click(eigentorKnopf()!);
    await user.keyboard('{Escape}');
    await user.click(screen.getByTestId('goal-button-away'));
    await s.oeffne();
    await waitFor(() => expect(stand()).toHaveTextContent('2:1'));
    expect(picker().getByRole('heading')).toHaveTextContent('Rückennummer – Tor SV Beta');
    expect(picker().getByRole('button', { name: 'Eigentor (FC Alpha)' })).toBeInTheDocument();
    await warteSperre();
    await user.click(picker().getByRole('button', { name: '7' }));
    const neu = toreImLog().find((e) => e.teamId === 'teamb')!;
    await waitFor(() => expect(detailsVon(neu.id).playerNumber).toBe(7));
    expect(vomTyp('AMEND')).toHaveLength(1);
  });

  it('@SL-022 Gegenbeispiel: gelingt alles, steht es 2:0 mit „Eigentor SV Beta, #4“, Rücknahme und Eigentor in einem Stapel; @SL-191', async () => {
    const user = await bisZurAuswahl();
    const stapel = vi.spyOn(harnessContext().store, 'addPendingBatch');
    await user.click(eigentorKnopf()!);
    await user.click(picker().getByRole('button', { name: '4' }));
    await waitFor(() => expect(vomTyp('AMEND')).toHaveLength(1));
    expect(stand()).toHaveTextContent('2:0');
    expect(stapel).toHaveBeenCalledTimes(1);
    expect(stapel.mock.calls[0][2].map((e) => e.type)).toEqual(['RETRACT', 'OWN_GOAL']);
    const [eigentor] = vomTyp('OWN_GOAL');
    expect(eigentor.teamId).toBe('teamb');
    expect(detailsVon(eigentor.id).playerNumber).toBe(4);
    expect(toreImLog()).toHaveLength(1);
  });
});
