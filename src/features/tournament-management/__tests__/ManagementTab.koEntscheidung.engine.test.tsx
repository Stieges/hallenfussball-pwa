/**
 * ManagementTab – @OB-009 „Jeder angebotene Knopf der K.-o.-Entscheidung wirkt“ (Befund C-KO-ENTSCHEIDUNG-HAENGT), Ebene [App] mit echter Engine:
 * Halbfinale steht beim Abpfiff 1:1, das Cockpit bietet „Entscheidung wählen“ an; jeder Weg im Blatt „Wie wird entschieden?“ führt in seine Entscheidung
 * (@SL-053: Verlängerung, Golden Goal, Strafstoßschießen), im Strafstoßschießen erfasst Tom die Schüsse (@SL-103) und beendet es, sobald der Sieger feststeht (@SL-104).
 * Echter Weg: echter `useCockpitExecution`, echtes `LiveCockpit`, echte MatchEngine + LocalMatchStore (Aufbau wie ManagementTab.hiddenControls.test.tsx).
 */
import 'fake-indexeddb/auto';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Tournament } from '../../../types/tournament';
import type { GeneratedSchedule } from '../../../core/generators';
import { looseVs, testTeamSlot } from '../../../test/matchSlotFixtures';
import { makeEngineContext, FIXTURE_ENGINE_MATCH_ID } from '../../../test/engineContextFixture';
import { MatchCommands } from '../../../core/match/client';
import type { MatchContext, MatchRules } from '../../../core/match';
import type { MatchEngineContextValue } from '../../match-engine/matchEngineContextInstance';
import { emptyOutboxStatus } from '../../../core/match/client/outboxTypes';
import { initRealDeI18n } from '../../../test/realDeI18n';
import { DOPPELTIPP_SPERRE_MS } from '../../../components/live-cockpit/model/doppeltippSperre';

vi.unmock('i18next');
vi.unmock('react-i18next');
await initRealDeI18n();

const toast = vi.hoisted(() => ({ showWarning: vi.fn(), showError: vi.fn(), showSuccess: vi.fn(), showInfo: vi.fn() }));
vi.mock('../../../components/ui/Toast/ToastContext', () => ({ useToast: () => toast }));

const engineCtx = vi.hoisted(() => ({ current: null as MatchEngineContextValue | null }));
vi.mock('../../match-engine/useMatchEngineContext', () => ({
  useMatchEngineContextOptional: () => engineCtx.current,
}));

vi.mock('../../../core/contexts/RepositoryContext', () => ({
  useRepositories: () => ({ liveMatchRepository: null, isRealtimeEnabled: false, supabaseLiveMatchRepo: null }),
}));

vi.mock('../../../hooks/useActorRole', () => ({ useActorRole: () => 'leitung' }));

vi.mock('../../../hooks/useMatchSound', () => ({
  useMatchSound: () => ({
    play: vi.fn(), stop: vi.fn(), testPlay: vi.fn(), activate: vi.fn(),
    isPlaying: false, isLoading: false, isReady: true, isActivated: true, error: null,
  }),
}));

vi.mock('../../../hooks/useSyncStatus', () => ({
  useSyncStatus: () => ({
    status: 'synced', isSyncing: false, pendingChanges: 0, failedChanges: 0, failedMutations: [],
    syncTournament: vi.fn(), retryFailedMutation: vi.fn(), discardFailedMutation: vi.fn(),
    isCloudSyncAvailable: false,
  }),
}));

vi.mock('../../../lib/sentry', () => ({ captureFeatureError: vi.fn() }));

vi.mock('../../auth/hooks/useAuth', () => ({
  useAuth: () => ({ isAuthenticated: true, user: { id: 'user-1' } }),
}));

vi.mock('../../auth/hooks/useTournamentMembers', () => ({
  useTournamentMembers: () => ({
    myMembership: {
      id: 'membership-1', userId: 'user-1', tournamentId: 'tournament-1',
      role: 'owner', teamIds: [], createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z',
    },
    members: [], isLoading: false, error: null,
    checkCanEditMatch: () => true, canEditResults: () => true,
  }),
}));

import { ManagementTab } from '../ManagementTab';

import { RouterWrapper } from './routerWrapper';
/** Stabiler Snapshot: useSyncExternalStore verlangt dieselbe Referenz, sonst Render-Schleife. */
const EMPTY_OUTBOX = emptyOutboxStatus();

const HOME = { id: 'teama', name: 'Heim' };
const AWAY = { id: 'teamb', name: 'Gast' };
const CTX: MatchContext = { matchId: FIXTURE_ENGINE_MATCH_ID, teamAId: HOME.id, teamBId: AWAY.id };

