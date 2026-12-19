/**
 * Das gezeigte Feld des Arbeitsplatzes gilt nur für dieses Gerät (Ebene „App“), aus dem Gherkin von @AB-035
 * (docs/anforderungen/2026-12-03_arbeitsplatz-aufbau-und-wege.md): Feld 2 wählen steht in der Adresse, Neuladen behält es, ein zweites Gerät
 * zeigt weiter sein eigenes Feld. Die schweren Hooks (Engine, Tafel) sind ersetzt; echt sind Feldwahl, Spielauswahl und Lage der Felder.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom';
import type { ReactNode } from 'react';
import { createMockTournament } from '../../../../test/factories';
import type { GeneratedSchedule } from '../../../../core/generators';
import type { Match } from '../../../../types/tournament';
import { useArbeitsplatzSpiel } from '../useArbeitsplatzSpiel';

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

vi.mock('../useFeldStaende', () => ({ useFeldStaende: () => [] }));

const T0 = Date.UTC(2026, 11, 10, 9, 0, 0);
const spiel = (id: string, nr: number, field: number, matchStatus: Match['matchStatus']): Match => ({ id, matchNumber: nr, field, matchStatus, scheduledTime: new Date(T0 + nr * 60_000) }) as unknown as Match;
const plan = (matches: Match[]): GeneratedSchedule => ({ allMatches: matches.map((m) => ({ id: m.id, matchNumber: m.matchNumber, field: m.field, slot: m.matchNumber, startTime: m.scheduledTime })) }) as unknown as GeneratedSchedule;
const MATCHES = [spiel('m11', 1, 1, 'running'), spiel('m21', 2, 2, 'running')];

/** Ein „Gerät“: eigene Adresse, eigener Verlauf */
function geraet(adresse: string) {
  const turnier = createMockTournament({ id: 't1', numberOfFields: 2, matches: MATCHES });
  const huelle = ({ children }: { children: ReactNode }) => <MemoryRouter initialEntries={[adresse]}>{children}</MemoryRouter>;
  return renderHook(() => ({ spiel: useArbeitsplatzSpiel({ tournament: turnier, schedule: plan(MATCHES), geschlossen: false }), ort: useLocation(), zurueck: useNavigate() }), { wrapper: huelle });
}

beforeEach(() => { engine.bereit = true; engine.live = new Map(); localStorage.clear(); });

describe('@AB-035 Das gezeigte Feld steht in der Adresse und gilt nur für dieses Gerät [App]', () => {
  it('@AB-035 [App] Olli wählt „Feld 2“: das Feld steht in der Adresse und ersetzt den Eintrag (der Zurück-Weg des Browsers bleibt frei davon)', () => {
    const olli = geraet('/tournament/t1/turniertag?f=1');
    act(() => { olli.result.current.spiel.wechsleFeld(2); });
    expect(olli.result.current.ort.search).toBe('?f=2');
    expect(olli.result.current.spiel.feld).toBe(2);
    // `replace`: es gibt keinen früheren Eintrag, zu dem „zurück“ führt
    act(() => { void olli.result.current.zurueck(-1); });
    expect(olli.result.current.ort.search).toBe('?f=2');
  });

  it('@AB-035 [App] nach dem Neuladen (Adresse mit „f=2“) sieht Olli wieder Feld 2', () => {
    const neuGeladen = geraet('/tournament/t1/turniertag?f=2');
    expect(neuGeladen.result.current.spiel.feld).toBe(2);
  });

  it('@AB-035 [App] auf Marias Laptop zeigt sich weiter das Feld, das Maria gewählt hat (je Gerät eine eigene Adresse)', () => {
    const olli = geraet('/tournament/t1/turniertag?f=1');
    const maria = geraet('/tournament/t1/turniertag?f=1');
    act(() => { olli.result.current.spiel.wechsleFeld(2); });
    expect(olli.result.current.spiel.feld).toBe(2);
    expect(maria.result.current.spiel.feld).toBe(1);
    expect(maria.result.current.ort.search).toBe('?f=1');
  });
});
