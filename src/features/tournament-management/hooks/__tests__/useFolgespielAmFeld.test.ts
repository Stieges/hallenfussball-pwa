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
/**
 * Engine-Sicht je Spiel: `start` = Zeit des angenommenen Anpfiffs (`null`: nie angepfiffen, z. B. Wertung oder Direkteintrag), `ende` = `finishedAt`.
 * `zurueck` = der Anpfiff wurde zurückgenommen (steht in `retracted`).
 */
interface Sicht { start: number | null; ende?: number | null; zurueck?: boolean }
const engine = (sichten: Record<string, Sicht>) => ({
  view: (id: string) => {
    const sicht = sichten[id];
    if (sicht === undefined) { return null; }
    const accepted = sicht.start === null ? { e1: { id: 'e1', type: 'RESULT_ENTRY', at: sicht.ende ?? 0 } } : { s1: { id: 's1', type: 'MATCH_START', at: sicht.start } };
    return { result: { state: { accepted, retracted: sicht.zurueck === true ? ['s1'] : [], finishedAt: sicht.ende ?? null } } };
  },
}) as unknown as Parameters<typeof folgespielAmFeldOf>[3];

describe('@SL-075 Z. 1 Folgespiel am Feld aus dem, was das Gerät weiß', () => {
  const felder = feldSpiele('m11', 'm12');

  it('@SL-075 Z. 1 Spiel 12 läuft (Engine-Sicht) → Folgespiel da', () => {
    expect(folgespielAmFeldOf('m11', felder, live(['m11', 'FINISHED'], ['m12', 'RUNNING']), engine({ m11: { start: 500, ende: 1_000 } }))).toBe(true);
  });

  it('@SL-075 Z. 1 Spiel 12 ist pausiert → Folgespiel da', () => {
    expect(folgespielAmFeldOf('m11', felder, live(['m11', 'FINISHED'], ['m12', 'PAUSED']), engine({ m11: { start: 500, ende: 1_000 } }))).toBe(true);
  });

  it('@SL-075 Z. 1 dem Gerät fehlt die Engine-Sicht von Spiel 12, der gespeicherte Spielstatus des Turniers sagt „running“ → Folgespiel da', () => {
    expect(folgespielAmFeldOf('m11', felder, live(['m11', 'FINISHED']), engine({ m11: { start: 500, ende: 1_000 } }), [{ id: 'm12', matchStatus: 'running' }])).toBe(true);
  });

  it('@SL-258 Zusatz Gerät: Spiel 12 ist nach Spiel 11 angepfiffen (1500 > 500) und schon beendet → Folgespiel da', () => {
    expect(folgespielAmFeldOf('m11', felder, live(['m11', 'FINISHED'], ['m12', 'FINISHED']), engine({ m11: { start: 500, ende: 1_000 }, m12: { start: 1_500, ende: 2_000 } }))).toBe(true);
  });

  it('Gegenbeispiel: Spiel 12 ist noch nicht angepfiffen → kein Folgespiel', () => {
    expect(folgespielAmFeldOf('m11', felder, live(['m11', 'FINISHED'], ['m12', 'NOT_STARTED']), engine({ m11: { start: 500, ende: 1_000 } }), [{ id: 'm12', matchStatus: 'scheduled' }])).toBe(false);
  });

  it('Gegenbeispiel: das andere Spiel des Felds wurde VOR Spiel 11 beendet → kein Folgespiel', () => {
    expect(folgespielAmFeldOf('m11', feldSpiele('m10', 'm11'), live(['m10', 'FINISHED'], ['m11', 'FINISHED']), engine({ m10: { start: 100, ende: 400 }, m11: { start: 500, ende: 1_000 } }))).toBe(false);
  });

  it('Gegenbeispiel: ein laufendes Spiel auf einem anderen Feld gehört nicht zu den Spielen dieses Felds → kein Folgespiel', () => {
    expect(folgespielAmFeldOf('m11', feldSpiele('m11'), live(['m11', 'FINISHED'], ['m22', 'RUNNING']), engine({ m11: { start: 500, ende: 1_000 } }), [{ id: 'm22', matchStatus: 'running' }])).toBe(false);
  });

  it('Gegenbeispiel: ohne gezeigtes Spiel nichts zu sperren', () => {
    expect(folgespielAmFeldOf(null, felder, live(['m12', 'RUNNING']), null)).toBe(false);
  });

  it('Anpfiff von einem anderen Gerät (Realtime): vorher kein Folgespiel, sobald Spiel 12 als laufend ankommt, ist es da', () => {
    const vorher = live(['m11', 'FINISHED'], ['m12', 'NOT_STARTED']);
    const nachher = live(['m11', 'FINISHED'], ['m12', 'RUNNING']);
    expect(folgespielAmFeldOf('m11', felder, vorher, engine({ m11: { start: 500, ende: 1_000 } }))).toBe(false);
    expect(folgespielAmFeldOf('m11', felder, nachher, engine({ m11: { start: 500, ende: 1_000 } }))).toBe(true);
  });

  it('Gegenbeispiel @AP-015: Spiel 12 ist als nicht angetreten gewertet (Ende gesetzt, aber nie angepfiffen) → Taste bleibt', () => {
    expect(folgespielAmFeldOf('m11', felder, live(['m11', 'FINISHED'], ['m12', 'FINISHED']), engine({ m11: { start: 500, ende: 1_000 }, m12: { start: null, ende: 2_000 } }))).toBe(false);
  });

  it('Gegenbeispiel @AP-015: für ein anderes Spiel des Felds wurde das Ergebnis direkt eingetragen → Taste bleibt', () => {
    expect(folgespielAmFeldOf('m11', feldSpiele('m11', 'm13'), live(['m11', 'FINISHED'], ['m13', 'FINISHED']), engine({ m11: { start: 500, ende: 1_000 }, m13: { start: null, ende: 1_200 } }))).toBe(false);
  });

  it('Gegenbeispiel: ein früheres Spiel 9 des Felds wurde nachgetragen (Ende später als Ende von Spiel 11, nie angepfiffen) → Taste bleibt', () => {
    expect(folgespielAmFeldOf('m11', feldSpiele('m09', 'm11'), live(['m09', 'FINISHED'], ['m11', 'FINISHED']), engine({ m09: { start: null, ende: 1_100 }, m11: { start: 500, ende: 1_000 } }))).toBe(false);
  });

  it('Gegenbeispiel: ein Spiel, das vor Spiel 11 angepfiffen und erst danach beendet wurde, ist kein Folgespiel → Taste bleibt', () => {
    expect(folgespielAmFeldOf('m11', feldSpiele('m10', 'm11'), live(['m10', 'FINISHED'], ['m11', 'FINISHED']), engine({ m10: { start: 100, ende: 2_000 }, m11: { start: 500, ende: 1_000 } }))).toBe(false);
  });

  it('Gegenbeispiel: der Anpfiff von Spiel 12 wurde zurückgenommen (@SL-066) → kein Folgespiel, Taste bleibt', () => {
    expect(folgespielAmFeldOf('m11', felder, live(['m11', 'FINISHED'], ['m12', 'NOT_STARTED']), engine({ m11: { start: 500, ende: 1_000 }, m12: { start: 1_500, zurueck: true } }))).toBe(false);
  });
});
