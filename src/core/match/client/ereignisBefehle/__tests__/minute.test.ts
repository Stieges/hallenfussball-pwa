/**
 * minute.ts (PR-11a Task 11a.4, Auflage R4-2): Minute -> Rechenzeit mit festen Werten aus dem Gherkin.
 * Spiel 2 mal 10 Minuten; @AE-050 (5 -> 4:00, 21 gesperrt), @AE-052 (3 -> 2:00), @AE-053 (4 -> 3:00),
 * @AE-022 (genau 10:00: Minute 10 im Abschnitt 1, Minute 11 beginnt Abschnitt 2).
 * Der Gleichlauf mit `spielminute.ts` (Task 11a.6) ist ein eigener Schritt nach dem Merge von PR-01.
 */
import { describe, expect, it } from 'vitest';
import { rechenzeitVonMinute } from '../minute';

const ZWEI_MAL_ZEHN = { sections: 2, sectionSeconds: 600 };

describe('rechenzeitVonMinute (Spiel 2 mal 10 Minuten)', () => {
  it.each([
    ['@AE-050 Zeile 2: Minute 5', 5, 240_000, 1],
    ['@AE-052: Minute 3', 3, 120_000, 1],
    ['@AE-053: Minute 4', 4, 180_000, 1],
    ['@AE-052: Minute 6 (das andere Tor)', 6, 300_000, 1],
    ['Minute 1 beginnt bei 0', 1, 0, 1],
    ['@AE-022 Minute 10 ist noch Abschnitt 1', 10, 540_000, 1],
    ['@AE-022 Minute 11 beginnt genau bei 10:00 im Abschnitt 2', 11, 600_000, 2],
    ['@AE-050 Minute 20 ist die letzte', 20, 1_140_000, 2],
  ])('%s', (_name, minute, clockMs, section) => {
    expect(rechenzeitVonMinute(minute, ZWEI_MAL_ZEHN)).toEqual({ ok: true, clockMs, section });
  });

  it('@AE-050 Zeile 3: Minute 21 ist nach dem Spielende gesperrt', () => {
    expect(rechenzeitVonMinute(21, ZWEI_MAL_ZEHN)).toEqual({ ok: false, grund: 'minuteNachSpielende' });
  });

  it.each([0, -3, 2.5, Number.NaN])('Minute %s ist keine Minute', (minute) => {
    expect(rechenzeitVonMinute(minute, ZWEI_MAL_ZEHN)).toEqual({ ok: false, grund: 'ungueltigeMinute' });
  });

  it('Abschnitt von 7 Minuten, 2 Abschnitte: Minute 7 ist Abschnitt 1, Minute 8 Abschnitt 2, Minute 15 gesperrt', () => {
    const mass = { sections: 2, sectionSeconds: 420 };
    expect(rechenzeitVonMinute(7, mass)).toEqual({ ok: true, clockMs: 360_000, section: 1 });
    expect(rechenzeitVonMinute(8, mass)).toEqual({ ok: true, clockMs: 420_000, section: 2 });
    expect(rechenzeitVonMinute(14, mass)).toEqual({ ok: true, clockMs: 780_000, section: 2 });
    expect(rechenzeitVonMinute(15, mass)).toEqual({ ok: false, grund: 'minuteNachSpielende' });
  });

  it('ein Spiel ohne Spielzeit hat keine Minute', () => {
    expect(rechenzeitVonMinute(1, { sections: 1, sectionSeconds: 0 })).toEqual({ ok: false, grund: 'minuteNachSpielende' });
  });

  it('Abschnitt von 450 Sekunden (keine ganze Minute): Minute 8 beginnt bei 7:00 noch im Abschnitt 1, Minute 9 bei 8:00 im Abschnitt 2 (Abweichung von „Minute <= Abschnittsdauer“, der Anfang der Minute entscheidet)', () => {
    const mass = { sections: 2, sectionSeconds: 450 };
    expect(rechenzeitVonMinute(8, mass)).toEqual({ ok: true, clockMs: 420_000, section: 1 });
    expect(rechenzeitVonMinute(9, mass)).toEqual({ ok: true, clockMs: 480_000, section: 2 });
    expect(rechenzeitVonMinute(15, mass)).toEqual({ ok: true, clockMs: 840_000, section: 2 });
    expect(rechenzeitVonMinute(16, mass)).toEqual({ ok: false, grund: 'minuteNachSpielende' });
  });
});
