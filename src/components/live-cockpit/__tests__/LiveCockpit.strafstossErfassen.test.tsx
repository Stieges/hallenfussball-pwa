/**
 * @SL-103, @SL-104, @SL-053, @OB-009 (Befund C-KO-ENTSCHEIDUNG-HAENGT), Ebene [App]: Im Zustand „Strafstoßschießen“ erfasst Tom jeden Schuss im Cockpit
 * (Dialog `PenaltyShootoutDialog`), der Stand kommt aus der Engine-Ansicht (`useEnginePhase`, hier gemockt), das Ende geht als Ergebnis raus.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { initRealDeI18n } from '../../../test/realDeI18n';
import { LiveCockpit } from '../LiveCockpit';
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

function strafstoss(results: Record<string, boolean[]>, winner: string | null = null): PhaseView {
  const kicks = { [NORD]: results[NORD].length, [OST]: results[OST].length };
  const goals = { [NORD]: results[NORD].filter(Boolean).length, [OST]: results[OST].filter(Boolean).length };
  const nextTeam = winner !== null ? null : kicks[NORD] <= kicks[OST] ? NORD : OST;
  return makePhaseView({ status: 'shootout', phase: 'shootout', shootout: { kicks, goals, results, winner, nextTeam } });
}

function zeige(view: PhaseView, handler: Record<string, unknown> = {}) {
  aktuelleView = view;
  const props = makeProps(makeLiveMatch({ status: 'PAUSED', homeScore: 1, awayScore: 1 }), {
    onRecordPenaltyShot: vi.fn(), onRecordPenaltyResult: vi.fn(), ...handler,
  });
  render(<LiveCockpit {...props} />);
  return props;
}

beforeEach(() => { aktuelleView = null; Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 1280 }); });

describe('@SL-103 [App] Strafstoßschießen im Cockpit: jeder Schuss wird erfasst', () => {
  it('@SL-103 Beginn: der Dialog „Strafstoßschießen“ steht offen, FC Nord schießt zuerst; „Treffer“ geht als Schuss von FC Nord raus', async () => {
    const props = zeige(strafstoss({ [NORD]: [], [OST]: [] }));
    expect(screen.getByTestId('penalty-shootout-dialog')).toBeInTheDocument();
    expect(screen.getByText('FC Nord', { selector: 'strong' })).toBeInTheDocument();
    await userEvent.click(screen.getByTestId('penalty-shot-scored'));
    expect(props.onRecordPenaltyShot).toHaveBeenCalledWith('match-11', 'home', true);
  });

  it('@SL-103 nach „Treffer FC Nord“ zeigt das Cockpit 1:0 und SV Süd als nächstes Team; „Fehlschuss“ geht als Schuss von SV Süd raus', async () => {
    const props = zeige(strafstoss({ [NORD]: [true], [OST]: [] }));
    expect(screen.getByTestId('penalty-score-home')).toHaveTextContent('1');
    expect(screen.getByTestId('penalty-score-away')).toHaveTextContent('0');
    expect(screen.getByText('SV Süd', { selector: 'strong' })).toBeInTheDocument();
    await userEvent.click(screen.getByTestId('penalty-shot-missed'));
    expect(props.onRecordPenaltyShot).toHaveBeenCalledWith('match-11', 'away', false);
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
