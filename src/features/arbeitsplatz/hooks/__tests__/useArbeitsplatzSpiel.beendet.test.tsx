/**
 * `useArbeitsplatzSpiel`, Ebene „App“: ein am Gerät beendetes Spiel erscheint nie als Tafel vor Anpfiff (@AB-046 Zeile 2, @ZM-180). Schwere Hooks ersetzt wie in `.feld.test.tsx`.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { ReactNode } from 'react';
import { createMockTournament } from '../../../../test/factories';
import type { GeneratedSchedule } from '../../../../core/generators';
import type { Match } from '../../../../types/tournament';
import { useArbeitsplatzSpiel } from '../useArbeitsplatzSpiel';

const engine = vi.hoisted((): { live: Map<string, unknown> } => ({ live: new Map() }));
vi.mock('../../../../hooks/useCockpitExecution', () => ({ useCockpitExecution: () => ({ liveMatches: engine.live, getLiveMatchData: () => null, engineBereit: false }) }));
vi.mock('../../../../hooks/useBreakpoint', () => ({ useBreakpoint: () => ({ isMobile: false, isTablet: false, isDesktop: true }) }));
vi.mock('../../../../hooks/useOnlineStatus', () => ({ useOnlineStatus: () => ({ isOnline: true }) }));
vi.mock('../../../../hooks/useRedCardSuspensions', () => ({ useRedCardSuspensions: () => [] }));
vi.mock('../../../../components/live-cockpit/hooks', () => ({ useCockpitPhase: () => 'vorAnpfiff', useSideOrder: () => ({ links: 'home', rechts: 'away' }) }));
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
const beendet = { id: 'm1', matchNumber: 1, field: 1, matchStatus: 'finished', scoreA: 1, scoreB: 1, scheduledTime: new Date(T0) } as unknown as Match;
const plan = (matches: Match[]): GeneratedSchedule => ({ allMatches: matches.map((m) => ({ id: m.id, matchNumber: m.matchNumber, field: m.field, slot: m.matchNumber, startTime: m.scheduledTime })) }) as unknown as GeneratedSchedule;

function oeffne(geschlossen: boolean) {
  const turnier = createMockTournament({ id: 't1', numberOfFields: 1, matches: [beendet] });
  const huelle = ({ children }: { children: ReactNode }) => <MemoryRouter initialEntries={['/tournament/t1/turniertag?f=1']}>{children}</MemoryRouter>;
  return renderHook(() => useArbeitsplatzSpiel({ tournament: turnier, schedule: plan([beendet]), geschlossen }), { wrapper: huelle });
}

beforeEach(() => { engine.live = new Map(); });

describe('Ein am Gerät beendetes Spiel erscheint nie als Tafel vor Anpfiff [App]', () => {
  it('@AB-046 Zeile 2 [App] frisches Gerät, Turnier offen, Spiel am Server beendet, Engine-Kopie noch leer: die Mitte zeigt „Kein Spiel mehr“, nie die Tafel vor Anpfiff', () => {
    engine.live = new Map([['m1', { id: 'm1', status: 'NOT_STARTED', events: [] }]]);
    const ansicht = oeffne(false).result.current.ansicht;
    expect(ansicht.art).toBe('leer');
    expect(ansicht.art === 'leer' ? ansicht.hinweis.art : undefined).toBe('keinSpielMehr');
  });

  it('Zusatz (ohne Kennung) zu @AB-046 Zeile 2 [App] Turnier abgeschlossen, Engine-Kopie noch leer: „laedt“, nach dem Nachholen (FINISHED) die Tafel des beendeten Spiels', () => {
    engine.live = new Map([['m1', { id: 'm1', status: 'NOT_STARTED', events: [] }]]);
    const r = oeffne(true);
    expect(r.result.current.ansicht.art).toBe('laedt');
    engine.live = new Map([['m1', { id: 'm1', status: 'FINISHED', events: [] }]]);
    r.rerender();
    expect(r.result.current.ansicht.art).toBe('tafel');
  });
});
