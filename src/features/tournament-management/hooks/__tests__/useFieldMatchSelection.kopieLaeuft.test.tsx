/**
 * useFieldMatchSelection ohne `feldVorlaeufig` (heutige Ansicht und Arbeitsplatz): die Regel „Turnierkopie führt ein Spiel als laufend, die Engine kennt es noch nicht“
 * (@AB-046 Zeile 1, keine falschen Zahlen) und „am Gerät beendetes Spiel bleibt beendet“ (@AB-071 Zeile 2, @ZM-180). Zusatztests ohne eigene Kennung.
 */
import { describe, expect, it } from 'vitest';
import { renderHook } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { ReactNode } from 'react';
import type { GeneratedSchedule } from '../../../../core/generators';
import type { Match } from '../../../../types/tournament';
import type { LiveMatch } from '../../../../components/live-cockpit/types';
import { useFieldMatchSelection } from '../useFieldMatchSelection';

const T0 = Date.UTC(2026, 11, 10, 9, 0, 0);
const spiel = (id: string, nr: number, matchStatus: Match['matchStatus'], extra: Partial<Match> = {}): Match => ({ id, matchNumber: nr, field: 1, matchStatus, scheduledTime: new Date(T0 + nr * 60_000), ...extra }) as unknown as Match;
const plan = (matches: Match[]): GeneratedSchedule => ({ allMatches: matches.map((m) => ({ id: m.id, matchNumber: m.matchNumber, field: m.field, slot: m.matchNumber, startTime: m.scheduledTime })) }) as unknown as GeneratedSchedule;
const live = (...e: [string, LiveMatch['status']][]): ReadonlyMap<string, LiveMatch> => new Map(e.map(([id, status]) => [id, { id, status, events: [] } as unknown as LiveMatch]));

function waehle(matches: Match[], liveMatches: ReadonlyMap<string, LiveMatch>) {
  const huelle = ({ children }: { children: ReactNode }) => <MemoryRouter initialEntries={['/tournament/t1/live']}>{children}</MemoryRouter>;
  return renderHook(() => useFieldMatchSelection({ numberOfFields: 1, schedule: plan(matches), liveMatches, tournamentMatches: matches }), { wrapper: huelle }).result.current.currentMatchData?.id;
}

const laufend = [spiel('m15', 15, 'running', { scoreA: 2, scoreB: 1 }), spiel('m17', 17, 'scheduled')];

describe('Turnierkopie führt ein Spiel als laufend [Hook]', () => {
  it('Zusatz (ohne Kennung) [Hook] zu @AB-046 Zeile 1: die Kopie führt m15 als laufend (2:1), die Engine kennt nur das Folgespiel m17: gewählt ist m15', () => {
    expect(waehle(laufend, live(['m17', 'NOT_STARTED']))).toBe('m15');
  });

  it('Zusatz (ohne Kennung) [Hook] zu @AB-046 Zeile 1: die Kopie führt m15 als laufend, die Engine hat m15 leer (NOT_STARTED) und m17: gewählt ist m15, nie m17 mit 0:0', () => {
    expect(waehle(laufend, live(['m15', 'NOT_STARTED'], ['m17', 'NOT_STARTED']))).toBe('m15');
  });

  it('Gegenprobe [Hook]: die Engine kennt m15 schon als beendet, die Kopie sagt noch „running“: die Kopie hält es nicht fest', () => {
    expect(waehle(laufend, live(['m15', 'FINISHED'], ['m17', 'NOT_STARTED']))).not.toBe('m15');
  });
});

describe('Laufend ohne Stand [Hook]', () => {
  it('Zusatz (ohne Kennung) [Hook] zu @SL-075: die Kopie führt Spiel 2 als laufend, aber ohne Stand, die Engine kennt es nicht: die Kopie greift nicht, gewählt ist das erste offene Spiel 1', () => {
    const ohneStand = [spiel('m1', 1, 'scheduled'), spiel('m2', 2, 'running')];
    expect(waehle(ohneStand, live())).toBe('m1');
  });
});

describe('Am Gerät beendetes Spiel bleibt beendet [Hook]', () => {
  const beendet = [spiel('m1', 1, 'finished', { scoreA: 1, scoreB: 1 })];

  it('Zusatz (ohne Kennung) zu @AB-071 Zeile 2 [Hook] Kopie beendet 1:1, Engine-Kopie NOT_STARTED: keine Auswahl', () => {
    expect(waehle(beendet, live(['m1', 'NOT_STARTED']))).toBeUndefined();
  });

  it('Gegenbeispiel [Hook]: Kopie angesetzt, Engine-Kopie NOT_STARTED: das geladene Spiel wird gewählt', () => {
    expect(waehle([spiel('m1', 1, 'scheduled')], live(['m1', 'NOT_STARTED']))).toBe('m1');
  });

  it('Gegenbeispiel [Hook]: Kopie beendet, Engine RUNNING (fortgesetzt): das Spiel wird gezeigt', () => {
    expect(waehle(beendet, live(['m1', 'RUNNING']))).toBe('m1');
  });
});
