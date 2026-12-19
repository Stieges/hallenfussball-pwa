/**
 * Plan „Spiel fortsetzen“, PR-4 (@SL-272, @AP-015 Z. 6): Die Restfrist des Fortsetzens („noch 25 s“) liegt immer zwischen 0 und 30 Sekunden –
 * auch wenn der Abpfiff durch eine fremde Geräteuhr in der Zukunft liegt.
 */
import { describe, expect, it } from 'vitest';
import { initialState } from '../../applyEvent';
import { QUITTUNG_MS, quittungRestOf } from '../phaseView';
import type { MatchState } from '../../types';

const JETZT = 1_790_000_000_000;
const beendet = (finishedAt: number | null): MatchState => ({
  ...initialState({ matchId: 'spiel-11', teamAId: 'a', teamBId: 'b' }),
  status: 'finished', finishedAt,
});

describe('quittungRestOf (Restfrist des Fortsetzens)', () => {
  it.each([
    ['[Regel] @SL-272 gerade abgepfiffen: 30 s', 0, 30_000],
    ['[Regel] @SL-272 5 s nach dem Abpfiff: 25 s', 5_000, 25_000],
    ['[Regel] @AP-015 Z. 6 genau 30 s nach dem Abpfiff: 0 s', 30_000, 0],
    ['[Regel] @AP-015 Z. 6 31 s nach dem Abpfiff: 0 s (nie negativ)', 31_000, 0],
  ])('%s', (_titel, vor, erwartet) => {
    expect(quittungRestOf(beendet(JETZT - vor), JETZT)).toBe(erwartet);
  });

  it('[Regel] @SL-272 liegt der Abpfiff in der Zukunft (fremde Geräteuhr, 5 Minuten voraus), bleibt die Restfrist bei höchstens 30 s', () => {
    expect(quittungRestOf(beendet(JETZT + 300_000), JETZT)).toBe(QUITTUNG_MS);
    expect(quittungRestOf(beendet(JETZT + 1), JETZT)).toBeLessThanOrEqual(30_000);
  });

  it('[Regel] @AP-015 ein Spiel ohne Abpfiff-Zeitpunkt oder noch laufend hat keine Restfrist', () => {
    expect(quittungRestOf(beendet(null), JETZT)).toBeNull();
    expect(quittungRestOf({ ...beendet(JETZT), status: 'running' }, JETZT)).toBeNull();
  });
});
