/**
 * @SL-103, @SL-104, @SL-053, @OB-009 (Befund C-KO-ENTSCHEIDUNG-HAENGT), Ebene [App]: Im Zustand „Strafstoßschießen“ erfasst Tom jeden Schuss im Cockpit
 * (Dialog `PenaltyShootoutDialog`), der Stand kommt aus der Engine-Ansicht (`useEnginePhase`, hier gemockt), das Ende geht als Ergebnis raus.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { initRealDeI18n } from '../../../test/realDeI18n';
import { LiveCockpit } from '../LiveCockpit';
import { DOPPELTIPP_SPERRE_MS } from '../model/doppeltippSperre';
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

function strafstoss(results: Record<string, boolean[]>, winner: string | null = null, nummern: Record<string, (number | undefined)[]> = {}): PhaseView {
  const kicks = { [NORD]: results[NORD].length, [OST]: results[OST].length };
  const goals = { [NORD]: results[NORD].filter(Boolean).length, [OST]: results[OST].filter(Boolean).length };
  const nextTeam = winner !== null ? null : kicks[NORD] <= kicks[OST] ? NORD : OST;
  const entries = Array.from({ length: Math.max(results[NORD].length, results[OST].length) }, (_, i) => [NORD, OST].flatMap((team) => (i < results[team].length
    ? [{ id: `${team}-${i}`, teamId: team, scored: results[team][i], ...(nummern[team]?.[i] !== undefined ? { shooterNumber: nummern[team][i] } : {}) }] : [])))
    .flat(); // Reihenfolge der Abgabe: abwechselnd Nord, Ost
  return makePhaseView({ status: 'shootout', phase: 'shootout', shootout: { kicks, goals, results, entries, shooters: 3, winner, nextTeam } });
}

function zeige(view: PhaseView, handler: Record<string, unknown> = {}) {
  aktuelleView = view;
  const props = makeProps(makeLiveMatch({ status: 'PAUSED', homeScore: 1, awayScore: 1, awayTeam: { id: OST, name: 'SC Ost' } }), {
    onRecordPenaltyShot: vi.fn(), onRecordPenaltyResult: vi.fn(), ...handler,
  });
  render(<LiveCockpit {...props} />);
  return props;
}

// Feste Uhr für die Doppeltipp-Sperre (@SL-289): der Abstand zweier Tipps ist allein `vergehe`, nicht die Rechnerlast.
let vergangen = 0;
const vergehe = (ms: number): void => { vergangen += ms; };
beforeEach(() => {
  aktuelleView = null; Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 1280 });
  const t0 = Date.now();
  vi.spyOn(Date, 'now').mockImplementation(() => t0 + vergangen);
});
afterEach(() => { vi.restoreAllMocks(); vergangen = 0; });

describe('@SL-103 [App] Strafstoßschießen im Cockpit: jeder Schuss wird erfasst', () => {
  it('@SL-103 Beginn: der Dialog „Strafstoßschießen“ steht offen, FC Nord schießt zuerst; „Treffer“ geht als Schuss von FC Nord raus', async () => {
    const props = zeige(strafstoss({ [NORD]: [], [OST]: [] }));
    expect(screen.getByTestId('penalty-shootout-dialog')).toBeInTheDocument();
    expect(screen.getByText('FC Nord', { selector: 'strong' })).toBeInTheDocument();
    await userEvent.click(screen.getByTestId('penalty-shot-scored'));
    expect(props.onRecordPenaltyShot).toHaveBeenCalledWith('match-11', 'home', true, undefined);
  });

  it('@SL-103 nach „Treffer FC Nord“ zeigt das Cockpit 1:0 und SC Ost als nächstes Team; „Fehlschuss“ geht als Schuss von SC Ost raus', async () => {
    const props = zeige(strafstoss({ [NORD]: [true], [OST]: [] }));
    expect(screen.getByTestId('penalty-score-home')).toHaveTextContent('1');
    expect(screen.getByTestId('penalty-score-away')).toHaveTextContent('0');
    expect(screen.getByText('SC Ost', { selector: 'strong' })).toBeInTheDocument();
    await userEvent.click(screen.getByTestId('penalty-shot-missed'));
    expect(props.onRecordPenaltyShot).toHaveBeenCalledWith('match-11', 'away', false, undefined);
  });

  it('@SL-103 Der Stand im Dialog ist der Stand der Engine: ein Schuss, den die Engine nicht angenommen hat, steht nicht in der Tabelle', async () => {
    zeige(strafstoss({ [NORD]: [], [OST]: [] }));
    await userEvent.click(screen.getByTestId('penalty-shot-scored'));
    expect(screen.getByTestId('penalty-score-home')).toHaveTextContent('0');
  });

  it('@SL-103 Schließt Tom den Dialog, bleibt das Strafstoßschießen sichtbar (Stand + „Schüsse erfassen“), keine Torknöpfe; ein Tipp öffnet den Dialog wieder', async () => {
    zeige(strafstoss({ [NORD]: [true], [OST]: [false] }));
    await userEvent.click(screen.getByTestId('penalty-cancel'));
    expect(screen.queryByTestId('penalty-shootout-dialog')).toBeNull();
    expect(screen.queryByTestId('goal-button-home')).toBeNull();
    expect(screen.getByTestId('strafstoss-flaeche')).toHaveTextContent('1 : 0');
    await userEvent.click(screen.getByTestId('penalty-open'));
    expect(screen.getByTestId('penalty-shootout-dialog')).toBeInTheDocument();
  });
});

describe('@SL-104 [App] Steht der Sieger fest, bietet das Cockpit keinen weiteren Schuss an', () => {
  it('@SL-104 FC Nord führt nach je 4 Schüssen 4:2: kein „Treffer“/„Fehlschuss“ mehr, „beenden“ meldet 4:2 als Ergebnis', async () => {
    const props = zeige(strafstoss({ [NORD]: [true, true, true, true], [OST]: [true, false, true, false] }, NORD));
    expect(screen.queryByTestId('penalty-shot-scored')).toBeNull();
    expect(screen.queryByTestId('penalty-shot-missed')).toBeNull();
    await userEvent.click(screen.getByTestId('penalty-finish'));
    expect(props.onRecordPenaltyResult).toHaveBeenCalledWith('match-11', 4, 2);
  });

  it('@SL-104 Gegenbeispiel: ohne Sieger gibt es kein „beenden“', () => {
    zeige(strafstoss({ [NORD]: [true], [OST]: [false] }));
    expect(screen.queryByTestId('penalty-finish')).toBeNull();
  });
});

describe('@OB-009 [App] ohne Erfassungs-Handler bleibt alles wie bisher', () => {
  it('@SL-103 Gegenbeispiel: ohne onRecordPenaltyShot keine Strafstoß-Fläche und kein Dialog', () => {
    aktuelleView = strafstoss({ [NORD]: [], [OST]: [] });
    render(<LiveCockpit {...makeProps(makeLiveMatch({ status: 'PAUSED' }))} />);
    expect(screen.queryByTestId('penalty-shootout-dialog')).toBeNull();
    expect(screen.queryByTestId('strafstoss-flaeche')).toBeNull();
  });
});

describe('@OB-009 @SL-053 [App] Bei offener Entscheidung steht kein Banner ohne Knöpfe über dem Blatt „Wie wird entschieden?“', () => {
  it('@OB-009 Halbfinale 1 steht 1:1, das Cockpit bietet die Entscheidung an: kein sperrendes Banner, „Entscheidung wählen“ öffnet das Blatt mit drei Wegen', async () => {
    aktuelleView = makePhaseView({ status: 'decision_pending', tiebreakMode: null });
    const onChooseTiebreak = vi.fn();
    render(<LiveCockpit {...makeProps(makeLiveMatch({ status: 'PAUSED', homeScore: 1, awayScore: 1, awaitingTiebreakerChoice: true }), { onChooseTiebreak })} />);
    expect(screen.queryByTestId('tiebreaker-banner')).toBeNull();
    await userEvent.click(screen.getByTestId('match-tiebreak-button'));
    await userEvent.click(screen.getByTestId('tiebreak-shootout'));
    expect(onChooseTiebreak).toHaveBeenCalledWith('match-11', 'shootout');
  });

  it('@OB-009 Gegenbeispiel: ohne Wahl-Handler (alter Weg über onStartOvertime …) bleibt das Banner mit seinen Knöpfen', () => {
    aktuelleView = makePhaseView({ status: 'decision_pending', tiebreakMode: null });
    render(<LiveCockpit {...makeProps(makeLiveMatch({ status: 'PAUSED', homeScore: 1, awayScore: 1, awaitingTiebreakerChoice: true }), { onStartPenaltyShootout: vi.fn() })} />);
    expect(screen.getByTestId('tiebreaker-banner')).toBeInTheDocument();
  });
});

describe('@SL-103 [App] Schützennummer, Eintragsliste und nächstes Team', () => {
  it('@SL-103 „Treffer“ mit der Nummer 7 geht mit der Nummer raus; ohne Nummer geht der Schuss ohne Nummer raus', async () => {
    const props = zeige(strafstoss({ [NORD]: [], [OST]: [] }));
    await userEvent.type(screen.getByTestId('penalty-shooter-number'), '7');
    await userEvent.click(screen.getByTestId('penalty-shot-scored'));
    expect(props.onRecordPenaltyShot).toHaveBeenLastCalledWith('match-11', 'home', true, 7);
    expect(screen.getByTestId('penalty-shooter-number')).toHaveValue('');
    vergehe(DOPPELTIPP_SPERRE_MS + 1);
    await userEvent.click(screen.getByTestId('penalty-shot-missed'));
    expect(props.onRecordPenaltyShot).toHaveBeenLastCalledWith('match-11', 'home', false, undefined);
  });

  it('@SL-103 nach „Treffer FC Nord #7“ und „Fehlschuss SC Ost“: Stand 1:0, die Punktreihe zeigt „Treffer FC Nord, #7“ und „Fehlschuss SC Ost“, FC Nord ist wieder am Schuss', () => {
    zeige(strafstoss({ [NORD]: [true], [OST]: [false] }, null, { [NORD]: [7] }));
    expect(screen.getByTestId('penalty-score-home')).toHaveTextContent('1');
    expect(screen.getByTestId('penalty-score-away')).toHaveTextContent('0');
    expect(screen.getByTestId('penalty-shot-1-home')).toHaveAccessibleName('Treffer FC Nord, #7');
    expect(screen.getByTestId('penalty-shot-1-home-nr')).toHaveTextContent('7');
    expect(screen.getByTestId('penalty-shot-1-away')).toHaveAccessibleName('Fehlschuss SC Ost');
    expect(screen.getByText('FC Nord', { selector: 'strong' })).toBeInTheDocument();
  });

  it('@SL-103 Gegenbeispiel: es gibt keinen Verlaufskasten mehr, auch nicht in der Fläche hinter dem Dialog', async () => {
    zeige(strafstoss({ [NORD]: [true], [OST]: [false] }, null, { [NORD]: [7] }));
    expect(screen.queryByTestId('penalty-log')).toBeNull();
    await userEvent.click(screen.getByTestId('penalty-close'));
    expect(screen.queryByTestId('strafstoss-eintraege')).toBeNull();
  });

  it('@SL-103 Das Schließen-X lässt Stand und „Schüsse erfassen“ stehen; das Wieder-Öffnen zeigt alle Schüsse', async () => {
    zeige(strafstoss({ [NORD]: [true, false], [OST]: [false, true] }, null, { [NORD]: [7] }));
    await userEvent.click(screen.getByTestId('penalty-close'));
    expect(screen.queryByTestId('penalty-shootout-dialog')).toBeNull();
    expect(screen.getByTestId('strafstoss-flaeche')).toHaveTextContent('1 : 1');
    expect(screen.getByTestId('penalty-open')).toBeInTheDocument();
    await userEvent.click(screen.getByTestId('penalty-open'));
    expect(['1-home', '1-away', '2-home', '2-away'].map((k) => screen.getByTestId(`penalty-shot-${k}`).getAttribute('data-state'))).toEqual(['scored', 'missed', 'missed', 'scored']);
    expect(screen.getByTestId('penalty-shot-1-home-nr')).toHaveTextContent('7');
  });

  it('@SL-103 Die Tabelle hat so viele Runden wie die Spielregel Schützen nennt (3), nicht fest 5', () => {
    zeige(strafstoss({ [NORD]: [true], [OST]: [] }));
    expect(screen.getByTestId('penalty-shot-3-home')).toBeInTheDocument();
    expect(screen.queryByTestId('penalty-shot-4-home')).toBeNull();
  });

  it('@SL-103 „Letzten Schuss korrigieren“ steht nur da, wenn es einen Schuss gibt und ein Rückgängig-Weg besteht', () => {
    zeige(strafstoss({ [NORD]: [true], [OST]: [] }));
    expect(screen.queryByTestId('penalty-undo')).toBeNull();
  });
});

describe('@SL-103 [App] Ein Doppeltipp ergibt genau einen Schuss', () => {
  it('@SL-103 zwei schnelle Tipps auf „Treffer“ schicken einen Schuss; solange er unterwegs ist, sind die Tasten gesperrt; danach geht der nächste', async () => {
    let fertig: () => void = () => undefined;
    const unterwegs = new Promise<void>((resolve) => { fertig = resolve; });
    const props = zeige(strafstoss({ [NORD]: [], [OST]: [] }), { onRecordPenaltyShot: vi.fn(() => unterwegs) });
    const treffer = screen.getByTestId('penalty-shot-scored');
    await userEvent.dblClick(treffer);
    expect(props.onRecordPenaltyShot).toHaveBeenCalledTimes(1);
    expect(treffer).toBeDisabled();
    expect(screen.getByTestId('penalty-shot-missed')).toBeDisabled();
    fertig();
    await waitFor(() => { expect(screen.getByTestId('penalty-shot-scored')).toBeEnabled(); });
    vergehe(DOPPELTIPP_SPERRE_MS + 1);
    await userEvent.click(screen.getByTestId('penalty-shot-scored'));
    expect(props.onRecordPenaltyShot).toHaveBeenCalledTimes(2);
  });
});

describe('@SL-104 [App] Steht der Sieger fest, endet das Strafstoßschießen von selbst (Präzisierung 18.10.)', () => {
  // Ereignis-IDs der Ansicht: `${team}-${Runde-1}`; der entscheidende Schuss ist `fc-nord-2` (Nord trifft zum dritten Mal, Ost verschoss zweimal)
  const vorher = strafstoss({ [NORD]: [true, true], [OST]: [false, false] });
  const nachher = strafstoss({ [NORD]: [true, true, true], [OST]: [false, false] }, NORD);
  const ENTSCHEIDEND = `${NORD}-2`;

  function zeigeWechsel(onRecordPenaltyShot: () => Promise<string | null>) {
    aktuelleView = vorher;
    const props = makeProps(makeLiveMatch({ status: 'PAUSED', homeScore: 1, awayScore: 1, awayTeam: { id: OST, name: 'SC Ost' } }), { onRecordPenaltyShot: vi.fn(onRecordPenaltyShot), onRecordPenaltyResult: vi.fn() });
    const { rerender } = render(<LiveCockpit {...props} />);
    const zeigeNachher = (): void => { aktuelleView = nachher; rerender(<LiveCockpit {...props} />); rerender(<LiveCockpit {...props} />); };
    return { props, zeigeNachher };
  }

  it('@SL-104 der eigene, angenommene Schuss entscheidet: das Gerät sendet das Ende selbst, einmal – auch bei geschlossenem Dialog', async () => {
    const { props, zeigeNachher } = zeigeWechsel(async () => ENTSCHEIDEND);
    await userEvent.click(screen.getByTestId('penalty-shot-scored'));
    await userEvent.click(screen.getByTestId('penalty-cancel'));
    zeigeNachher();
    await waitFor(() => { expect(props.onRecordPenaltyResult).toHaveBeenCalledTimes(1); });
    expect(props.onRecordPenaltyResult).toHaveBeenCalledWith('match-11', 0, 0);
  });

  it('@SL-104 die Ansicht mit Sieger kommt vor der Antwort der Engine: das Ende geht trotzdem genau einmal raus', async () => {
    let antwort: (id: string) => void = () => undefined;
    const { props, zeigeNachher } = zeigeWechsel(() => new Promise<string | null>((resolve) => { antwort = resolve; }));
    await userEvent.click(screen.getByTestId('penalty-shot-scored'));
    zeigeNachher();
    expect(props.onRecordPenaltyResult).not.toHaveBeenCalled();
    antwort(ENTSCHEIDEND);
    await waitFor(() => { expect(props.onRecordPenaltyResult).toHaveBeenCalledTimes(1); });
  });

  it('@SL-104 Gegenbeispiel Mehrgerät: dieses Gerät hat früher geschossen, den entscheidenden Schuss hat ein anderes Gerät abgegeben – kein zweites Ende', async () => {
    const { props, zeigeNachher } = zeigeWechsel(async () => `${NORD}-0`);
    await userEvent.click(screen.getByTestId('penalty-shot-scored'));
    zeigeNachher();
    await waitFor(() => { expect(screen.getByTestId('penalty-shootout-dialog')).toBeInTheDocument(); });
    expect(props.onRecordPenaltyResult).not.toHaveBeenCalled();
  });

  it('@SL-104 Gegenbeispiel: der eigene Schuss wurde abgelehnt – ein Sieger durch ein anderes Gerät löst kein Ende aus', async () => {
    const { props, zeigeNachher } = zeigeWechsel(async () => null);
    await userEvent.click(screen.getByTestId('penalty-shot-scored'));
    await waitFor(() => { expect(screen.getByTestId('penalty-shot-scored')).toBeEnabled(); });
    zeigeNachher();
    expect(props.onRecordPenaltyResult).not.toHaveBeenCalled();
  });

  it('@SL-104 Gegenbeispiel: Sieger steht schon beim Öffnen (Neuladen) – das Cockpit sendet nichts von selbst, der Knopf „beenden“ bleibt', () => {
    const props = zeige(nachher);
    expect(props.onRecordPenaltyResult).not.toHaveBeenCalled();
    expect(screen.getByTestId('penalty-finish')).toBeInTheDocument();
  });

  it('@SL-104 Gegenbeispiel: dieses Gerät hat nie geschossen, ein anderes entscheidet – kein Ende von diesem Gerät', async () => {
    aktuelleView = vorher;
    const props = makeProps(makeLiveMatch({ status: 'PAUSED', homeScore: 1, awayScore: 1 }), { onRecordPenaltyShot: vi.fn(), onRecordPenaltyResult: vi.fn() });
    const { rerender } = render(<LiveCockpit {...props} />);
    await waitFor(() => { expect(screen.getByTestId('penalty-shot-scored')).toBeEnabled(); });
    aktuelleView = nachher;
    rerender(<LiveCockpit {...props} />);
    expect(props.onRecordPenaltyResult).not.toHaveBeenCalled();
  });
});
