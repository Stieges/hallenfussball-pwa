/**
 * ManagementTab, @SL-275 (Feldbindung, Plan Spiel fortsetzen, PR-8): je Beispielzeile ein Test, Ebene `[App]` im Titel. Das Cockpit ist ein Stub, der liest, was
 * `ManagementTab` ihm gibt; die Feldwahl im Kopf ist echt. Die Zeilen 4 und 6 stehen zusätzlich über „Weiter“ in `ManagementTab.endstandHalten.test.tsx`.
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
  LiveCockpit: (props: { leer?: { art: string } | null; haengendeSpiele?: { id: string }[]; onPruefeHaengendes?: (id: string) => void; rueckwegZumLaufenden?: { nummer: number }; currentMatch?: { id: string } | null; upcomingMatches?: { id: string }[]; onLoadNextMatch?: () => void; istLeitung?: boolean; onKorrigieren?: (matchId: string) => void; endstandSteht?: boolean; folgespielAmFeld?: boolean }) => (
    <div data-testid="cockpit-stub" data-zeigt={props.currentMatch?.id ?? ''} data-naechstes={props.upcomingMatches?.[0]?.id ?? ''} data-leitung={String(props.istLeitung ?? false)} data-korrigieren={String(props.onKorrigieren !== undefined)} data-endstand-steht={String(props.endstandSteht)} data-folgespiel={String(props.folgespielAmFeld)} data-leer={props.leer?.art ?? ''} data-haengend={(props.haengendeSpiele ?? []).map((s) => s.id).join(',')} data-rueckweg={props.rueckwegZumLaufenden?.nummer ?? ''}>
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

import { HOME, AWAY, T0, min, plan, spiel, zeige, zeigt, rueckweg } from './feldHaengendHelfer';

const live = (id: string, status: LiveMatch['status']): [string, LiveMatch] => [id, { id, status, homeTeam: HOME, awayTeam: AWAY, homeScore: 2, awayScore: 1 } as unknown as LiveMatch];
const setzeLive = (...e: [string, LiveMatch][]): void => { mockLiveMatches = new Map<string, LiveMatch>(e); };

beforeEach(() => {
  vi.clearAllMocks();
  rechte.aktiv = new Set(['writeMatchData', 'tournamentSettings', 'leadMatches']);
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
  vi.setSystemTime(T0);
});
afterEach(() => { vi.useRealTimers(); });


const laeuft = { anpfiffAt: min(10) };
const feldwahl = (n: number): void => { act(() => { fireEvent.change(screen.getByTestId('cockpit-feldwahl'), { target: { value: String(n) } }); }); };
const leer = (): string | null => screen.getByTestId('cockpit-stub').getAttribute('data-leer');

describe('@SL-275 ManagementTab: Feldbindung des Cockpits [App]', () => {
  it('[App] @SL-275 Zeile 1: Spiel 11 läuft, Spiel 12 steht an, auf Feld 2 steht Spiel 20 an: Tom öffnet Feld 1 und sieht Spiel 11 (nicht Spiel 12, nicht Spiel 20)', () => {
    setzeLive(live('m11', 'RUNNING'), live('m12', 'NOT_STARTED'), live('m20', 'NOT_STARTED'));
    zeige(plan(spiel(11), spiel(12), spiel(20, 2)), { m11: laeuft }, 2);
    expect(zeigt()).toBe('m11');
  });

  it('[App] @SL-275 Zeile 2: Spiel 11 ist pausiert, Spiel 12 steht an, auf Feld 2 steht Spiel 20 an: Tom sieht Spiel 11 mit der angehaltenen Uhr', () => {
    setzeLive(live('m11', 'PAUSED'), live('m12', 'NOT_STARTED'), live('m20', 'NOT_STARTED'));
    zeige(plan(spiel(11), spiel(12), spiel(20, 2)), { m11: laeuft }, 2);
    expect(zeigt()).toBe('m11');
  });

  it('[App] @SL-275 Zeile 3: Spiel 11 ist wegen einer Verletzung pausiert (gleicher Zustand wie Zeile 2, andere Ursache), Spiel 12 steht an: Tom sieht Spiel 11 mit der angehaltenen Uhr', () => {
    setzeLive(live('m11', 'PAUSED'), live('m12', 'NOT_STARTED'), live('m20', 'NOT_STARTED'));
    zeige(plan(spiel(11), spiel(12), spiel(20, 2)), { m11: laeuft }, 2);
    expect(zeigt()).toBe('m11');
  });

  it('[App] @SL-275 Zeile 4: Spiel 11 läuft, Spiel 20 läuft: Olli wechselt von Feld 1 auf Feld 2 und sieht Spiel 20; Spiel 11 läuft ungestört weiter', () => {
    setzeLive(live('m11', 'RUNNING'), live('m12', 'NOT_STARTED'), live('m20', 'RUNNING'));
    zeige(plan(spiel(11), spiel(12), spiel(20, 2)), { m11: laeuft, m20: laeuft }, 2);
    feldwahl(2);
    expect(zeigt()).toBe('m20');
    expect(mockLiveMatches.get('m11')?.status).toBe('RUNNING');
  });

  it('[App] @SL-275 Zeile 5: Spiel 11 läuft, Spiel 20 ist pausiert: Olli wechselt auf Feld 2 und sieht Spiel 20 mit der angehaltenen Uhr', () => {
    setzeLive(live('m11', 'RUNNING'), live('m12', 'NOT_STARTED'), live('m20', 'PAUSED'));
    zeige(plan(spiel(11), spiel(12), spiel(20, 2)), { m11: laeuft, m20: laeuft }, 2);
    feldwahl(2);
    expect(zeigt()).toBe('m20');
  });

  it('[App] @SL-275 Zeile 6: Spiel 11 läuft, Spiel 20 ist beendet, Spiel 21 und 22 stehen an: Olli wechselt auf Feld 2 und sieht Spiel 21 zum Anpfiff (das nächste nicht angepfiffene in Spielfolge); kein Spiel wird angepfiffen', () => {
    setzeLive(live('m11', 'RUNNING'), live('m12', 'NOT_STARTED'), live('m20', 'FINISHED'), live('m21', 'NOT_STARTED'), live('m22', 'NOT_STARTED'));
    zeige(plan(spiel(11), spiel(12), spiel(20, 2, true), spiel(21, 2), spiel(22, 2)), { m11: laeuft, m20: { anpfiffAt: min(40), beendetVorMs: 25 * 60_000 } }, 2);
    feldwahl(2);
    expect(zeigt()).toBe('m21');
    expect(mockLiveMatches.get('m21')?.status).toBe('NOT_STARTED');
  });

  it('[App] @SL-275 Zeile 7: wie Zeile 6, Olli wechselt von Feld 2 zurück auf Feld 1 und sieht Spiel 11 (das laufende Spiel von Feld 1)', () => {
    setzeLive(live('m11', 'RUNNING'), live('m12', 'NOT_STARTED'), live('m20', 'FINISHED'), live('m21', 'NOT_STARTED'), live('m22', 'NOT_STARTED'));
    zeige(plan(spiel(11), spiel(12), spiel(20, 2, true), spiel(21, 2), spiel(22, 2)), { m11: laeuft, m20: { anpfiffAt: min(40), beendetVorMs: 25 * 60_000 } }, 2);
    feldwahl(2);
    feldwahl(1);
    expect(zeigt()).toBe('m11');
  });

  it('[App] @SL-275 Zeile 8: Spiel 11 läuft, auf Feld 2 sind alle Spiele beendet: Olli wechselt auf Feld 2 und sieht kein Spiel, sondern die leere Tafel (Hinweis @AB-070/@AB-071), kein beendetes Spiel als „Nächstes“', () => {
    setzeLive(live('m11', 'RUNNING'), live('m12', 'NOT_STARTED'), live('m20', 'FINISHED'), live('m21', 'FINISHED'));
    zeige(plan(spiel(11), spiel(12), spiel(20, 2, true), spiel(21, 2, true)), { m11: laeuft, m20: { anpfiffAt: min(60), beendetVorMs: 40 * 60_000 }, m21: { anpfiffAt: min(40), beendetVorMs: 25 * 60_000 } }, 2);
    feldwahl(2);
    expect(zeigt()).toBe('');
    expect(leer()).toBe('keinSpiel');
  });
});

describe('@SL-277 ManagementTab: Feldwechsel nach „Prüfen“ [App]', () => {
  it('[App] @SL-277 Feldwechsel: Tom prüft das hängende Spiel 9 (Rückweg-Zeile da), wechselt auf Feld 2 und zurück: Spiel 11 mit der Zeile zu Spiel 9, die Rückweg-Zeile ist weg', () => {
    setzeLive(live('m09', 'RUNNING'), live('m11', 'RUNNING'), live('m20', 'NOT_STARTED'));
    zeige(plan(spiel(9), spiel(11), spiel(20, 2)), { m09: { anpfiffAt: min(50) }, m11: { anpfiffAt: min(25) } }, 2);
    act(() => { fireEvent.click(screen.getByTestId('pruefen-m09')); });
    expect(zeigt()).toBe('m09');
    expect(rueckweg()).toBe('11');
    feldwahl(2);
    feldwahl(1);
    expect(zeigt()).toBe('m11');
    expect(rueckweg()).toBe('');
  });
});