/** K.-o.-Regeln ohne vorgewählten Tiebreak: Unentschieden -> decision_pending (Auswahl im Banner). */
const KO_RULES: MatchRules = {
  sections: 1, sectionSeconds: 600, breakSeconds: 0, knockout: true, tiebreak: null,
  overtimeSeconds: 300, shootersPerTeam: 5, suddenDeathAfter: 6, penaltySeconds: 120,
};

const tournament = {
  id: 'tournament-1', title: 'Test-Turnier', numberOfFields: 1,
  teams: [HOME, AWAY], groupPhaseGameDuration: 20,
  matches: [{ id: FIXTURE_ENGINE_MATCH_ID, ...looseVs(HOME.id, AWAY.id), round: 1, field: 1, matchNumber: 1, phase: 'final' }],
} as unknown as Tournament;

const schedule = {
  tournament: { id: 'tournament-1', title: 'Test-Turnier' },
  teams: [HOME, AWAY],
  allMatches: [{
    id: FIXTURE_ENGINE_MATCH_ID, matchNumber: 1, time: '10:00', field: 1, slot: 1,
    homeTeam: HOME.name, awayTeam: AWAY.name, originalTeamA: HOME.id, originalTeamB: AWAY.id,
    slotA: testTeamSlot(HOME.id), slotB: testTeamSlot(AWAY.id),
    phase: 'final', label: 'Finale', duration: 20,
  }],
  phases: [],
} as unknown as GeneratedSchedule;

function commandsOf(ctx: MatchEngineContextValue): MatchCommands {
  return new MatchCommands({ engine: ctx.engine, store: ctx.store, sender: ctx.sender, accountId: ctx.accountId });
}

let vergangen = 0;

