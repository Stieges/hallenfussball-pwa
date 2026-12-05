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

  it('@AE-021 Zt2: clock_ms bleibt in ms am Ereignis, die Minute wechselt genau bei 60000 ms (59999 → 1, 60000 → 2)', () => {
    const [vorher, nachher] = toPublicRuntimeEvents(S7, [tor('t1', 59_999, 1), tor('t2', 60_000, 1)], sides);
    expect([vorher.clockMs, nachher.clockMs]).toEqual([59_999, 60_000]);
    expect([regulaereSpielminute(vorher), regulaereSpielminute(nachher)]).toEqual([1, 2]);
  });

  it('@AE-023 Gegenbeispiel: ohne section und clock_ms (null) trägt das Ereignis keines von beiden', () => {
    const [event] = toPublicRuntimeEvents(S7, [tor('t1', null, null)], sides);
    expect(event.clockMs).toBeUndefined();
    expect(event.section).toBeUndefined();
  });
});
