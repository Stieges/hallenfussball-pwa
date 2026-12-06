/**
 * useFieldMatchSelection: die Zeile „Nächstes“ (`folgende`) zeigt nie ein Spiel, das schon angepfiffen ist (@SL-259).
 *
 * Aus dem Gherkin `2026-10-02_spiel-leiten.md` abgeleitet, nicht am Code abgelesen. Ausgangslage: Spiel 11 ist gezeigt,
 * auf Feld 1 folgen Spiel 12 und Spiel 13. Zeile „Nächstes“ = erstes Element von `folgende`.
 */
import { describe, it, expect } from 'vitest';
import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { useFieldMatchSelection } from '../useFieldMatchSelection';
import type { GeneratedSchedule } from '../../../../core/generators';
import type { Match } from '../../../../types/tournament';
import type { LiveMatch } from '../../../../components/live-cockpit/types';

const spiel = (id: string, nr: number): Record<string, unknown> => ({ id, matchNumber: nr, field: 1, slot: nr });
const plan = (...ids: [string, number][]): GeneratedSchedule => ({ allMatches: ids.map(([id, nr]) => spiel(id, nr)) }) as unknown as GeneratedSchedule;
const live = (id: string, status: LiveMatch['status']): LiveMatch => ({ id, status }) as unknown as LiveMatch;
const karte = (...e: [string, LiveMatch['status']][]): ReadonlyMap<string, LiveMatch> => new Map(e.map(([id, s]) => [id, live(id, s)]));

function folgende(p: { schedule: GeneratedSchedule; live: ReadonlyMap<string, LiveMatch>; initialMatchId?: string; tournamentMatches?: readonly Match[] }): string[] {
  const wrapper = ({ children }: { children: ReactNode }) => <MemoryRouter>{children}</MemoryRouter>;
  const { result } = renderHook(() => useFieldMatchSelection({
    numberOfFields: 1, schedule: p.schedule, liveMatches: p.live, initialMatchId: p.initialMatchId, tournamentMatches: p.tournamentMatches,
  }), { wrapper });
  gezeigt = result.current.currentMatchData?.id;
  return result.current.folgende.map((m) => m.id);
}
/** Das Spiel, das das Cockpit beim letzten Aufruf von `folgende` zeigt. */
let gezeigt: string | undefined;

const dreiSpiele = plan(['m11', 11], ['m12', 12], ['m13', 13]);

describe('Zeile „Nächstes“ zeigt nie ein angepfiffenes Spiel (@SL-259)', () => {
  it('@SL-259 Zeile 1: Spiel 12 noch nicht angepfiffen -> Nächstes ist Spiel 12', () => {
    expect(folgende({ schedule: dreiSpiele, live: karte(['m11', 'RUNNING']) })[0]).toBe('m12');
  });

  it('@SL-259 Zeile 2: Spiel 12 auf anderem Gerät angepfiffen (läuft) -> Nächstes ist Spiel 13', () => {
    expect(folgende({ schedule: dreiSpiele, live: karte(['m11', 'RUNNING'], ['m12', 'RUNNING']) })[0]).toBe('m13');
  });

  it('@SL-259 Zusatz: Anpfiff steht nur in der Turnierkopie (angehalten) -> Nächstes ist Spiel 13', () => {
    const kopie = [{ id: 'm12', matchStatus: 'paused' }] as unknown as Match[];
    expect(folgende({ schedule: dreiSpiele, live: karte(['m11', 'RUNNING']), tournamentMatches: kopie })[0]).toBe('m13');
  });

  it('@SL-259 Zeile 3: Spiel 12 und 13 laufen oder sind beendet, danach nichts -> keine Zeile „Nächstes“', () => {
    expect(folgende({ schedule: dreiSpiele, live: karte(['m11', 'RUNNING'], ['m12', 'RUNNING'], ['m13', 'FINISHED']) })).toEqual([]);
  });

  it('@SL-259 Zeile 4: Spiel 11 beendet und per Spielplan geöffnet, Spiel 12 läuft -> Nächstes ist Spiel 13', () => {
    const r = folgende({ schedule: dreiSpiele, live: karte(['m11', 'FINISHED'], ['m12', 'RUNNING']), initialMatchId: 'm11' });
    expect(gezeigt).toBe('m11');
    expect(r[0]).toBe('m13');
    expect(r).not.toContain('m12');
  });

  it('@SL-259 Gegenbeispiel: noch nicht angepfiffene Spiele (auch geladen, NOT_STARTED) bleiben in der Zeile', () => {
    expect(folgende({ schedule: dreiSpiele, live: karte(['m11', 'RUNNING'], ['m12', 'NOT_STARTED']) })).toEqual(['m12', 'm13']);
  });
});