describe('@OB-009 [App] K.-o.-Entscheidung im Cockpit mit echter Engine', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    const ctx = await makeEngineContext();
    engineCtx.current = {
      ...ctx,
      sender: { kick: ctx.sender.kick, getStatus: () => EMPTY_OUTBOX, subscribe: () => () => undefined },
    } as unknown as MatchEngineContextValue;
    const commands = commandsOf(ctx);
    await commands.start(FIXTURE_ENGINE_MATCH_ID, CTX, 'leitung', KO_RULES);
    await commands.goal(FIXTURE_ENGINE_MATCH_ID, CTX, 'leitung', HOME.id, false);
    await commands.goal(FIXTURE_ENGINE_MATCH_ID, CTX, 'leitung', AWAY.id, false);
    await commands.finish(FIXTURE_ENGINE_MATCH_ID, CTX, 'leitung');
    // Feste Uhr für die Doppeltipp-Sperre des Strafstoßschießens (@SL-289): der Abstand der Tipps ist allein `vergehe`, nicht die Rechnerlast.
    const t0 = Date.now();
    vi.spyOn(Date, 'now').mockImplementation(() => t0 + vergangen);
  });
  afterEach(() => { vi.restoreAllMocks(); vergangen = 0; });
  /** Zeit zwischen zwei Tipps vergeht (Sperre aus `DOPPELTIPP_SPERRE_MS`). */
  const vergehe = (ms: number): void => { vergangen += ms; };

  const zustand = () => engineCtx.current?.engine.view(FIXTURE_ENGINE_MATCH_ID)?.result.state;

  async function waehle(testId: string): Promise<void> {
    const user = userEvent.setup();
    render(<ManagementTab tournament={tournament} schedule={schedule} onTournamentUpdate={vi.fn()} onLocalTournamentUpdate={vi.fn()} />, { wrapper: RouterWrapper });
    await user.click(await screen.findByTestId('match-tiebreak-button'));
    await user.click(await screen.findByTestId(testId));
  }

  it.each([['tiebreak-overtime', 'overtime-then-shootout'], ['tiebreak-goldenGoal', 'goldenGoal']] as const)('@OB-009 @SL-053 Knopf „%s“ → Pause vor der Verlängerung (Modus %s), „Anpfiff Verlängerung“ steht bereit, keine Meldung „folgt später“', async (testId, modus) => {
    await waehle(testId);
    await waitFor(() => { expect(zustand()?.status).toBe('section_break'); });
    expect(zustand()?.phase).toBe('overtime');
    expect(zustand()?.tiebreakMode).toBe(modus);
    expect(await screen.findByTestId('match-anpfiff-verlaengerung-button')).toBeInTheDocument();
    expect(toast.showWarning).not.toHaveBeenCalled();
  });

  it('@OB-009 @SL-053 @SL-103 @SL-104 Knopf „Strafstoßschießen“ → Dialog; drei Fehlschüsse von Gast gegen drei Treffer von Heim → Sieger steht, das Spiel endet von selbst im Strafstoßschießen (ohne Tipp auf „beenden“)', async () => {
    const user = userEvent.setup();
    await waehle('tiebreak-shootout');
    await waitFor(() => { expect(zustand()?.status).toBe('shootout'); });
    const dialog = await screen.findByTestId('penalty-shootout-dialog');
    for (let i = 0; i < 3; i += 1) {
      vergehe(DOPPELTIPP_SPERRE_MS + 1);
      await user.click(within(dialog).getByTestId('penalty-shot-scored')); // Heim schießt
      await waitFor(() => { expect(within(dialog).getByTestId('penalty-score-home')).toHaveTextContent(String(i + 1)); });
      vergehe(DOPPELTIPP_SPERRE_MS + 1);
      await user.click(within(dialog).getByTestId('penalty-shot-missed')); // Gast schießt
      await waitFor(() => { expect(zustand()?.shootoutKicks).toHaveLength((i + 1) * 2); });
    }
    await waitFor(() => { expect(zustand()?.status).toBe('finished'); }); // @SL-104: kein Tipp auf „beenden“
    expect(zustand()?.baseDecidedBy).toBe('shootout');
    expect(zustand()?.shootoutKicks).toHaveLength(6);
    expect(toast.showWarning).not.toHaveBeenCalled();
  });

  it('@SL-103 Gegenbeispiel Doppeltipp: zwei schnelle Tipps auf „Treffer“ ergeben genau einen Schuss in der Engine', async () => {
    const user = userEvent.setup();
    await waehle('tiebreak-shootout');
    const dialog = await screen.findByTestId('penalty-shootout-dialog');
    vergehe(DOPPELTIPP_SPERRE_MS + 1);
    await user.click(within(dialog).getByTestId('penalty-shot-scored'));
    await waitFor(() => { expect(zustand()?.shootoutKicks).toHaveLength(1); });
    await waitFor(() => { expect(within(dialog).getByTestId('penalty-shot-scored')).toBeEnabled(); });
    vergehe(150); // @SL-289: zweiter Tipp 150 ms später, auch wenn die Engine längst geantwortet hat
    await user.click(within(dialog).getByTestId('penalty-shot-scored'));
    await waitFor(() => { expect(within(dialog).getByTestId('penalty-shot-scored')).toBeEnabled(); });
    expect(zustand()?.shootoutKicks).toHaveLength(1);
  });

  it('@SL-103 Schützennummer: „Treffer“ mit der Nummer 7 für Heim, „Fehlschuss“ ohne Nummer für Gast → die Punktreihe zeigt „Treffer Heim, #7“ (Nummer unter dem Punkt) und „Fehlschuss Gast“, Heim ist wieder am Schuss', async () => {
    const user = userEvent.setup();
    await waehle('tiebreak-shootout');
    const dialog = await screen.findByTestId('penalty-shootout-dialog');
    await user.type(within(dialog).getByTestId('penalty-shooter-number'), '7');
    vergehe(DOPPELTIPP_SPERRE_MS + 1);
    await user.click(within(dialog).getByTestId('penalty-shot-scored'));
    await waitFor(() => { expect(zustand()?.shootoutKicks).toHaveLength(1); });
    await waitFor(() => { expect(within(dialog).getByTestId('penalty-shot-scored')).toBeEnabled(); });
    vergehe(DOPPELTIPP_SPERRE_MS + 1);
    await user.click(within(dialog).getByTestId('penalty-shot-missed'));
    await waitFor(() => { expect(zustand()?.shootoutKicks).toHaveLength(2); });
    expect(zustand()?.shootoutKicks.map((k) => k.shooterNumber)).toEqual([7, undefined]);
    await waitFor(() => { expect(within(dialog).getByTestId('penalty-shot-1-home')).toHaveAccessibleName('Treffer Heim, #7'); });
    expect(within(dialog).getByTestId('penalty-shot-1-home-nr')).toHaveTextContent('7');
    expect(within(dialog).getByTestId('penalty-shot-1-away')).toHaveAccessibleName('Fehlschuss Gast');
    expect(within(dialog).queryByTestId('penalty-log')).toBeNull();
    expect(within(dialog).getByText('Heim', { selector: 'strong' })).toBeInTheDocument();
  });

  it('@SL-103 „Letzten Schuss korrigieren“ im Dialog nimmt den letzten Schuss in der Engine zurück', async () => {
    const user = userEvent.setup();
    await waehle('tiebreak-shootout');
    const dialog = await screen.findByTestId('penalty-shootout-dialog');
    await user.click(within(dialog).getByTestId('penalty-shot-scored'));
    await waitFor(() => { expect(zustand()?.shootoutKicks).toHaveLength(1); });
    await user.click(within(dialog).getByTestId('penalty-undo'));
    await waitFor(() => { expect(zustand()?.shootoutKicks).toHaveLength(0); });
    expect(within(dialog).getByTestId('penalty-score-home')).toHaveTextContent('0');
  });
});
