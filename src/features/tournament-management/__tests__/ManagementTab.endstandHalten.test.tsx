/**
 * ManagementTab – B-10a (C-COCKPIT-ENDSTAND-NACH-AUTOENDE): Nach dem Abpfiff von selbst zeigt das Cockpit das abgepfiffene
 * Spiel mit dem Endstand (@SL-073, @SL-152), das nächste Spiel steht darunter, und „Nächstes Spiel“ wechselt sofort (@SL-162);
 * nach den 30 Sekunden zeigt es von selbst das nächste (@SL-049).
 *
 * Der Kopf (Mocks, Turnier, Plan) stammt aus ManagementTab.ladenNachAbpfiff.test.tsx. Das Cockpit ist ein Stub, der
 * liest, was ManagementTab ihm gibt: gezeigtes Spiel, nächstes Spiel, „Nächstes Spiel“.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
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
  LiveCockpit: (props: { currentMatch?: { id: string } | null; upcomingMatches?: { id: string }[]; onLoadNextMatch?: () => void; istLeitung?: boolean; onKorrigieren?: (matchId: string) => void; endstandSteht?: boolean; folgespielAmFeld?: boolean; fortsetzbar?: { matchId: string; weg: string | null } | null; onFortgesetzt?: (matchId: string) => void }) => (
    <div data-testid="cockpit-stub" data-zeigt={props.currentMatch?.id ?? ''} data-naechstes={props.upcomingMatches?.[0]?.id ?? ''} data-leitung={String(props.istLeitung ?? false)} data-korrigieren={String(props.onKorrigieren !== undefined)} data-endstand-steht={String(props.endstandSteht)} data-folgespiel={String(props.folgespielAmFeld)} data-fortsetzbar={props.fortsetzbar?.matchId ?? ''} data-fortsetzbar-weg={props.fortsetzbar?.weg ?? ''}>
      <button type="button" data-testid="fortgesetzt" onClick={() => { props.onFortgesetzt?.(props.fortsetzbar?.matchId ?? ''); }}>Fortgesetzt</button>
      <button type="button" data-testid="weiter" onClick={() => { props.onLoadNextMatch?.(); }}>Nächstes Spiel</button>
      <button type="button" data-testid="korrigieren" onClick={() => { props.onKorrigieren?.(props.currentMatch?.id ?? ''); }}>Korrigieren</button>
    </div>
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
import { initialState } from '../../../core/match/applyEvent';
import type { MatchState, OverrideRecord } from '../../../core/match/types';
import { RouterWrapper } from './routerWrapper';

const HOME = { id: 'team-a', name: 'FC Alpha' };
const AWAY = { id: 'team-b', name: 'SV Beta' };
const T0 = Date.UTC(2026, 9, 21, 15, 0, 0);

const tournament = { id: 'tournament-1', title: 'Test-Turnier', numberOfFields: 1, teams: [], matches: [] } as unknown as Tournament;
const spiel = (id: string, nr: number, ergebnis: boolean) => ({
  id, matchNumber: nr, time: `10:${nr}0`, field: 1, slot: nr, homeTeam: HOME.name, awayTeam: AWAY.name,
  originalTeamA: HOME.id, originalTeamB: AWAY.id, slotA: testTeamSlot(HOME.id), slotB: testTeamSlot(AWAY.id),
  phase: 'groupStage', label: 'Gruppenphase', duration: 10, ...(ergebnis ? { scoreA: 2, scoreB: 1 } : {}),
});
const schedule = {
  tournament: { id: 'tournament-1', title: 'Test-Turnier' }, teams: [HOME, AWAY], phases: [],
  allMatches: [spiel('m11', 11, true), spiel('m12', 12, false), spiel('m13', 13, false)],
} as unknown as GeneratedSchedule;

const planMitFeld2 = { ...schedule, allMatches: [...schedule.allMatches, { ...spiel('m22', 22, false), field: 2 }] } as unknown as GeneratedSchedule;
/** Spiel 11 durch Ablauf der Spielzeit beendet (eine Halbzeit zu 10 Minuten): `finishedAt` und, wenn gesetzt, Korrekturen der Turnierleitung */
const beendetVonSelbst = (finishedAt: number, korrekturen: OverrideRecord[] = [], vonHand = false): MatchState => ({
  ...initialState({ matchId: 'm11', teamAId: HOME.id, teamBId: AWAY.id }),
  status: 'finished', finishedAt, baseDecidedBy: 'regular', overrides: korrekturen,
  rules: { sections: 1, sectionSeconds: 600, breakSeconds: 0, knockout: false, tiebreak: null, overtimeSeconds: 0, shootersPerTeam: 5, suddenDeathAfter: 6, penaltySeconds: 120 },
  // vonHand: die Spielzeit stand beim Abpfiff noch unter dem Abschnittsende (Abpfiff von Hand)
  clock: { running: false, elapsedMs: vonHand ? 180_000 : 600_000, anchorAt: null },
  accepted: { s1: { id: 's1', type: 'MATCH_START', at: finishedAt - 600_000 } } as unknown as MatchState['accepted'],
});
const korrektur = (at: number): OverrideRecord => ({ id: 'k1', seq: 1, kind: 'correction', scores: { [HOME.id]: 2, [AWAY.id]: 2 }, snapshot: { [HOME.id]: 2, [AWAY.id]: 1 }, at });
const engineKontext = (abpfiffVor: number | null, weitere: Record<string, object> = {}, korrekturNach: number | null = null, vonHand = false): MatchEngineContextValue => {
  const finishedAt = Date.now() - (abpfiffVor ?? 0);
  return {
    engine: {
      view: (id: string) => {
        if (id === 'm11' && abpfiffVor !== null) { return { result: { state: beendetVonSelbst(finishedAt, korrekturNach === null ? [] : [korrektur(finishedAt + korrekturNach)], vonHand) } }; }
        return id in weitere ? { result: { state: { retracted: [], ...weitere[id] } } } : null;
      },
      serverNow: () => Date.now(),
      subscribe: () => () => undefined,
    },
  } as unknown as MatchEngineContextValue;
};

