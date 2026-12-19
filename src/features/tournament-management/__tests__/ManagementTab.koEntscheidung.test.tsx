/**
 * ManagementTab – @OB-009 „Jeder angebotene Knopf der K.-o.-Entscheidung wirkt“ (Befund C-KO-ENTSCHEIDUNG-HAENGT), Ebene [App]:
 *   Gegeben Halbfinale 1 auf Feld 1 steht beim Abpfiff 1:1 · Wenn Tom das Spiel beendet und das Cockpit die Entscheidung anbietet ·
 *   Dann führt jeder angebotene Knopf in seine Entscheidung · Und keiner antwortet mit „folgt in einem späteren Schritt“.
 * Das Cockpit ist ein Stub, der liest, was ManagementTab ihm gibt, und dessen Rückrufe auslöst; geprüft wird, dass sie die Engine-Handler erreichen
 * (Verlängerung, Golden Goal, Strafstoßschießen: TIEBREAK_CHOICE; Schüsse: SHOOTOUT_KICK; Ende: SHOOTOUT_END) und nichts ins Leere läuft.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import type { Tournament } from '../../../types/tournament';
import type { LiveMatch } from '../../../core/models/LiveMatch';
import type { GeneratedSchedule } from '../../../core/generators';

vi.mock('../../../hooks/useActorRole', () => ({ useActorRole: () => 'helper' }));
vi.mock('../../../components/ui/Toast/ToastContext', () => ({
  useToast: () => ({ showError: vi.fn(), showSuccess: vi.fn(), showWarning: vi.fn(), showInfo: vi.fn() }),
}));
vi.mock('../../auth/hooks/useAuth', () => ({ useAuth: () => ({ isAuthenticated: true, user: { id: 'user-1' } }) }));
vi.mock('../../match-engine/useEventAuthors', () => ({ useEventAuthors: () => ({ nameOf: () => null, ownName: null }) }));
vi.mock('../../../lib/sentry', () => ({ captureFeatureError: vi.fn() }));
const rechte = vi.hoisted(() => ({ aktiv: new Set<string>() }));
vi.mock('../../auth/hooks/useCan', () => ({ useCan: (recht: string) => rechte.aktiv.has(recht) }));

type Wahl = 'overtime' | 'goldenGoal' | 'shootout';
vi.mock('../../../components/live-cockpit', () => ({
  LiveCockpit: (props: {
    onChooseTiebreak?: (matchId: string, wahl: Wahl) => void;
    onRecordPenaltyShot?: (matchId: string, team: 'home' | 'away', scored: boolean) => void;
    onRecordPenaltyResult?: (matchId: string, heim: number, gast: number) => void;
  }) => (
    <div data-testid="cockpit-stub">
      {(['overtime', 'goldenGoal', 'shootout'] as const).map((wahl) => (
        <button key={wahl} type="button" data-testid={`wahl-${wahl}`} onClick={() => { props.onChooseTiebreak?.('hf1', wahl); }}>{wahl}</button>
      ))}
      <button type="button" data-testid="schuss-heim" onClick={() => { props.onRecordPenaltyShot?.('hf1', 'home', true); }}>Schuss</button>
      <button type="button" data-testid="ende" onClick={() => { props.onRecordPenaltyResult?.('hf1', 4, 2); }}>Ende</button>
    </div>
  ),
}));
vi.mock('../../../hooks/useMatchSound', () => ({
  useMatchSound: () => ({ play: vi.fn(), stop: vi.fn(), testPlay: vi.fn(), activate: vi.fn(), isPlaying: false, isLoading: false, isReady: true, isActivated: true, error: null }),
}));
vi.mock('../../auth/hooks/useTournamentMembers', () => ({
  useTournamentMembers: () => ({ members: [], isLoading: false, error: null, checkCanEditMatch: () => true, canEditResults: () => true }),
}));

const HOME = { id: 'team-a', name: 'FC Nord' };
const AWAY = { id: 'team-b', name: 'SG Mitte' };
const handler = vi.hoisted(() => ({
  handleChooseTiebreak: vi.fn(), handleRecordShot: vi.fn(), handleEndShootout: vi.fn(),
}));
let mockLiveMatches = new Map<string, LiveMatch>();
vi.mock('../../../hooks/useCockpitExecution', () => ({
  useCockpitExecution: () => ({
    liveMatches: mockLiveMatches,
    getLiveMatchData: vi.fn(),
    handleStart: vi.fn(), handlePause: vi.fn(), handleResume: vi.fn(), handleFinish: vi.fn(), handleGoal: vi.fn(), handleTimePenalty: vi.fn(),
    handleCard: vi.fn(), handleSubstitution: vi.fn(), handleFoul: vi.fn(),
    hasRunningMatch: () => undefined,
    ...handler,
  }),
}));

import { ManagementTab } from '../ManagementTab';
import { testTeamSlot } from '../../../test/matchSlotFixtures';
import { MatchEngineContext, type MatchEngineContextValue } from '../../match-engine/matchEngineContextInstance';
import { RouterWrapper } from './routerWrapper';

const tournament = { id: 'tournament-1', title: 'Test-Turnier', numberOfFields: 1, teams: [], matches: [] } as unknown as Tournament;
const schedule = {
  tournament: { id: 'tournament-1', title: 'Test-Turnier' }, teams: [HOME, AWAY], phases: [],
  allMatches: [{
    id: 'hf1', matchNumber: 11, time: '10:00', field: 1, slot: 1, homeTeam: HOME.name, awayTeam: AWAY.name,
    originalTeamA: HOME.id, originalTeamB: AWAY.id, slotA: testTeamSlot(HOME.id), slotB: testTeamSlot(AWAY.id),
    phase: 'semifinal', label: 'Halbfinale', duration: 10, isFinal: true,
  }],
} as unknown as GeneratedSchedule;
const kontext = { engine: { view: () => null, serverNow: () => Date.now(), subscribe: () => () => undefined } } as unknown as MatchEngineContextValue;

function zeige(): void {
  render(
    <MatchEngineContext.Provider value={kontext}>
      <ManagementTab tournament={tournament} schedule={schedule} onTournamentUpdate={vi.fn()} onLocalTournamentUpdate={vi.fn()} initialMatchId="hf1" />
    </MatchEngineContext.Provider>,
    { wrapper: RouterWrapper },
  );
}

describe('@OB-009 [App] ManagementTab reicht die K.-o.-Entscheidung ans Cockpit weiter', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    rechte.aktiv = new Set(['writeMatchData', 'tournamentSettings', 'leadMatches']);
    mockLiveMatches = new Map<string, LiveMatch>([
      ['hf1', { id: 'hf1', number: 11, status: 'PAUSED', awaitingTiebreakerChoice: true, homeTeam: HOME, awayTeam: AWAY, homeScore: 1, awayScore: 1 } as unknown as LiveMatch],
    ]);
  });

  it.each([['overtime'], ['goldenGoal'], ['shootout']] as const)('@OB-009 Halbfinale 1 steht 1:1, Knopf „%s“ im Blatt „Wie wird entschieden?“ führt in die Entscheidung (Engine-Handler)', (wahl) => {
    zeige();
    fireEvent.click(screen.getByTestId(`wahl-${wahl}`));
    expect(handler.handleChooseTiebreak).toHaveBeenCalledWith('hf1', wahl);
  });

  it('@SL-103 ein Schuss im Strafstoßschießen erreicht die Engine (Heim = erste Seite, Treffer)', () => {
    zeige();
    fireEvent.click(screen.getByTestId('schuss-heim'));
    expect(handler.handleRecordShot).toHaveBeenCalledWith('hf1', HOME.id, true, undefined);
  });

  it('@SL-104 „Strafstoßschießen beenden“ erreicht die Engine (SHOOTOUT_END), das Spiel bleibt nicht in der Entscheidung hängen', () => {
    zeige();
    fireEvent.click(screen.getByTestId('ende'));
    expect(handler.handleEndShootout).toHaveBeenCalledWith('hf1');
  });
});
