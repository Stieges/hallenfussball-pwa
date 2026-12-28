/**
 * ManagementTab, @SL-295 (hf-x94t): Der Anpfiff eines schon beendeten Spiels kommt nach einem Netzausfall erst nach dem Anpfiff des nächsten an. Die
 * Turnierkopie trägt dann als `actualStart` die Ankunftszeit und als `finishedAt` die frühere Zeit des Abpfiffs am Gerät. Spiel 9 um 14:40, Spiel 11 um
 * 15:05 angepfiffen; das Cockpit ist ein Stub wie in den Tests zu @SL-264.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { LiveMatch } from '../../../core/models/LiveMatch';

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
  LiveCockpit: (props: { leer?: { art: string } | null; haengendeSpiele?: { id: string }[]; onPruefeHaengendes?: (id: string) => void; rueckwegZumLaufenden?: { nummer: number; onZurueck(): void }; currentMatch?: { id: string } | null; upcomingMatches?: { id: string }[]; onLoadNextMatch?: () => void; istLeitung?: boolean; onKorrigieren?: (matchId: string) => void; endstandSteht?: boolean; folgespielAmFeld?: boolean }) => (
    <div data-testid="cockpit-stub" data-zeigt={props.currentMatch?.id ?? ''} data-naechstes={props.upcomingMatches?.[0]?.id ?? ''} data-leitung={String(props.istLeitung ?? false)} data-korrigieren={String(props.onKorrigieren !== undefined)} data-endstand-steht={String(props.endstandSteht)} data-folgespiel={String(props.folgespielAmFeld)} data-leer={props.leer?.art ?? ''} data-haengend={(props.haengendeSpiele ?? []).map((s) => s.id).join(',')} data-rueckweg={props.rueckwegZumLaufenden?.nummer ?? ''}>
      {props.rueckwegZumLaufenden && <button type="button" data-testid="zurueck" onClick={props.rueckwegZumLaufenden.onZurueck}>Zurück</button>}
      {(props.haengendeSpiele ?? []).map((s) => <button key={s.id} type="button" data-testid={`pruefen-${s.id}`} onClick={() => { props.onPruefeHaengendes?.(s.id); }}>Prüfen</button>)}
      <button type="button" data-testid="weiter" onClick={() => { props.onLoadNextMatch?.(); }}>Weiter</button>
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

import { HOME, AWAY, T0, min, plan, spiel, zeige, zeigt, haengend, folgespiel, type EngineSpiel, type KopieSpiel } from './feldHaengendHelfer';

const live = (id: string, status: LiveMatch['status']): [string, LiveMatch] => [id, { id, status, homeTeam: HOME, awayTeam: AWAY, homeScore: 2, awayScore: 1 } as unknown as LiveMatch];
const setzeLive = (...e: [string, LiveMatch][]): void => { mockLiveMatches = new Map<string, LiveMatch>(e); };

beforeEach(() => {
  vi.clearAllMocks();
  mockGetLiveMatchData.mockResolvedValue(live('m12', 'NOT_STARTED')[1]);
  rechte.aktiv = new Set(['writeMatchData', 'tournamentSettings', 'leadMatches']);
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
  vi.setSystemTime(T0);
});
afterEach(() => { vi.useRealTimers(); });

const F1 = plan(spiel(9), spiel(11), spiel(12));
const um1440 = min(50); // Spiel 9: 14:40
const um1505 = min(25); // Spiel 11: 15:05

const iso = (ms: number): string => new Date(ms).toISOString();
/** Spiel 9: am Gerät ohne Netz beendet, der Anpfiff kam erst vor einer Sekunde an. */
const spaetAngekommen = (abpfiff: number): KopieSpiel => ({ id: 'm09', matchStatus: 'finished', actualStart: iso(T0 - 1_000), finishedAt: iso(abpfiff) });
const elfLaeuft: KopieSpiel = { id: 'm11', matchStatus: 'running', actualStart: iso(um1505) };

const beispiele: [string, number][] = [
  ['vor dem Anpfiff von Spiel 11 abgepfiffen', min(40)],
  ['vor dem Anpfiff von Spiel 11 durch Ablauf der Zeit beendet', um1440 + 10 * 60_000],
];

