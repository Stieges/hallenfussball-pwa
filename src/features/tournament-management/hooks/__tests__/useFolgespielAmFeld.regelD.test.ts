/**
 * Regel D am Gerät (@SL-263, @AP-015 Z. 7 und 8): was das Gerät über die Spiele des Felds weiß (Engine-Sicht, Turnierkopie mit
 * `actualStart` = Anpfiff laut Server), wird zu „Folgespiel am Feld“. Nur ein SPÄTER angepfiffenes Spiel sperrt; ein hängendes älteres nicht.
 * Ebene `[App]` im Titel.
 */
import { describe, expect, it } from 'vitest';
import type { ScheduledMatch } from '../../../../core/generators';
import type { LiveMatch } from '../../../../components/live-cockpit/types';
import { folgespielAmFeldOf } from '../useFolgespielAmFeld';

const feldSpiele = (...ids: string[]): ScheduledMatch[] => ids.map((id) => ({ id, field: 1 }) as unknown as ScheduledMatch);
const live = (...paare: [string, LiveMatch['status']][]): ReadonlyMap<string, Pick<LiveMatch, 'status'>> => new Map(paare.map(([id, status]) => [id, { status }]));
const engine = (starts: Record<string, number>) => ({
  view: (id: string) => (id in starts
    ? { result: { state: { accepted: { s1: { id: 's1', type: 'MATCH_START', at: starts[id] } }, retracted: [] } } }
    : null),
}) as unknown as Parameters<typeof folgespielAmFeldOf>[3];
const um = (uhrzeit: string): string => `2026-12-06T${uhrzeit}:00.000Z`;

describe('@SL-263 Regel D aus dem, was das Gerät weiß', () => {
  const felder = feldSpiele('m09', 'm11', 'm12');

  it('[App] @SL-263 Zusatz Gerät, pausiert: Spiel 9 um 14:40 angepfiffen, Uhr angehalten (pausiert), Spiel 11 um 15:05 angepfiffen und abgepfiffen (Engine-Sicht): kein Folgespiel', () => {
    expect(folgespielAmFeldOf('m11', felder, live(['m09', 'PAUSED'], ['m11', 'FINISHED']), engine({ m09: 1_000, m11: 2_000 }))).toBe(false);
  });

  it('[App] @SL-263 Zusatz Gerät, läuft: Spiel 9 läuft vergessen noch, vor Spiel 11 angepfiffen (Engine-Sicht): kein Folgespiel', () => {
    expect(folgespielAmFeldOf('m11', felder, live(['m09', 'RUNNING'], ['m11', 'FINISHED']), engine({ m09: 1_000, m11: 2_000 }))).toBe(false);
  });

  it('[App] @SL-263 Zusatz Gerät, läuft: Spiel 12 ist nach Spiel 11 angepfiffen und läuft (Engine-Sicht): Folgespiel da', () => {
    expect(folgespielAmFeldOf('m11', felder, live(['m11', 'FINISHED'], ['m12', 'RUNNING']), engine({ m11: 2_000, m12: 3_000 }))).toBe(true);
  });

  it('[App] @SL-263 Zusatz Gerät, beendet: Spiel 12 ist nach Spiel 11 angepfiffen und schon beendet (Engine-Sicht): Folgespiel da', () => {
    expect(folgespielAmFeldOf('m11', felder, live(['m11', 'FINISHED'], ['m12', 'FINISHED']), engine({ m11: 2_000, m12: 3_000 }))).toBe(true);
  });

  it('[App] @SL-263 Zusatz Gerät mit Serverzeit, hängend: Spiel 9 laut Turnierkopie um 14:40 angepfiffen und „paused“, Spiel 11 um 15:05: kein Folgespiel, auch ohne Engine-Sicht von Spiel 9', () => {
    const kopie = [
      { id: 'm09', matchStatus: 'paused', actualStart: um('14:40') },
      { id: 'm11', matchStatus: 'finished', actualStart: um('15:05') },
    ];
    expect(folgespielAmFeldOf('m11', felder, live(['m11', 'FINISHED']), engine({ m11: 2_000 }), kopie)).toBe(false);
  });

  it('[App] @SL-263 Zusatz Gerät mit Serverzeit, später: Spiel 12 laut Turnierkopie um 15:20 angepfiffen und „finished“, Spiel 11 um 15:05: Folgespiel da', () => {
    const kopie = [
      { id: 'm11', matchStatus: 'finished', actualStart: um('15:05') },
      { id: 'm12', matchStatus: 'finished', actualStart: um('15:20') },
    ];
    expect(folgespielAmFeldOf('m11', felder, live(['m11', 'FINISHED']), engine({ m11: 2_000 }), kopie)).toBe(true);
  });

  it('[App] @SL-263 Mischfall am Gerät: Spiel 11 nur mit Engine-Anpfiff, Spiel 9 nur mit Serverzeit und „running“: Rückfall sperrt', () => {
    const kopie = [{ id: 'm09', matchStatus: 'running', actualStart: um('14:40') }];
    expect(folgespielAmFeldOf('m11', felder, live(['m11', 'FINISHED']), engine({ m11: 2_000 }), kopie)).toBe(true);
  });

  it('[App] @SL-263 Rückfall am Gerät: ein Spiel 12 mit Status „running“ ohne bekannten Anpfiff und ohne Engine-Sicht von Spiel 11: sperrt', () => {
    expect(folgespielAmFeldOf('m11', felder, live(['m11', 'FINISHED']), null, [{ id: 'm12', matchStatus: 'running' }])).toBe(true);
  });

  it('[App] @SL-263 ein ausgefallenes Spiel 12 („skipped“) mit späterer Serverzeit sperrt nie', () => {
    const kopie = [
      { id: 'm11', matchStatus: 'finished', actualStart: um('15:05') },
      { id: 'm12', matchStatus: 'skipped', actualStart: um('15:20') },
    ];
    expect(folgespielAmFeldOf('m11', felder, live(['m11', 'FINISHED']), engine({ m11: 2_000 }), kopie)).toBe(false);
  });

  it('[App] @SL-258 Z. 2 Spiel 12 ist pausiert (Engine-Status PAUSED, nach Spiel 11 angepfiffen), Toms Gerät: Folgespiel da, Taste entfällt', () => {
    expect(folgespielAmFeldOf('m11', felder, live(['m11', 'FINISHED'], ['m12', 'PAUSED']), engine({ m11: 2_000, m12: 3_000 }))).toBe(true);
  });

  it('[App] @SL-258 Z. 4 Spiel 12 läuft laut Turnierkopie (Anpfiff 15:20 nach Spiel 11 um 15:05), Gerät der Turnierleitung: Folgespiel da; die Rolle ist in dieser Schicht keine Eingabe, die Leitung hat dieselbe Regel', () => {
    const kopie = [
      { id: 'm11', matchStatus: 'finished', actualStart: um('15:05') },
      { id: 'm12', matchStatus: 'running', actualStart: um('15:20') },
    ];
    expect(folgespielAmFeldOf('m11', felder, live(), null, kopie)).toBe(true);
  });
});
