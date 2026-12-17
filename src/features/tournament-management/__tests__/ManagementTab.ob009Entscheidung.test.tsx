/**
 * B4 (hf-xos.4) @OB-009 „Jeder angebotene Knopf der K.-o.-Entscheidung wirkt“ (Record `2026-10-02_oberflaeche.md`), Ebene [App]:
 *   Gegeben Halbfinale 1 auf Feld 1 steht beim Abpfiff 1:1 · Wenn Tom das Spiel beendet und das Cockpit die Entscheidung anbietet ·
 *   Dann führt jeder angebotene Knopf in seine Entscheidung · Und keiner antwortet mit „folgt in einem späteren Schritt“ ·
 *   Und Halbfinale 1 bleibt nicht in der Entscheidung hängen.
 * Das Cockpit bietet die Entscheidung über „Entscheidung“ → Blatt „Wie wird entschieden?“ (Verlängerung, Golden Goal, Strafstoßschießen) an;
 * die Knöpfe rufen `onChooseTiebreak`. Der Test liest, was `ManagementTab` dem Cockpit mitgibt (Rest wie in ManagementTab.endstandHalten).
 * Befund C-KO-ENTSCHEIDUNG-HAENGT (Nachprüfung 24.10.: weiter offen).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { Tournament } from '../../../types/tournament';
import type { LiveMatch } from '../../../core/models/LiveMatch';
import type { GeneratedSchedule } from '../../../core/generators';

const mockShowError = vi.fn();
// C3b-1: LiveCockpit bindet useEngineEventEditing ein -> useActorRole (braucht AuthProvider); hier nicht Gegenstand.
vi.mock('../../../hooks/useActorRole', () => ({ useActorRole: () => 'helper' }));

vi.mock('../../../components/ui/Toast/ToastContext', () => ({
  useToast: () => ({ showError: mockShowError, showSuccess: vi.fn(), showWarning: vi.fn(), showInfo: vi.fn() }),
}));

// Merge Spur A/B: ManagementTab loest seit B-04 Fixrunde 1 (@W2A-030) die Spielregel-Rolle ueber
// useEffectiveTournamentRole auf; das braucht useAuth. Hier nicht Gegenstand.
vi.mock('../../auth/hooks/useAuth', () => ({
  useAuth: () => ({ isAuthenticated: true, user: { id: 'user-1' } }),
}));

// @FU-115: Urheber-Namen für „Ende – eingetragen im Spielplan von …“ -- hier nicht Gegenstand.
vi.mock('../../match-engine/useEventAuthors', () => ({ useEventAuthors: () => ({ nameOf: () => null, ownName: null }) }));

const mockCaptureFeatureError = vi.fn();
vi.mock('../../../lib/sentry', () => ({
  captureFeatureError: (...args: unknown[]) => mockCaptureFeatureError(...args),
}));

// Rechte dieses Geräts: Turnierleitung (`leadMatches`) oder Helfer (nur Spielbetrieb)
const rechte = vi.hoisted(() => ({ aktiv: new Set<string>() }));
vi.mock('../../auth/hooks/useCan', () => ({ useCan: (recht: string) => rechte.aktiv.has(recht) }));

vi.mock('../../../components/live-cockpit', () => ({
  LiveCockpit: (props: { onChooseTiebreak?: (matchId: string, wahl: string) => void; onStartPenaltyShootout?: (matchId: string) => void; onRecordPenaltyResult?: unknown }) => (
    <div data-testid="cockpit-stub" data-wahl={String(props.onChooseTiebreak !== undefined)} data-strafstoss={String(props.onStartPenaltyShootout !== undefined || props.onRecordPenaltyResult !== undefined)} />
  ),
}));

vi.mock('../../../hooks/useMatchSound', () => ({
  useMatchSound: () => ({
    play: vi.fn(), stop: vi.fn(), testPlay: vi.fn(), activate: vi.fn(),
    isPlaying: false, isLoading: false, isReady: true, isActivated: true, error: null,
  }),
}));

vi.mock('../../auth/hooks/useTournamentMembers', () => ({
  useTournamentMembers: () => ({
    members: [], isLoading: false, error: null,
    checkCanEditMatch: () => true, canEditResults: () => true,
  }),
}));

const mockGetLiveMatchData = vi.fn<() => Promise<LiveMatch>>();
// Minor 2 (Fixrunde 4): mutable ueber den Testverlauf -- der Reset-Test simuliert einen
// Feld-/Spielwechsel auf ein Spiel, das BEREITS eine Engine-Kopie hat (kein erneuter
// getLiveMatchData-Aufruf noetig).
let mockLiveMatches = new Map<string, LiveMatch>();
vi.mock('../../../hooks/useCockpitExecution', () => ({
  useCockpitExecution: () => ({
    liveMatches: mockLiveMatches,
    loadingStates: { goal: false, card: false, finish: false, undo: false, start: false },
    isAnyLoading: false,
    getLiveMatchData: mockGetLiveMatchData,
    handleStart: vi.fn(), handlePause: vi.fn(), handleResume: vi.fn(), handleFinish: vi.fn(),
    handleForceFinish: vi.fn(), handleGoal: vi.fn(), handleTimePenalty: vi.fn(), handleCard: vi.fn(),
    handleSubstitution: vi.fn(), handleFoul: vi.fn(), handleUndoLastEvent: vi.fn(),
    handleManualEditResult: vi.fn(), handleAdjustTime: vi.fn(), handleReopenMatch: vi.fn(),
    hasRunningMatch: () => undefined,
    handleStartOvertime: vi.fn(), handleStartGoldenGoal: vi.fn(), handleStartPenaltyShootout: vi.fn(),
    handleRecordPenaltyResult: vi.fn(), handleAbortPenaltyShootout: vi.fn(),
    handleUpdateEvent: vi.fn(), handleDeleteEvent: vi.fn(),
  }),
}));

import { ManagementTab } from '../ManagementTab';
import { testTeamSlot } from '../../../test/matchSlotFixtures';
import { MatchEngineContext, type MatchEngineContextValue } from '../../match-engine/matchEngineContextInstance';
import { RouterWrapper } from './routerWrapper';

const HOME = { id: 'team-a', name: 'FC Nord' };
const AWAY = { id: 'team-b', name: 'SG Mitte' };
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

describe('@OB-009 Jeder angebotene Knopf der K.-o.-Entscheidung wirkt', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    rechte.aktiv = new Set(['writeMatchData', 'tournamentSettings', 'leadMatches']);
    mockLiveMatches = new Map<string, LiveMatch>([
      ['hf1', { id: 'hf1', number: 11, status: 'PAUSED', awaitingTiebreakerChoice: true, homeTeam: HOME, awayTeam: AWAY, homeScore: 1, awayScore: 1 } as unknown as LiveMatch],
    ]);
  });

  // ROT-OFFEN (Befund C-KO-ENTSCHEIDUNG-HAENGT): ManagementTab gibt `onChooseTiebreak` nicht weiter
  // (Kommentar im Quelltext: „K.-o.-/Strafstoß-Handler haben keinen Engine-Weg und werden NICHT übergeben“); das Blatt „Wie wird entschieden?“
  // kann ohne Handler gar nicht geöffnet werden: der Knopf „Entscheidung“ ist gesperrt (`ThumbBarArea.tsx:94`), das Halbfinale bleibt in der Entscheidung.
  // Stellvertreter-Test (prüft nur den Handler); beim Bau durch einen Klick-Test ersetzen: Knopf → Blatt → Wahl → TIEBREAK_CHOICE → Zustand verlässt `decision_pending`.
  it.fails('@OB-009 [App] Befund C-KO-ENTSCHEIDUNG-HAENGT: das Cockpit bekommt für die angebotene Entscheidung (Verlängerung, Golden Goal, Strafstoßschießen) einen Handler', () => {
    render(
      <MatchEngineContext.Provider value={kontext}>
        <ManagementTab tournament={tournament} schedule={schedule} onTournamentUpdate={vi.fn()} onLocalTournamentUpdate={vi.fn()} initialMatchId="hf1" />
      </MatchEngineContext.Provider>,
      { wrapper: RouterWrapper },
    );
    expect(screen.getByTestId('cockpit-stub').getAttribute('data-wahl')).toBe('true');
  });
});