describe('@SL-295 ManagementTab: verspätet angekommener Anpfiff verdrängt das laufende Spiel nicht [App]', () => {
  it.each(beispiele)('[App] @SL-295 %s: das Cockpit zeigt weiterhin das laufende Spiel 11, ohne „Spiel 11 ist noch offen“', (_text, abpfiff) => {
    setzeLive(live('m09', 'NOT_STARTED'), live('m11', 'RUNNING'), live('m12', 'NOT_STARTED'));
    const engine: Record<string, EngineSpiel> = { m11: { anpfiffAt: um1505 } };
    const kopien: KopieSpiel[] = [{ id: 'm09', matchStatus: 'scheduled' }, elfLaeuft];
    const r = zeige(F1, engine, 1, undefined, kopien);
    expect(zeigt()).toBe('m11');
    // jetzt werden Anpfiff und Abpfiff von Spiel 9 übertragen
    kopien[0] = spaetAngekommen(abpfiff);
    setzeLive(live('m09', 'FINISHED'), live('m11', 'RUNNING'), live('m12', 'NOT_STARTED'));
    r.nochmal();
    expect(zeigt()).toBe('m11');
    expect(haengend()).toBe('');
  });

  it('[App] @SL-295 Toms Gerät kennt auch die Anpfiffzeit von Spiel 9 aus seinen Einträgen: dasselbe Bild', () => {
    setzeLive(live('m09', 'FINISHED'), live('m11', 'RUNNING'));
    zeige(F1, { m09: { anpfiffAt: um1440, beendetVorMs: 40 * 60_000 }, m11: { anpfiffAt: um1505 } }, 1, undefined, [spaetAngekommen(min(40)), elfLaeuft]);
    expect(zeigt()).toBe('m11');
    expect(haengend()).toBe('');
  });

  it('[App] @SL-295 Spiel 9 wird erst nach der Ankunft seines Anpfiffs beendet, Toms Gerät kennt beide Einträge: Spiel 11 bleibt, keine Zeile', () => {
    setzeLive(live('m09', 'FINISHED'), live('m11', 'RUNNING'), live('m12', 'NOT_STARTED'));
    zeige(F1, { m09: { anpfiffAt: um1440, beendetVorMs: 500 }, m11: { anpfiffAt: um1505 } }, 1, undefined, [spaetAngekommen(T0 - 500), elfLaeuft]);
    expect(zeigt()).toBe('m11');
    expect(haengend()).toBe('');
  });

  it('[App] @SL-295 Spiel 11 ist danach beendet: „Spiel fortsetzen“ bleibt gesperrt, wie der Server es ablehnt (dort zählt die Ankunft des Anpfiffs von Spiel 9)', () => {
    setzeLive(live('m09', 'FINISHED'), live('m11', 'FINISHED'), live('m12', 'NOT_STARTED'));
    zeige(F1, { m11: { anpfiffAt: um1505, beendetVorMs: 5_000 } }, 1, 'm11', [spaetAngekommen(min(40)), { ...elfLaeuft, matchStatus: 'finished', finishedAt: iso(T0 - 5_000) }]);
    expect(zeigt()).toBe('m11');
    expect(haengend()).toBe('');
    expect(folgespiel()).toBe('true');
  });

  it('[App] @SL-264 Gegenfall: Spiel 9 wirklich vergessen (nicht beendet), Spiel 11 später angepfiffen: die Zeile bleibt', () => {
    setzeLive(live('m09', 'NOT_STARTED'), live('m11', 'NOT_STARTED'));
    zeige(F1, {}, 1, undefined, [{ id: 'm09', matchStatus: 'running', actualStart: iso(um1440) }, elfLaeuft]);
    expect(zeigt()).toBe('m11');
    expect(haengend()).toBe('m09');
  });

  it.each([
    ['vor 10 Minuten abgepfiffen', min(10), 'm12'],
    ['über „Wieder öffnen“ vor 2 Minuten erneut beendet', min(2), 'm12'],
    ['eben im Ergebnis korrigiert', T0 - 1_000, 'm11'],
  ])('[App] @SL-276 Gegenfall: Spiel 11 wirklich später angepfiffen und %s, Spiel 9 offen: die Zeile zu Spiel 9 zu Spiel 9', (_text, ende, gezeigt) => {
    setzeLive(live('m09', 'RUNNING'), live('m11', 'FINISHED'), live('m12', 'NOT_STARTED'));
    zeige(F1, { m11: { anpfiffAt: um1505, beendetVorMs: T0 - ende } }, 1, undefined,
      [{ id: 'm09', matchStatus: 'running', actualStart: iso(um1440) }, { id: 'm11', matchStatus: 'finished', actualStart: iso(um1505), finishedAt: iso(ende) }]);
    expect(zeigt()).toBe(gezeigt);
    expect(haengend()).toBe('m09');
  });
});
