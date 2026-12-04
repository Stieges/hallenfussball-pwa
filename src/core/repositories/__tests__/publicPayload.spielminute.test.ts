/**
 * Zuschauer-Weg (PR-01, Task 1.4, Auflage R4-4): der Mapper der öffentlichen Antwort reicht `clock_ms` (ms) und `section` an das
 * Ereignis weiter, aus denen die Spielminute überall gleich gerechnet wird. @AE-023 (Zuschauer „13.“), @AE-021.
 * Die echte Server-Antwort liest `scripts/public-payload-check.sh` (@ZM-180).
 */
import { describe, expect, it } from 'vitest';
import { regulaereSpielminute } from '../../match/spielminute';
import { toPublicRuntimeEvents } from '../publicPayload';

const S7 = 'spiel-7';
const NORD = 'nord';
const SUED = 'sued';
const sides = { sideA: NORD, sideB: SUED, goalsA: 1, goalsB: 0 };
const tor = (id: string, clock_ms: number | null, section: number | null) => ({ id, type: 'GOAL' as const, team_id: NORD, section, clock_ms, number: 9 });

describe('öffentliche Antwort → Ereignis mit genauer Zeit und Abschnitt (@AE-023)', () => {
  it('@AE-023 Tor bei 12:20 (clock_ms 740000, Abschnitt 2): clockMs 740000, Abschnitt 2, Minute 13', () => {
    const [event] = toPublicRuntimeEvents(S7, [tor('t1', 740_000, 2)], sides);
    expect([event.clockMs, event.section]).toEqual([740_000, 2]);
    expect(regulaereSpielminute(event)).toBe(13);
  });

  it('@AE-021 Zt2: die Minute folgt clock_ms, nicht den auf Sekunden gerundeten Werten (599900 ms → 10)', () => {
    const [event] = toPublicRuntimeEvents(S7, [tor('t1', 599_900, 1)], sides);
    expect(event.timestampSeconds).toBe(599);
    expect(event.clockMs).toBe(599_900);
  });

  it('Gegenbeispiel: ohne section und clock_ms (null) trägt das Ereignis keines von beiden', () => {
    const [event] = toPublicRuntimeEvents(S7, [tor('t1', null, null)], sides);
    expect(event.clockMs).toBeUndefined();
    expect(event.section).toBeUndefined();
  });
});