const zeigt = (): string | null => screen.getByTestId('cockpit-stub').getAttribute('data-zeigt');
const naechstes = (): string | null => screen.getByTestId('cockpit-stub').getAttribute('data-naechstes');

/** `turnier`/`plan`: andere Fassung der Turnierkopie bzw. des Plans; `engineSpiele`: Engine-Zustand weiterer Spiele (ohne `m11`). */
function zeige(abpfiffVor: number | null, initialMatchId?: string, mehr: { turnier?: Tournament; plan?: GeneratedSchedule; engineSpiele?: Record<string, object>; korrekturNach?: number; vonHand?: boolean } = {}) {
  return render(
    <MatchEngineContext.Provider value={engineKontext(abpfiffVor, mehr.engineSpiele, mehr.korrekturNach ?? null, mehr.vonHand ?? false)}>
      <ManagementTab tournament={mehr.turnier ?? tournament} schedule={mehr.plan ?? schedule} onTournamentUpdate={vi.fn()} onLocalTournamentUpdate={vi.fn()} initialMatchId={initialMatchId} />
    </MatchEngineContext.Provider>,
    { wrapper: RouterWrapper },
  );
}
const endstandSteht = (): string | null => screen.getByTestId('cockpit-stub').getAttribute('data-endstand-steht');
const fortsetzbar = (): string | null => screen.getByTestId('cockpit-stub').getAttribute('data-fortsetzbar');
const fortsetzbarWeg = (): string | null => screen.getByTestId('cockpit-stub').getAttribute('data-fortsetzbar-weg');
const folgespiel = (): string | null => screen.getByTestId('cockpit-stub').getAttribute('data-folgespiel');

