/**
 * @AB-071 Zeile 3 (Ebene „App“), aus dem Gherkin von `2026-12-03_arbeitsplatz-aufbau-und-wege.md`:
 * „zwischen zwei Spielen auf Feld 2, auf Feld 1 läuft ein Spiel“ → die Mitte zeigt den Stand des letzten Spiels (beendet, @AP-047), keinen Hinweis.
 * Geprüft mit der echten Spielauswahl des Arbeitsplatzes (`useFieldMatchSelection`, dieselbe wie die heutige Ansicht): Feld 2 hat Spiel 21 beendet
 * (vor 5 Sekunden abgepfiffen) und Spiel 22 steht an, auf Feld 1 läuft Spiel 11. Die Engine ist ein Stand-in mit dem, was die Auswahl liest.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { ReactNode } from 'react';
import { useFieldMatchSelection } from '../../../tournament-management/hooks/useFieldMatchSelection';
import { MatchEngineContext, type MatchEngineContextValue } from '../../../match-engine/matchEngineContextInstance';
import type { GeneratedSchedule } from '../../../../core/generators';
import type { LiveMatch } from '../../../../components/live-cockpit/types';

const T0 = Date.UTC(2026, 11, 10, 15, 0, 0);
const spiel = (id: string, nr: number, field: number, extra: Record<string, unknown> = {}): Record<string, unknown> => ({ id, matchNumber: nr, field, slot: nr, ...extra });
const spielplan = { allMatches: [spiel('m11', 11, 1), spiel('m21', 21, 2, { scoreA: 2, scoreB: 1 }), spiel('m22', 22, 2)] } as unknown as GeneratedSchedule;
const live = (id: string, status: LiveMatch['status']): LiveMatch => ({ id, status }) as unknown as LiveMatch;
const karte = new Map([['m11', live('m11', 'RUNNING')], ['m21', live('m21', 'FINISHED')]]);

const engine = {
  view: (id: string) => (id === 'm21' ? { result: { state: { status: 'finished', finishedAt: T0 - 5_000, baseDecidedBy: 'regular' } } } : null),
  serverNow: () => Date.now(),
  subscribe: () => () => undefined,
};

function oeffne(adresse: string) {
  const huelle = ({ children }: { children: ReactNode }) => (
    <MemoryRouter initialEntries={[adresse]}><MatchEngineContext.Provider value={{ engine } as unknown as MatchEngineContextValue}>{children}</MatchEngineContext.Provider></MemoryRouter>
  );
  return renderHook(() => useFieldMatchSelection({ numberOfFields: 2, schedule: spielplan, liveMatches: karte }), { wrapper: huelle });
}

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(T0); });
afterEach(() => { vi.useRealTimers(); });

describe('@AB-071 Zeile 3 zwischen zwei Spielen auf Feld 2, auf Feld 1 läuft ein Spiel [App]', () => {
  it('@AB-071 Zeile 3 [App] Feld 2: die Mitte zeigt das beendete Spiel 21 (Stand des letzten Spiels), nicht schon Spiel 22 und kein leeres Feld', () => {
    const r = oeffne('/tournament/t1/turniertag?f=2');
    expect(r.result.current.feld).toBe(2);
    expect(r.result.current.currentMatchData?.id).toBe('m21');
  });

  it('@AB-071 Zeile 3 [App] Gegenprobe: Feld 1 zeigt sein laufendes Spiel, das beendete Spiel von Feld 2 gehört nicht dorthin', () => {
    const r = oeffne('/tournament/t1/turniertag?f=1');
    expect(r.result.current.currentMatchData?.id).toBe('m11');
  });
});
