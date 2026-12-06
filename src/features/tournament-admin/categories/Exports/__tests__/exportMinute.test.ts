/**
 * Export (PR-01, Task 1.4, @AE-023): Tor bei 12:20 → JSON „13“, CSV „13'“; Grenzfälle wie im Cockpit.
 */
import { describe, expect, it } from 'vitest';
import { exportMinute } from '../exportMinute';

const REGELN = { abschnitte: 2, regulaerEndeMs: 20 * 60_000 } as const;

describe('@AE-023 Export nennt dieselbe Spielminute', () => {
  it('@AE-023 Tor bei 12:20 → im Export 13, in der CSV „13\'“', () => {
    expect(exportMinute({ clockMs: 740_000, section: 2 }, REGELN)).toEqual({ json: 13, csv: "13'" });
  });

  it('@AE-022 Grenzfall 10:00 am Ende der 1. Halbzeit → 10 (bisher floor(s/60)+1 = 11)', () => {
    expect(exportMinute({ clockMs: 600_000, section: 1 }, REGELN)).toEqual({ json: 10, csv: "10'" });
  });

  it('@AE-022 Tor bei 10:30 nach verspätetem Pfiff → im Export „10(+1)“ (JSON und CSV gleich, ohne Apostroph)', () => {
    expect(exportMinute({ clockMs: 630_000, section: 1 }, REGELN)).toEqual({ json: '10(+1)', csv: '10(+1)' });
  });

  it('@AE-022 erste Sekunde der 2. Halbzeit → 11', () => {
    expect(exportMinute({ clockMs: 600_400, section: 2 }, REGELN).json).toBe(11);
  });

  it('@AE-023 Verlängerung bleibt bis PR-25 die durchlaufende Zahl (21:30 → 22), nicht „20(+2)“', () => {
    expect(exportMinute({ clockMs: 21 * 60_000 + 30_000, section: 3 }, REGELN)).toEqual({ json: 22, csv: "22'" });
  });

  it('@AE-023 Altbestand ohne clockMs rechnet aus den Sekunden (740 s → 13)', () => {
    expect(exportMinute({ timestampSeconds: 740 }, null).json).toBe(13);
  });
});