describe('ManagementTab – Endstand nach dem Abpfiff von selbst (B-10a)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    rechte.aktiv = new Set(['writeMatchData', 'tournamentSettings', 'leadMatches']);
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    vi.setSystemTime(T0);
    mockLiveMatches = new Map<string, LiveMatch>([
      ['m11', { id: 'm11', number: 11, status: 'FINISHED', homeTeam: HOME, awayTeam: AWAY, homeScore: 2, awayScore: 1 } as unknown as LiveMatch],
      ['m12', { id: 'm12', status: 'NOT_STARTED' } as unknown as LiveMatch],
    ]);
  });
  afterEach(() => { vi.useRealTimers(); });

  it('@SL-073 @SL-152 5 Sekunden nach dem Abpfiff zeigt das Cockpit Spiel 11 mit dem Endstand, darunter das nächste Spiel 12', () => {
    zeige(5_000);
    expect(zeigt()).toBe('m11');
    expect(naechstes()).toBe('m12');
  });

  it('@SL-162 „Nächstes Spiel“ wechselt sofort zu Spiel 12', () => {
    zeige(5_000);
    act(() => { fireEvent.click(screen.getByTestId('weiter')); });
    expect(zeigt()).toBe('m12');
  });

  it('LT-6 @SL-074 5 Sekunden nach dem Abpfiff steht der Endstand von Spiel 11: das Cockpit darf „Spiel fortsetzen“ anbieten', () => {
    zeige(5_000);
    expect(zeigt()).toBe('m11');
    expect(endstandSteht()).toBe('true');
  });

  // Entscheidung B (Product Owner 06.12.): „Nächstes Spiel“ beendet das Fenster nicht – dieser Test ersetzt den bisherigen „nach Weiter steht der Endstand nicht mehr“ (PR-4)
  it('[App] ersetzt wegen Entscheidung B (06.12.), @SL-162 / @SL-075: nach „Nächstes Spiel“ und erneutem Öffnen von Spiel 11 innerhalb der 30 Sekunden steht der Endstand weiter (Fortsetzen bleibt möglich; früher: nicht mehr)', () => {
    const { rerender } = zeige(5_000);
    act(() => { fireEvent.click(screen.getByTestId('weiter')); });
    expect(zeigt()).toBe('m12');
    rerender(
      <MatchEngineContext.Provider value={engineKontext(5_000)}>
        <ManagementTab tournament={tournament} schedule={schedule} onTournamentUpdate={vi.fn()} onLocalTournamentUpdate={vi.fn()} initialMatchId="m11" />
      </MatchEngineContext.Provider>,
    );
    expect(zeigt()).toBe('m11');
    expect(endstandSteht()).toBe('true');
  });

  it('[App] Zusatz Verdrahtung zu @SL-269 Z. 1 / @SL-162 Z. 1: nach „Nächstes Spiel“ (Spiel 12 gezeigt) bekommt das Cockpit Spiel 11 als fortsetzbar, mit Weg direkt (keine Turnierleitung nötig)', () => {
    zeige(5_000);
    act(() => { fireEvent.click(screen.getByTestId('weiter')); });
    expect(zeigt()).toBe('m12');
    expect(fortsetzbar()).toBe('m11');
    expect(fortsetzbarWeg()).toBe('');
  });

  it('[App] @AP-015 Z. 6 (Zusatz Verdrahtung zu @SL-075 Z. 2) 31 Sekunden nach dem Abpfiff gibt es kein fortsetzbares Spiel mehr', () => {
    zeige(31_000);
    expect(fortsetzbar()).toBe('');
  });

  it('[App] @SL-271 Z. 1 Spiel 11 vor 5 Sekunden beendet, „Nächstes Spiel“ getippt, 30 Sekunden seit dem Abpfiff vergangen und niemand tippt: das Cockpit bekommt kein fortsetzbares Spiel mehr (Zeitgeber), Spiel 12 bleibt gezeigt', () => {
    zeige(5_000);
    act(() => { fireEvent.click(screen.getByTestId('weiter')); });
    expect(fortsetzbar()).toBe('m11');
    act(() => { vi.advanceTimersByTime(25_500); });
    expect(fortsetzbar()).toBe('');
    expect(zeigt()).toBe('m12');
  });

  // Bis PR-6 liefert die alte Regel (fortsetzenAlteRegel.ts, NOT_ENDED_BY_CLOCK) nach einem Abpfiff von Hand nichts: it.fails, grün mit PR-6.
  it.fails('[App] @AP-015 Z. 10 (Abpfiff von Hand; rot bis PR-6, Befund C-FORTSETZEN-NACH-HANDABPFIFF-FEHLT) 20 Sekunden nach dem Abpfiff von Hand und „Nächstes Spiel“ schon getippt: Spiel 11 bleibt fortsetzbar (Zeile über Spiel 12)', () => {
    zeige(20_000, undefined, { vonHand: true });
    act(() => { fireEvent.click(screen.getByTestId('weiter')); });
    expect(fortsetzbar()).toBe('m11');
  });

  it('[App] Zusatz (Ende von selbst) zu @AP-015 Z. 10: 20 Sekunden nach dem Abpfiff von Spiel 11 und „Nächstes Spiel“ schon getippt: Spiel 11 bleibt fortsetzbar (Zeile über Spiel 12)', () => {
    zeige(20_000);
    act(() => { fireEvent.click(screen.getByTestId('weiter')); });
    expect(fortsetzbar()).toBe('m11');
  });

  it('[App] @AP-015 Z. 7 (Zusatz Verdrahtung zu @SL-075 Z. 1) Spiel 12 desselben Felds wurde nach Spiel 11 angepfiffen: Spiel 11 ist nicht fortsetzbar', () => {
    mockLiveMatches = new Map(mockLiveMatches).set('m12', { id: 'm12', status: 'RUNNING' } as unknown as LiveMatch);
    zeige(5_000, 'm11', { engineSpiele: { m12: { status: 'running', accepted: { s1: { id: 's1', type: 'MATCH_START', at: Date.now() - 1_000 } } } } });
    expect(fortsetzbar()).toBe('');
  });

  it('[App] @SL-271 Z. 2 Tom pfeift 20 Sekunden nach dem Abpfiff, nachdem er „Nächstes Spiel“ getippt hat, Spiel 12 an: die Zeile (Spiel 11 fortsetzbar) ist sofort weg', () => {
    const { rerender } = zeige(20_000, 'm11');
    act(() => { fireEvent.click(screen.getByTestId('weiter')); });
    expect(fortsetzbar()).toBe('m11');
    mockLiveMatches = new Map(mockLiveMatches).set('m12', { id: 'm12', status: 'RUNNING' } as unknown as LiveMatch);
    const anpfiff = { status: 'running', accepted: { s1: { id: 's1', type: 'MATCH_START', at: Date.now() } } };
    const kontext = engineKontext(20_000, { m12: anpfiff });
    rerender(
      <MatchEngineContext.Provider value={kontext}>
        <ManagementTab tournament={tournament} schedule={schedule} onTournamentUpdate={vi.fn()} onLocalTournamentUpdate={vi.fn()} initialMatchId="m11" />
      </MatchEngineContext.Provider>,
    );
    expect(fortsetzbar()).toBe('');
  });

  it.fails('[App] @AP-015 Z. 9 (Abpfiff von Hand; rot bis PR-6, Befund C-FORTSETZEN-NACH-HANDABPFIFF-FEHLT) auf Feld 2 wird 20 Sekunden nach dem Abpfiff von Hand Spiel 22 angepfiffen: Spiel 11 (Feld 1) bleibt fortsetzbar', () => {
    mockLiveMatches = new Map(mockLiveMatches).set('m22', { id: 'm22', status: 'RUNNING' } as unknown as LiveMatch);
    zeige(20_000, 'm11', { vonHand: true, plan: planMitFeld2, engineSpiele: { m22: { status: 'running', accepted: { s1: { id: 's1', type: 'MATCH_START', at: Date.now() - 1_000 } } } } });
    expect(fortsetzbar()).toBe('m11');
  });

  it('[App] @SL-271 Z. 3 (Ende von selbst, wie im Gherkin) / Zusatz zu @AP-015 Z. 9 auf Feld 2 wird 20 Sekunden nach dem Abpfiff Spiel 22 angepfiffen: Spiel 11 (Feld 1) bleibt fortsetzbar, das Fenster gehört zum Feld', () => {
    mockLiveMatches = new Map(mockLiveMatches).set('m22', { id: 'm22', status: 'RUNNING' } as unknown as LiveMatch);
    zeige(20_000, 'm11', { plan: planMitFeld2, engineSpiele: { m22: { status: 'running', accepted: { s1: { id: 's1', type: 'MATCH_START', at: Date.now() - 1_000 } } } } });
    expect(fortsetzbar()).toBe('m11');
  });

  it('[App] @SL-271 Z. 4 / @AP-015 Z. 11 / @EK-061 / @SL-075 Z. 4 Olli korrigiert Spiel 11 nach 3 Sekunden auf 2:2: Spiel 11 ist nicht mehr fortsetzbar (die Zeile ist weg)', () => {
    zeige(10_000, 'm11', { korrekturNach: 3_000 });
    expect(fortsetzbar()).toBe('');
  });

  it('[App] @AP-015 Z. 5 (Hauptfall; Zusatz Verdrahtung zu @SL-269 Z. 4 / @SL-265 Z. 5 / @SL-075 Z. 3): ein Helfer ohne Steuerrecht bekommt statt der Taste den Weg „Turnierleitung“', () => {
    rechte.aktiv = new Set();
    zeige(5_000);
    expect(fortsetzbar()).toBe('m11');
    expect(fortsetzbarWeg()).toBe('turnierleitung');
  });

  it('[App] @SL-271 Z. 5 Tom setzt Spiel 11 über die Zeile fort: das Cockpit wechselt zurück auf Spiel 11 (dass die Zeile weg ist und Spiel 11 läuft, prüft @SL-270 in LiveCockpit.fortsetzenZeile)', () => {
    zeige(5_000);
    act(() => { fireEvent.click(screen.getByTestId('weiter')); });
    expect(zeigt()).toBe('m12');
    act(() => { fireEvent.click(screen.getByTestId('fortgesetzt')); });
    expect(zeigt()).toBe('m11');
  });

  it('@AP-015 Spiel 11 steht im Endstand, das nächste Spiel 12 desselben Felds ist noch nicht angepfiffen: das Cockpit bekommt „kein Folgespiel“ (Taste bleibt)', () => {
    zeige(5_000);
    expect(zeigt()).toBe('m11');
    expect(folgespiel()).toBe('false');
  });

  it('@AP-015 Feld 2: ein Spiel auf Feld 2 läuft, Spiel 11 liegt auf Feld 1: das Cockpit bekommt „kein Folgespiel“ (Taste bleibt)', () => {
    mockLiveMatches = new Map(mockLiveMatches).set('m22', { id: 'm22', status: 'RUNNING' } as unknown as LiveMatch);
    zeige(5_000, 'm11', { plan: planMitFeld2 });
    expect(zeigt()).toBe('m11');
    expect(folgespiel()).toBe('false');
  });

  it('Zusatz Verdrahtung zu @SL-075 Z. 1 / @AP-015: der Anpfiff von Spiel 12 kommt von einem anderen Gerät an, während Spiel 11 im Endstand steht: das Cockpit bekommt „Folgespiel am Feld“', () => {
    const { rerender } = zeige(5_000, 'm11');
    expect(folgespiel()).toBe('false');
    mockLiveMatches = new Map(mockLiveMatches).set('m12', { id: 'm12', status: 'RUNNING' } as unknown as LiveMatch);
    rerender(
      <MatchEngineContext.Provider value={engineKontext(5_000)}>
        <ManagementTab tournament={tournament} schedule={schedule} onTournamentUpdate={vi.fn()} onLocalTournamentUpdate={vi.fn()} initialMatchId="m11" />
      </MatchEngineContext.Provider>,
    );
    expect(zeigt()).toBe('m11');
    expect(folgespiel()).toBe('true');
  });

  it('Zusatz Verdrahtung zu @SL-075 Z. 1: die Turnierkopie meldet den Anpfiff von Spiel 12 (matchStatus running) vor der Engine-Sicht: das Cockpit bekommt „Folgespiel am Feld“', () => {
    const kopie = { ...tournament, matches: [{ id: 'm12', matchNumber: 12, round: 1, field: 1, slotA: testTeamSlot(HOME.id), slotB: testTeamSlot(AWAY.id), matchStatus: 'running' }] } as unknown as Tournament;
    zeige(5_000, 'm11', { turnier: kopie });
    expect(zeigt()).toBe('m11');
    expect(folgespiel()).toBe('true');
  });

  it('@AP-015 Spiel 12 ist als nicht angetreten gewertet (Ende gesetzt, nie angepfiffen): das Cockpit bekommt „kein Folgespiel“ (Taste bleibt)', () => {
    mockLiveMatches = new Map(mockLiveMatches).set('m12', { id: 'm12', status: 'FINISHED' } as unknown as LiveMatch);
    zeige(5_000, 'm11', { engineSpiele: { m12: { status: 'finished', finishedAt: Date.now(), baseDecidedBy: null, accepted: { e1: { id: 'e1', type: 'RESULT_ENTRY', at: Date.now() } } } } });
    expect(zeigt()).toBe('m11');
    expect(folgespiel()).toBe('false');
  });

  it('@SL-049 nach den 30 Sekunden zeigt das Cockpit von selbst Spiel 12', () => {
    zeige(5_000);
    act(() => { vi.advanceTimersByTime(26_000); });
    expect(zeigt()).toBe('m12');
  });

  it('Gegenbeispiel: vor 31 Sekunden abgepfiffen zeigt das Cockpit gleich Spiel 12 (kein Endstand von Spiel 11)', () => {
    zeige(31_000);
    expect(zeigt()).toBe('m12');
  });

  it('@SL-159 die Turnierleitung (leadMatches) bekommt das Cockpit als Leitung: kein Helfer-Hinweis „Korrektur über die Turnierleitung“', () => {
    zeige(5_000);
    expect(screen.getByTestId('cockpit-stub')).toHaveAttribute('data-leitung', 'true');
  });

  it('@SL-045 Gegenbeispiel: ein Helfer (nur Spielbetrieb) ist keine Leitung und sieht den Hinweis', () => {
    rechte.aktiv = new Set(['writeMatchData']);
    zeige(5_000);
    expect(screen.getByTestId('cockpit-stub')).toHaveAttribute('data-leitung', 'false');
  });

  it('@SL-159 die Turnierleitung bekommt den Weg „Korrigieren“; er öffnet die Korrektur von Spiel 11 mit dem Endstand 2:1', () => {
    zeige(5_000);
    expect(screen.getByTestId('cockpit-stub')).toHaveAttribute('data-korrigieren', 'true');
    act(() => { fireEvent.click(screen.getByTestId('korrigieren')); });
    expect(screen.getByTestId('cockpit-korrektur-dialog')).toBeInTheDocument();
    expect(screen.getByTestId('cockpit-korrektur-home')).toHaveValue(2);
    expect(screen.getByTestId('cockpit-korrektur-away')).toHaveValue(1);
  });

  it('@HE-043 Gegenbeispiel: ein Helfer bekommt keinen Weg „Korrigieren“, und auch der Aufruf öffnet nichts', () => {
    rechte.aktiv = new Set(['writeMatchData']);
    zeige(5_000);
    expect(screen.getByTestId('cockpit-stub')).toHaveAttribute('data-korrigieren', 'false');
    act(() => { fireEvent.click(screen.getByTestId('korrigieren')); });
    expect(screen.queryByTestId('cockpit-korrektur-dialog')).toBeNull();
  });

  it('@SL-163 Olli wählt 12 Sekunden nach dem Abpfiff „Korrigieren“ und lässt die Korrektur 2 Minuten offen: weiter Spiel 11, nicht gewechselt', () => {
    zeige(12_000);
    act(() => { fireEvent.click(screen.getByTestId('korrigieren')); });
    act(() => { vi.advanceTimersByTime(120_000); });
    expect(zeigt()).toBe('m11');
    expect(screen.getByTestId('cockpit-korrektur-dialog')).toBeInTheDocument();
  });

  it('@SL-164 bei Sekunde 28 geöffnet und abgebrochen: der Endstand steht noch 10 Sekunden, danach das nächste Spiel', () => {
    zeige(28_000);
    act(() => { fireEvent.click(screen.getByTestId('korrigieren')); });
    act(() => { vi.advanceTimersByTime(20_000); });
    act(() => { fireEvent.click(screen.getByTestId('cockpit-korrektur-cancel')); });
    act(() => { vi.advanceTimersByTime(9_900); });
    expect(zeigt()).toBe('m11'); // Gegenbeispiel: nicht nach den 2 Sekunden Restzeit
    act(() => { vi.advanceTimersByTime(200); });
    expect(zeigt()).toBe('m12');
  });
});

