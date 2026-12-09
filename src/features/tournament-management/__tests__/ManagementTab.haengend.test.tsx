/**
 * ManagementTab, @SL-264 und @SL-276 (Plan Spiel fortsetzen, PR-8): je Beispielzeile ein Test, Ebene `[App]` im Titel. Das Cockpit ist ein Stub, der liest,
 * was `ManagementTab` ihm gibt: gezeigtes Spiel, hängende Spiele (Zeile), Endstand und Folgespiel. Spiel 9 um 14:40, Spiel 11 um 15:05 angepfiffen.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, screen } from '@testing-library/react';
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

import { HOME, AWAY, T0, min, plan, spiel, zeige, zeigt, haengend, rueckweg, endstandSteht, folgespiel } from './feldHaengendHelfer';

const live = (id: string, status: LiveMatch['status']): [string, LiveMatch] => [id, { id, status, homeTeam: HOME, awayTeam: AWAY, homeScore: 2, awayScore: 1 } as unknown as LiveMatch];
const setzeLive = (...e: [string, LiveMatch][]): void => { mockLiveMatches = new Map<string, LiveMatch>(e); };

beforeEach(() => {
  vi.clearAllMocks();
  rechte.aktiv = new Set(['writeMatchData', 'tournamentSettings', 'leadMatches']);
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
  vi.setSystemTime(T0);
});
afterEach(() => { vi.useRealTimers(); });

const F1 = plan(spiel(9), spiel(11), spiel(12));
const um1440 = min(50); // Spiel 9: 14:40
const um1505 = min(25); // Spiel 11: 15:05

describe('@SL-264 ManagementTab: hängendes älteres Spiel als Zeile über der Karte [App]', () => {
  it('[App] @SL-264 Zeile 1: Spiel 9 um 14:40 angepfiffen, Uhr angehalten (pausiert), nie beendet; Spiel 11 um 15:05 läuft: das Cockpit zeigt Spiel 11 und bekommt die Zeile zu Spiel 9', () => {
    setzeLive(live('m09', 'PAUSED'), live('m11', 'RUNNING'), live('m12', 'NOT_STARTED'));
    zeige(F1, { m09: { anpfiffAt: um1440 }, m11: { anpfiffAt: um1505 } });
    expect(haengend()).toBe('m09');
    expect(zeigt()).toBe('m11');
  });

  it('[App] @SL-264 Zeile 2: Spiel 9 läuft, Abpfiff vergessen; Spiel 11 ist beendet: dieselbe Zeile, und „Spiel fortsetzen“ für Spiel 11 bleibt erreichbar (Endstand steht, kein Folgespiel)', () => {
    setzeLive(live('m09', 'RUNNING'), live('m11', 'FINISHED'), live('m12', 'NOT_STARTED'));
    zeige(F1, { m09: { anpfiffAt: um1440 }, m11: { anpfiffAt: um1505, beendetVorMs: 5_000 } });
    expect(haengend()).toBe('m09');
    expect(zeigt()).toBe('m11');
    expect(endstandSteht()).toBe('true');
    expect(folgespiel()).toBe('false');
  });

  it('[App] @SL-264 Zeile 3: Spiel 9 ist beendet, Spiel 11 läuft: keine solche Zeile', () => {
    setzeLive(live('m09', 'FINISHED'), live('m11', 'RUNNING'));
    zeige(F1, { m09: { anpfiffAt: um1440, beendetVorMs: 600_000 }, m11: { anpfiffAt: um1505 } });
    expect(haengend()).toBe('');
    expect(zeigt()).toBe('m11');
  });

  it('[App] @SL-264 Zeile 4: Toms Cockpit wird neu geladen: die Zeile steht weiterhin da, auch nach 5 Minuten ohne Tippen', () => {
    setzeLive(live('m09', 'PAUSED'), live('m11', 'RUNNING'));
    const r = zeige(F1, { m09: { anpfiffAt: um1440 }, m11: { anpfiffAt: um1505 } });
    r.neuLaden();
    expect(haengend()).toBe('m09');
    act(() => { vi.advanceTimersByTime(5 * 60_000); });
    expect(haengend()).toBe('m09');
    expect(zeigt()).toBe('m11');
  });

  it('[App] @SL-264 Zeile 4 (Weg im Konto): nach dem Neuladen gibt es keine Engine-Kopie, nur den Anpfiff laut Server (`actualStart`) beider Spiele: die Zeile steht trotzdem da', () => {
    setzeLive(live('m09', 'NOT_STARTED'), live('m11', 'NOT_STARTED')); // keine Engine-Zeit, der Status kommt aus der Kopie
    const kopien = [
      { id: 'm09', matchStatus: 'running', actualStart: new Date(um1440).toISOString() },
      { id: 'm11', matchStatus: 'running', actualStart: new Date(um1505).toISOString() },
    ];
    const r = zeige(F1, {}, 1, undefined, kopien);
    r.neuLaden();
    expect(haengend()).toBe('m09');
    expect(zeigt()).toBe('m11');
  });

  it('[App] @SL-264 Zeile 5: Tom beendet Spiel 9: keine solche Zeile mehr', () => {
    setzeLive(live('m09', 'RUNNING'), live('m11', 'RUNNING'));
    const r = zeige(F1, { m09: { anpfiffAt: um1440 }, m11: { anpfiffAt: um1505 } });
    expect(haengend()).toBe('m09');
    setzeLive(live('m09', 'FINISHED'), live('m11', 'RUNNING'));
    r.nochmal();
    expect(haengend()).toBe('');
  });

  it('[App] @SL-264 Zeile 6: Spiel 9 ist wegen einer Verletzung pausiert, Spiel 11 noch nicht angepfiffen: keine solche Zeile, Spiel 9 ist das geleitete Spiel', () => {
    setzeLive(live('m09', 'PAUSED'), live('m11', 'NOT_STARTED'));
    zeige(F1, { m09: { anpfiffAt: um1440 } });
    expect(haengend()).toBe('');
    expect(zeigt()).toBe('m09');
  });

  it('[App] @SL-264 „Prüfen“ (Frage 6): Spiel 9 öffnet sich zur Ansicht, die Zeile verschwindet für das gezeigte Spiel selbst', () => {
    setzeLive(live('m09', 'RUNNING'), live('m11', 'RUNNING'));
    const r = zeige(F1, { m09: { anpfiffAt: um1440 }, m11: { anpfiffAt: um1505 } });
    act(() => { fireEvent.click(screen.getByTestId('pruefen-m09')); });
    expect(zeigt()).toBe('m09');
    expect(haengend()).toBe('');
    r.nochmal(); // bewusst geöffnet: bleibt stehen, auch wenn Spiel 9 selbst hängt
    expect(zeigt()).toBe('m09');
  });
});

describe('@SL-276 ManagementTab: das Cockpit zeigt das später angepfiffene Spiel statt des hängenden [App]', () => {
  it('[App] @SL-276 Zeile 1 mit vorher über „Weiter“ gewähltem Spiel 9: ein anderes Gerät pfeift Spiel 11 an: das Cockpit zeigt Spiel 11 und die Zeile zu Spiel 9', async () => {
    const engineSpiele: Record<string, { anpfiffAt: number }> = {};
    setzeLive(live('m08', 'NOT_STARTED'), live('m09', 'NOT_STARTED'));
    mockGetLiveMatchData.mockResolvedValue(live('m09', 'NOT_STARTED')[1]); // Spiel 8 und danach Spiel 9 werden geladen
    const r = zeige(plan(spiel(8), spiel(9), spiel(11)), engineSpiele);
    expect(zeigt()).toBe('m08');
    await act(async () => { fireEvent.click(screen.getByTestId('weiter')); }); // Spiel 8 → Spiel 9 ist gewählt, das Laden schließt ab
    expect(zeigt()).toBe('m09');
    engineSpiele.m09 = { anpfiffAt: um1440 };
    engineSpiele.m11 = { anpfiffAt: um1505 };
    setzeLive(live('m08', 'NOT_STARTED'), live('m09', 'RUNNING'), live('m11', 'RUNNING'));
    r.nochmal();
    expect(zeigt()).toBe('m11');
    expect(haengend()).toBe('m09');
  });

  it('[App] @SL-276 Zeile 1: Spiel 9 angehalten, beendet wurde es nie; Spiel 11 läuft (Tom): das Cockpit zeigt Spiel 11, nicht Spiel 9, und darüber die Warnzeile zu Spiel 9', () => {
    setzeLive(live('m09', 'PAUSED'), live('m11', 'RUNNING'), live('m12', 'NOT_STARTED'));
    zeige(F1, { m09: { anpfiffAt: um1440 }, m11: { anpfiffAt: um1505 } });
    expect(zeigt()).toBe('m11');
    expect(haengend()).toBe('m09');
  });

  it('[App] @SL-276 Zeile 2: Spiel 9 läuft, Abpfiff vergessen; Spiel 11 läuft (Olli): Spiel 11 (nicht Spiel 9), dieselbe Zeile', () => {
    setzeLive(live('m09', 'RUNNING'), live('m11', 'RUNNING'));
    zeige(F1, { m09: { anpfiffAt: um1440 }, m11: { anpfiffAt: um1505 } });
    expect(zeigt()).toBe('m11');
    expect(haengend()).toBe('m09');
  });

  it('[App] @SL-276 Zeile 3: Spiel 9 läuft, Abpfiff vergessen; Spiel 11 ist beendet (Olli): Spiel 11 mit dem Endstand, „Spiel fortsetzen“ bleibt erreichbar, dieselbe Zeile', () => {
    setzeLive(live('m09', 'RUNNING'), live('m11', 'FINISHED'));
    zeige(F1, { m09: { anpfiffAt: um1440 }, m11: { anpfiffAt: um1505, beendetVorMs: 10_000 } });
    expect(zeigt()).toBe('m11');
    expect(endstandSteht()).toBe('true');
    expect(folgespiel()).toBe('false');
    expect(haengend()).toBe('m09');
  });

  it('[App] @SL-276 Zeile 4 (Gegenfall): Spiel 9 wegen Verletzung pausiert, Spiel 11 noch nicht angepfiffen (Tom): Spiel 9, keine solche Zeile', () => {
    setzeLive(live('m09', 'PAUSED'), live('m11', 'NOT_STARTED'));
    zeige(F1, { m09: { anpfiffAt: um1440 } });
    expect(zeigt()).toBe('m09');
    expect(haengend()).toBe('');
  });

  it('[App] @SL-276 Zeile 5: Spiel 9 läuft noch; Spiel 11 ist seit 5 Minuten beendet, Spiel 12 steht an (Tom): Spiel 12 zum Anpfiff (nicht mehr Spiel 11), darüber die Zeile zu Spiel 9', () => {
    setzeLive(live('m09', 'RUNNING'), live('m11', 'FINISHED'), live('m12', 'NOT_STARTED'));
    zeige(F1, { m09: { anpfiffAt: um1440 }, m11: { anpfiffAt: um1505, beendetVorMs: 5 * 60_000 } });
    expect(zeigt()).toBe('m12');
    expect(haengend()).toBe('m09');
  });

  it('[App] @SL-276 Zeile 3 → Zeile 5 (echter Übergang): Spiel 11 ist vor 10 Sekunden beendet (Endstand steht); 21 Sekunden später ist die Frist vorbei: das Cockpit zeigt Spiel 12 mit der Zeile zu Spiel 9', () => {
    setzeLive(live('m09', 'RUNNING'), live('m11', 'FINISHED'), live('m12', 'NOT_STARTED'));
    zeige(F1, { m09: { anpfiffAt: um1440 }, m11: { anpfiffAt: um1505, beendetVorMs: 10_000 } });
    expect(zeigt()).toBe('m11');
    act(() => { vi.advanceTimersByTime(21_000); });
    expect(zeigt()).toBe('m12');
    expect(haengend()).toBe('m09');
  });

  it('[App] @SL-275 Zeile 1 (Folge zu @SL-276 Zeile 5): Spiel 9 und 11 nur mit Anpfiff laut Server, Spiel 11 seit 5 Minuten beendet, Spiel 12 wurde hier angepfiffen (nur Engine-Zeit): das Cockpit bleibt bei Spiel 12 (nicht Spiel 13), darüber die Zeile zu Spiel 9', () => {
    setzeLive(live('m11', 'FINISHED'), live('m12', 'RUNNING'), live('m13', 'NOT_STARTED'));
    const kopien = [
      { id: 'm09', matchStatus: 'running', actualStart: new Date(um1440).toISOString() },
      { id: 'm11', matchStatus: 'finished', actualStart: new Date(um1505).toISOString() },
    ];
    zeige(plan(spiel(9), spiel(11), spiel(12), spiel(13)), { m12: { anpfiffAt: min(1) } }, 1, undefined, kopien);
    expect(zeigt()).toBe('m12');
    expect(haengend()).toBe('m09');
  });

  it('[App] @SL-276 Zeile 6: Spiel 9 läuft noch; Spiel 11 ist seit 5 Minuten beendet, auf Feld 1 steht nichts mehr an (Tom): Spiel 9 zum Beenden, keine Zeile', () => {
    setzeLive(live('m09', 'RUNNING'), live('m11', 'FINISHED'));
    zeige(plan(spiel(9), spiel(11)), { m09: { anpfiffAt: um1440 }, m11: { anpfiffAt: um1505, beendetVorMs: 5 * 60_000 } });
    expect(zeigt()).toBe('m09');
    expect(haengend()).toBe('');
  });
});

describe('@SL-277 ManagementTab: Rückweg nach „Prüfen“ [App]', () => {
  const geprueft = () => {
    setzeLive(live('m09', 'RUNNING'), live('m11', 'RUNNING'), live('m12', 'NOT_STARTED'));
    const engine: Record<string, { anpfiffAt: number; beendetVorMs?: number }> = { m09: { anpfiffAt: um1440 }, m11: { anpfiffAt: um1505 } };
    const r = zeige(F1, engine);
    act(() => { fireEvent.click(screen.getByTestId('pruefen-m09')); });
    return { ...r, engine };
  };

  it('[App] @SL-277 Zeile 1: Tom tippt in der Zeile „Prüfen“: das Cockpit zeigt Spiel 9, darüber „Spiel 11 läuft – zurück“; Spiel 11 läuft weiter', () => {
    geprueft();
    expect(zeigt()).toBe('m09');
    expect(rueckweg()).toBe('11');
    expect(mockLiveMatches.get('m11')?.status).toBe('RUNNING');
  });

  it('[App] @SL-277 Zeile 2: Tom tippt „Zu Spiel 11“, ohne Spiel 9 zu ändern: das Cockpit zeigt wieder Spiel 11 mit der Zeile zu Spiel 9', () => {
    geprueft();
    act(() => { fireEvent.click(screen.getByTestId('zurueck')); });
    expect(zeigt()).toBe('m11');
    expect(haengend()).toBe('m09');
    expect(rueckweg()).toBe('');
  });

  it('[App] @SL-277 Zeile 3: Tom beendet Spiel 9 nach „Prüfen“: das Cockpit zeigt wieder Spiel 11, keine Zeile zu Spiel 9 und keine Rückweg-Zeile', () => {
    const r = geprueft();
    setzeLive(live('m09', 'FINISHED'), live('m11', 'RUNNING'), live('m12', 'NOT_STARTED'));
    r.engine.m09 = { anpfiffAt: um1440, beendetVorMs: 1_000 };
    r.nochmal();
    expect(zeigt()).toBe('m11');
    expect(haengend()).toBe('');
    expect(rueckweg()).toBe('');
  });
});
