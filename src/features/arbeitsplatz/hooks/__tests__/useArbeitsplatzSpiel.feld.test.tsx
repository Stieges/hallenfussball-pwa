/**
 * Das Feld des Arbeitsplatzes beim Öffnen auf Ebene `useArbeitsplatzSpiel` (Ebene „App“), aus dem Gherkin von @AB-036 und @AB-046 Zeile 1
 * (docs/anforderungen/2026-12-03_arbeitsplatz-aufbau-und-wege.md): die lokale Kopie geht vor, der Stand vom Gerät steht sofort da, auch wenn der Engine-Stand
 * noch fehlt; Feld und Spiel stammen aus derselben Wahl. Die schweren Hooks (Engine, Tafel) sind ersetzt; echt sind Feldwahl, Spielauswahl und Lage der Felder.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { ReactNode } from 'react';
import { createMockTournament } from '../../../../test/factories';
import type { GeneratedSchedule } from '../../../../core/generators';
import type { Match } from '../../../../types/tournament';
import { useArbeitsplatzSpiel } from '../useArbeitsplatzSpiel';
import { useFieldMatchSelection } from '../../../tournament-management/hooks/useFieldMatchSelection';

const engine = vi.hoisted((): { bereit: boolean; live: Map<string, unknown> } => ({ bereit: false, live: new Map() }));
vi.mock('../../../../hooks/useCockpitExecution', () => ({ useCockpitExecution: () => ({ liveMatches: engine.live, getLiveMatchData: () => null, engineBereit: engine.bereit }) }));
vi.mock('../../../../hooks/useBreakpoint', () => ({ useBreakpoint: () => ({ isMobile: false, isTablet: false, isDesktop: true }) }));
vi.mock('../../../../hooks/useOnlineStatus', () => ({ useOnlineStatus: () => ({ isOnline: true }) }));
vi.mock('../../../../hooks/useRedCardSuspensions', () => ({ useRedCardSuspensions: () => [] }));
vi.mock('../../../../components/live-cockpit/hooks', () => ({ useCockpitPhase: () => 'leer', useSideOrder: () => ({ links: 'home', rechts: 'away' }) }));
vi.mock('../../../../components/live-cockpit/hooks/useCockpitStufe', () => ({ useCockpitStufe: () => 'normal' }));
vi.mock('../../../../components/live-cockpit/hooks/useCockpitNotices', () => ({ useCockpitNotices: () => ({ aktuell: null, schliesse: vi.fn() }) }));
vi.mock('../../../../components/live-cockpit/hooks/useEnginePhase', () => ({ useEnginePhase: () => ({ status: 'running' }) }));
vi.mock('../../../tournament-management/hooks/useEngineMatchInit', () => ({
  useEngineMatchInit: () => ({ awaitingTeams: false, notOnEngineReason: null, engineReadyError: false, isInitializingMatch: false, handleRetryEngineReady: vi.fn() }),
}));
vi.mock('../../../tournament-management/hooks/useCockpitLeerGrund', () => ({ useCockpitLeerGrund: () => ({ leer: null }) }));
vi.mock('../../../tournament-management/model/toCockpitBoxes', () => ({ toCockpitBoxes: () => undefined, toCockpitSpielzeit: () => undefined }));
vi.mock('../../../match-engine/useEngineOutboxSummary', () => ({ useEngineOutboxSummary: () => ({ pendingCount: 0 }) }));

const T0 = Date.UTC(2026, 11, 10, 9, 0, 0);
const spiel = (id: string, nr: number, field: number, matchStatus: Match['matchStatus']): Match => ({ id, matchNumber: nr, field, matchStatus, scheduledTime: new Date(T0 + nr * 60_000) }) as unknown as Match;
const plan = (matches: Match[]): GeneratedSchedule => ({ allMatches: matches.map((m) => ({ id: m.id, matchNumber: m.matchNumber, field: m.field, slot: m.matchNumber, startTime: m.scheduledTime })) }) as unknown as GeneratedSchedule;

function oeffne(matches: Match[], adresse = '/tournament/t1/turniertag') {
  const turnier = createMockTournament({ id: 't1', numberOfFields: 2, matches });
  const huelle = ({ children }: { children: ReactNode }) => <MemoryRouter initialEntries={[adresse]}>{children}</MemoryRouter>;
  return renderHook(() => useArbeitsplatzSpiel({ tournament: turnier, schedule: plan(matches), geschlossen: false }), { wrapper: huelle });
}

beforeEach(() => { engine.bereit = false; engine.live = new Map(); localStorage.clear(); });

describe('@AB-036 / @AB-046 Zeile 1 Die lokale Kopie geht vor, der Engine-Stand berichtigt [App]', () => {
  it('Zusatz (ohne Kennung) [App] zu @AB-036 Zeile 2: Feld 2 sofort (lokale Kopie kennt das laufende Spiel auf Feld 2, die Engine fehlt)', () => {
    const r = oeffne([spiel('m11', 1, 1, 'scheduled'), spiel('m21', 2, 2, 'running')]);
    expect(r.result.current.feld).toBe(2);
  });

  it('@AB-036 Zeile 4 [App] Gegenprobe: auf keinem Feld läuft ein Spiel laut Kopie, die Engine fehlt: Feld 1 sofort', () => {
    const r = oeffne([spiel('m11', 1, 1, 'scheduled'), spiel('m21', 2, 2, 'scheduled')]);
    expect(r.result.current.feld).toBe(1);
  });

  it('Zusatz (ohne Kennung) [App] zu @AB-036 Zeile 1: die Adresse nennt Feld 1, die Kopie kennt ein laufendes Spiel auf Feld 2: Feld 1 (die Adresse geht vor)', () => {
    const r = oeffne([spiel('m11', 1, 1, 'scheduled'), spiel('m21', 2, 2, 'running')], '/tournament/t1/turniertag?f=1');
    expect(r.result.current.feld).toBe(1);
  });

  it('@AB-046 Zeile 1 [App] (teilweise, „gespeichert“ folgt in PR-C) das Gerät kennt das Turnier und das laufende Spiel (lokale Kopie), der Engine-Stand fehlt noch: der Stand vom Gerät steht sofort da (die Tafel von Feld 2, kein Ladezustand)', () => {
    engine.live = new Map([['m21', { id: 'm21', status: 'RUNNING' }]]);
    const r = oeffne([spiel('m11', 1, 1, 'scheduled'), spiel('m21', 2, 2, 'running')]);
    expect(r.result.current.feld).toBe(2);
    const ansicht = r.result.current.ansicht;
    expect(ansicht.art).toBe('tafel');
    // die Tafel trägt das Spiel von Feld 2: Feld und Spiel stammen aus derselben Wahl
    expect(ansicht.art === 'tafel' ? ansicht.tafel.match?.id : undefined).toBe('m21');
  });

  it('@AB-046 Zeile 1 [App] (teilweise, „gespeichert“ folgt in PR-C) das Gerät führt Spiel m15 als laufend (2:1), die Engine kennt zuerst nur das Folgespiel m17: nie das Folgespiel mit 0:0, danach die Tafel von m15', () => {
    const matches = [{ ...spiel('m15', 1, 1, 'running'), scoreA: 2, scoreB: 1 } as Match, spiel('m17', 2, 1, 'scheduled')];
    engine.live = new Map([['m17', { id: 'm17', status: 'NOT_STARTED', events: [] }]]);
    const r = oeffne(matches, '/tournament/t1/turniertag?f=1');
    const zeigtM17 = () => { const a = r.result.current.ansicht; return a.art === 'tafel' && a.tafel.match?.id === 'm17'; };
    expect(zeigtM17()).toBe(false);
    expect(r.result.current.ansicht.art).toBe('laedt');
    engine.live = new Map([['m17', { id: 'm17', status: 'NOT_STARTED', events: [] }], ['m15', { id: 'm15', status: 'RUNNING', events: [] }]]);
    r.rerender();
    const ansicht = r.result.current.ansicht;
    expect(ansicht.art).toBe('tafel');
    expect(ansicht.art === 'tafel' ? ansicht.tafel.match?.id : undefined).toBe('m15');
  });

  it.each(['?f=abc', '?f=', '?f=3'])('Zusatz (ohne Kennung) [App] zu @AB-036 Zeile 2: die Adresse nennt kein gültiges Feld (%s bei zwei Feldern), die Kopie kennt Feld 2: vorläufig Feld 2, nicht Feld 1', (suche) => {
    const r = oeffne([spiel('m11', 1, 1, 'scheduled'), spiel('m21', 2, 2, 'running')], `/tournament/t1/turniertag${suche}`);
    expect(r.result.current.feld).toBe(2);
  });
});

describe('Die heutige Ansicht (ohne `feldVorlaeufig`) bleibt bei Feld 1 [App]', () => {
  it.each(['', '?f=abc', '?f=3'])('Zusatz (ohne Kennung) [App] `useFieldMatchSelection` ohne vorläufiges Feld, Adresse „%s“: Feld 1', (suche) => {
    const matches = [spiel('m11', 1, 1, 'scheduled'), spiel('m21', 2, 2, 'running')];
    const huelle = ({ children }: { children: ReactNode }) => <MemoryRouter initialEntries={[`/tournament/t1/live${suche}`]}>{children}</MemoryRouter>;
    const r = renderHook(() => useFieldMatchSelection({ numberOfFields: 2, schedule: plan(matches), liveMatches: new Map(), tournamentMatches: matches }), { wrapper: huelle });
    expect(r.result.current.feld).toBe(1);
  });
});