describe('ManagementTab – Regel D und „Nächstes“ (@SL-263, @SL-162)', () => {
  const planMitSpiel9 = { ...schedule, allMatches: [spiel('m09', 9, false), ...schedule.allMatches] } as unknown as GeneratedSchedule;
  const vor = (ms: number): number => Date.now() - ms;
  const anpfiff = (at: number): object => ({ status: 'running', accepted: { s1: { id: 's1', type: 'MATCH_START', at } } });

  beforeEach(() => {
    vi.clearAllMocks();
    rechte.aktiv = new Set(['writeMatchData', 'tournamentSettings', 'leadMatches']);
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    vi.setSystemTime(T0);
    mockLiveMatches = new Map<string, LiveMatch>([
      ['m11', { id: 'm11', number: 11, status: 'FINISHED', homeTeam: HOME, awayTeam: AWAY, homeScore: 2, awayScore: 1 } as unknown as LiveMatch],
    ]);
  });
  afterEach(() => { vi.useRealTimers(); });

  it('[App] @SL-263 Zusatz Verdrahtung ManagementTab, hängend: Spiel 9 wurde vor Spiel 11 angepfiffen und läuft vergessen noch: das Cockpit bekommt „kein Folgespiel“ (Taste „Spiel fortsetzen“ bleibt)', () => {
    mockLiveMatches = new Map(mockLiveMatches).set('m09', { id: 'm09', status: 'RUNNING' } as unknown as LiveMatch);
    zeige(5_000, 'm11', { plan: planMitSpiel9, engineSpiele: { m09: anpfiff(vor(2_000_000)) } });
    expect(zeigt()).toBe('m11');
    expect(endstandSteht()).toBe('true');
    expect(folgespiel()).toBe('false');
  });

  it('[App] @SL-263 Zusatz Verdrahtung ManagementTab, später: Spiel 12 wurde nach Spiel 11 angepfiffen und läuft: das Cockpit bekommt „Folgespiel am Feld“ (Taste weg)', () => {
    mockLiveMatches = new Map(mockLiveMatches).set('m12', { id: 'm12', status: 'RUNNING' } as unknown as LiveMatch);
    zeige(5_000, 'm11', { engineSpiele: { m12: anpfiff(vor(1_000)) } });
    expect(zeigt()).toBe('m11');
    expect(folgespiel()).toBe('true');
  });

  it('[App] @SL-162 Spiel 12 ist schon angepfiffen (läuft, von einem anderen Gerät): „Nächstes Spiel“ springt nicht darauf, sondern auf das nächste noch nicht angepfiffene Spiel 13', () => {
    mockLiveMatches = new Map(mockLiveMatches).set('m12', { id: 'm12', status: 'RUNNING' } as unknown as LiveMatch).set('m13', { id: 'm13', status: 'NOT_STARTED' } as unknown as LiveMatch);
    zeige(5_000, 'm11', { engineSpiele: { m12: anpfiff(vor(1_000)) } });
    expect(naechstes()).toBe('m13');
    act(() => { fireEvent.click(screen.getByTestId('weiter')); });
    expect(zeigt()).toBe('m13');
  });

  it('[App] @SL-275 Zeile 1 (das Cockpit bleibt bei dem auf dem Feld laufenden Spiel; vormals „@SL-162 Zusatz“): auf dem Feld läuft nur noch das von einem anderen Gerät angepfiffene Spiel 12, auf Feld 2 wartet Spiel 22: „Nächstes Spiel“ bleibt auf Feld 1 und zeigt Spiel 12', () => {
    const plan = { ...schedule, allMatches: [spiel('m11', 11, true), spiel('m12', 12, false), { ...spiel('m22', 22, false), field: 2 }] } as unknown as GeneratedSchedule;
    mockLiveMatches = new Map(mockLiveMatches).set('m12', { id: 'm12', status: 'RUNNING' } as unknown as LiveMatch).set('m22', { id: 'm22', status: 'NOT_STARTED' } as unknown as LiveMatch);
    zeige(5_000, 'm11', { plan, turnier: { ...tournament, numberOfFields: 2 }, engineSpiele: { m12: anpfiff(vor(1_000)) } });
    expect(zeigt()).toBe('m11');
    act(() => { fireEvent.click(screen.getByTestId('weiter')); });
    expect(zeigt()).toBe('m12');
  });

  it('[App] @SL-275 Zeile 4 (Feldwechsel zeigt das laufende Spiel des Zielfelds; vormals „@SL-162 Zusatz“): Feldwechsel mit laufendem Spiel auf dem Zielfeld: auf Feld 2 läuft Spiel 22, Spiel 23 wartet: „Nächstes Spiel“ zeigt das laufende Spiel 22, nicht Spiel 23 zum Anpfiff', () => {
    const plan = { ...schedule, allMatches: [spiel('m11', 11, true), { ...spiel('m22', 22, false), field: 2 }, { ...spiel('m23', 23, false), field: 2 }] } as unknown as GeneratedSchedule;
    mockLiveMatches = new Map(mockLiveMatches).set('m22', { id: 'm22', status: 'RUNNING' } as unknown as LiveMatch).set('m23', { id: 'm23', status: 'NOT_STARTED' } as unknown as LiveMatch);
    zeige(5_000, undefined, { plan, turnier: { ...tournament, numberOfFields: 2 }, engineSpiele: { m22: anpfiff(vor(1_000)) } });
    act(() => { fireEvent.click(screen.getByTestId('weiter')); });
    expect(zeigt()).toBe('m22');
  });

  it('[App] @SL-275 Zeile 6 (Feldwechsel zeigt das nächste nicht angepfiffene Spiel; vormals „@SL-162 Zusatz“): Feldwechsel ohne laufendes Spiel auf dem Zielfeld: auf Feld 2 wartet nur Spiel 22: „Nächstes Spiel“ lädt Spiel 22', () => {
    const plan = { ...schedule, allMatches: [spiel('m11', 11, true), { ...spiel('m22', 22, false), field: 2 }] } as unknown as GeneratedSchedule;
    mockLiveMatches = new Map(mockLiveMatches).set('m22', { id: 'm22', status: 'NOT_STARTED' } as unknown as LiveMatch);
    zeige(5_000, undefined, { plan, turnier: { ...tournament, numberOfFields: 2 } });
    act(() => { fireEvent.click(screen.getByTestId('weiter')); });
    expect(zeigt()).toBe('m22');
  });
});
