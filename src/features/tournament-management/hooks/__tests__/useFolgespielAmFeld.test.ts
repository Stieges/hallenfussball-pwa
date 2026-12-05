/**
 * @SL-075 Z. 1 / @AP-015 am Gerät: was das Gerät über die Spiele des Felds weiß, wird zu „Folgespiel am Feld“.
 * Spiel 11 ist beendet (Abpfiff bei 1000), Spiel 12 ist das Folgespiel desselben Felds. Das Gerät kennt die Spiele aus `liveMatches`
 * (Engine-Sicht, ändert sich, wenn der Anpfiff von einem anderen Gerät ankommt), dem gespeicherten Status des Turniers und `engine.view`.
 */
import { describe, expect, it } from 'vitest';
import type { ScheduledMatch } from '../../../../core/generators';
import type { LiveMatch } from '../../../../components/live-cockpit/types';
import { folgespielAmFeldOf } from '../useFolgespielAmFeld';

const feldSpiele = (...ids: string[]): ScheduledMatch[] => ids.map((id) => ({ id, field: 1 }) as unknown as ScheduledMatch);
const live = (...paare: [string, LiveMatch['status']][]): ReadonlyMap<string, Pick<LiveMatch, 'status'>> => new Map(paare.map(([id, status]) => [id, { status }]));
/** Engine-Sicht: nur das Ende (Serverzeit) je Spiel. */
const engine = (enden: Record<string, number | null>) => ({
  view: (id: string) => (id in enden ? { result: { state: { finishedAt: enden[id] } } } : null),
}) as unknown as Parameters<typeof folgespielAmFeldOf>[3];

describe('@SL-075 Z. 1 Folgespiel am Feld aus dem, was das Gerät weiß', () => {
  const felder = feldSpiele('m11', 'm12');

  it('@SL-075 Z. 1 Spiel 12 läuft (Engine-Sicht) → Folgespiel da', () => {
    expect(folgespielAmFeldOf('m11', felder, live(['m11', 'FINISHED'], ['m12', 'RUNNING']), engine({ m11: 1_000 }))).toBe(true);
  });

  it('@SL-075 Z. 1 Spiel 12 ist pausiert → Folgespiel da', () => {
    expect(folgespielAmFeldOf('m11', felder, live(['m11', 'FINISHED'], ['m12', 'PAUSED']), engine({ m11: 1_000 }))).toBe(true);
  });

  it('@SL-075 Z. 1 dem Gerät fehlt die Engine-Sicht von Spiel 12, der gespeicherte Spielstatus des Turniers sagt „running“ → Folgespiel da', () => {
    expect(folgespielAmFeldOf('m11', felder, live(['m11', 'FINISHED']), engine({ m11: 1_000 }), [{ id: 'm12', matchStatus: 'running' }])).toBe(true);
  });

  it('@SL-146 Z. 2 Spiel 12 ist nach Spiel 11 angepfiffen und schon beendet (Ende 2000 > 1000) → Folgespiel da', () => {
    expect(folgespielAmFeldOf('m11', felder, live(['m11', 'FINISHED'], ['m12', 'FINISHED']), engine({ m11: 1_000, m12: 2_000 }))).toBe(true);
  });

  it('Gegenbeispiel: Spiel 12 ist noch nicht angepfiffen → kein Folgespiel', () => {
    expect(folgespielAmFeldOf('m11', felder, live(['m11', 'FINISHED'], ['m12', 'NOT_STARTED']), engine({ m11: 1_000 }), [{ id: 'm12', matchStatus: 'scheduled' }])).toBe(false);
  });

  it('Gegenbeispiel: das andere Spiel des Felds wurde VOR Spiel 11 beendet → kein Folgespiel', () => {
    expect(folgespielAmFeldOf('m11', feldSpiele('m10', 'm11'), live(['m10', 'FINISHED'], ['m11', 'FINISHED']), engine({ m10: 500, m11: 1_000 }))).toBe(false);
  });

  it('Gegenbeispiel: ein laufendes Spiel auf einem anderen Feld gehört nicht zu den Spielen dieses Felds → kein Folgespiel', () => {
    expect(folgespielAmFeldOf('m11', feldSpiele('m11'), live(['m11', 'FINISHED'], ['m22', 'RUNNING']), engine({ m11: 1_000 }), [{ id: 'm22', matchStatus: 'running' }])).toBe(false);
  });

  it('Gegenbeispiel: ohne gezeigtes Spiel nichts zu sperren', () => {
    expect(folgespielAmFeldOf(null, felder, live(['m12', 'RUNNING']), null)).toBe(false);
  });

  it('Anpfiff von einem anderen Gerät (Realtime): vorher kein Folgespiel, sobald Spiel 12 als laufend ankommt, ist es da', () => {
    const vorher = live(['m11', 'FINISHED'], ['m12', 'NOT_STARTED']);
    const nachher = live(['m11', 'FINISHED'], ['m12', 'RUNNING']);
    expect(folgespielAmFeldOf('m11', felder, vorher, engine({ m11: 1_000 }))).toBe(false);
    expect(folgespielAmFeldOf('m11', felder, nachher, engine({ m11: 1_000 }))).toBe(true);
  });
});
