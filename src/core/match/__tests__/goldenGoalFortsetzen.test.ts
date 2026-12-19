/**
 * @SL-279 Nach einem Golden Goal lässt sich das Spiel 30 Sekunden lang fortsetzen wie nach einem Abpfiff (Befund C-GOLDEN-GOAL-RUECKNAHME, Review PR #647 K7).
 * Ebene `[Engine]`, Tests aus dem Gherkin (je Zeile ein maßgeblicher Test), nicht am Code abgelesen. Die Zeilen des Szenarios:
 *   Z1  Dann ist das Tor für FC Nord zurückgenommen, es steht 0:0
 *   Z2  Und die Verlängerung läuft mit der Restzeit 2:10 weiter
 *   Z3  Und die Datenbank misst die 30 Sekunden ab der Ankunft des Golden-Goal-Tors bei ihr (Ebene [Server]: scripts/fortsetzen-spaet-check.sh, Kategorie N)
 *   Z4  Aber sind die 30 Sekunden abgelaufen, bleibt Halbfinale 1 mit 1:0 beendet (Korrektur über die Turnierleitung, @SL-045)
 */
import { describe, expect, it } from 'vitest';
import { continueLog } from '../reduceMatch';
import { initialState } from '../applyEvent';
import { effectiveScoreFor, type EngineEvent, type MatchContext, type MatchRules } from '../types';

const ctx: MatchContext = { matchId: 'halbfinale-1', teamAId: 'fc-sued', teamBId: 'fc-nord' };
const RULES: MatchRules = { sections: 1, sectionSeconds: 600, breakSeconds: 60, knockout: true, tiebreak: null, overtimeSeconds: 300, shootersPerTeam: 5, suddenDeathAfter: 5, penaltySeconds: 120 };
const T0 = 1_790_000_000_000;
const ev = (id: string, type: EngineEvent['type'], at: number, clockMs: number | null, extra: Partial<EngineEvent> = {}): EngineEvent => (
  { id, type, actor: 'helper', at: T0 + at, section: 1, clockMs, payload: type === 'MATCH_START' ? { rules: RULES } : {}, ...extra }
);
/** Halbfinale 1 steht 0:0, Verlängerung mit Golden Goal (Spieluhr 10:00 bis 15:00); Tom erfasst bei 12:50 (Restzeit 2:10) ein Tor für FC Nord. */
const GOLDEN_GOAL_LOG = [
  ev('s', 'MATCH_START', 0, null),
  ev('e', 'MATCH_END', 600_000, 600_000),
  ev('w', 'TIEBREAK_CHOICE', 610_000, null, { actor: 'leitung', payload: { choice: 'goldenGoal' } }),
  ev('v', 'SECTION_START', 620_000, 600_000, { section: 2 }),
  ev('g', 'GOAL', 770_000, 770_000, { section: 2, teamId: 'fc-nord' }),
];
const TOR_AT = 770_000;
const reopenNach = (ms: number, extra: Partial<EngineEvent> = {}) => ev('r', 'REOPEN', TOR_AT + ms, 770_000, { section: 2, ...extra });
const run = (...rest: EngineEvent[]) => continueLog(initialState(ctx), [...GOLDEN_GOAL_LOG, ...rest], ctx);

describe('@SL-279 Nach einem Golden Goal lässt sich das Spiel 30 Sekunden lang fortsetzen wie nach einem Abpfiff', () => {
  it('[Engine] @SL-279 Z. 1 Tom wählt 10 Sekunden nach dem Golden Goal „Spiel fortsetzen“: das Tor für FC Nord ist zurückgenommen, es steht 0:0', () => {
    const vorher = run().state;
    expect(vorher.status).toBe('finished');
    expect(effectiveScoreFor(vorher, 'fc-nord')).toBe(1);
    const { state, results } = run(reopenNach(10_000));
    expect(results[results.length - 1]?.status).toBe('accepted');
    expect(effectiveScoreFor(state, 'fc-nord')).toBe(0);
    expect(effectiveScoreFor(state, 'fc-sued')).toBe(0);
    expect(state.retracted).toContain('g');
    expect(state.lastScoreEventId).toBe('r');
    expect(state.decidedBy).toBeNull();
    expect(state.finishedAt).toBeNull();
  });

  it('[Engine] @SL-279 Z. 2 Tom wählt 10 Sekunden nach dem Golden Goal „Spiel fortsetzen“: die Verlängerung läuft mit der Restzeit 2:10 weiter', () => {
    const { state } = run(reopenNach(10_000));
    expect(state.status).toBe('running');
    expect(state.phase).toBe('overtime');
    expect(state.clock).toEqual({ running: true, elapsedMs: 770_000, anchorAt: T0 + TOR_AT + 10_000 });
    const restMs = state.sectionStartMs + (state.rules?.overtimeSeconds ?? 0) * 1000 - state.clock.elapsedMs;
    expect(restMs).toBe(130_000);
  });

  it('[Engine] @SL-279 Z. 4 Tom wählt (Tippzeit) 30,1 Sekunden nach dem Golden Goal „Spiel fortsetzen“: abgelehnt (CONTINUE_WINDOW_EXPIRED), Halbfinale 1 bleibt mit 1:0 beendet', () => {
    const { state, results } = run(reopenNach(30_100));
    expect(results[results.length - 1]).toMatchObject({ status: 'rejected', code: 'FORBIDDEN_ACTOR', detail: { reason: 'CONTINUE_WINDOW_EXPIRED' } });
    expect(state.status).toBe('finished');
    expect(effectiveScoreFor(state, 'fc-nord')).toBe(1);
    expect(state.retracted).not.toContain('g');
  });

  it('[Engine] @SL-279 Zusatz Grenzfall (ohne Beispielzeile) Tippzeit 29,9 und 30,0 Sekunden nach dem Golden Goal: angenommen, das Tor ist zurückgenommen', () => {
    for (const ms of [29_900, 30_000]) {
      const { state } = run(reopenNach(ms));
      expect(state.status).toBe('running');
      expect(effectiveScoreFor(state, 'fc-nord')).toBe(0);
    }
  });

  it('[Engine] @SL-279 Z. 5 die Turnierleitung öffnet ohne Frist wieder, auch dann nimmt das Fortsetzen das beendende Tor zurück (kein laufendes Spiel mit 1:0 im Golden Goal)', () => {
    const { state } = run(reopenNach(300_000, { actor: 'leitung' }));
    expect(state.status).toBe('running');
    expect(effectiveScoreFor(state, 'fc-nord')).toBe(0);
  });

  it('[Engine] @SL-279 Zusatz ein zweites Golden Goal nach dem Fortsetzen beendet das Spiel wieder und lässt sich wieder fortsetzen (nur das letzte Tor wird zurückgenommen)', () => {
    const zweitesTor = ev('g2', 'GOAL', 800_000, 800_000, { section: 2, teamId: 'fc-sued' });
    const nochmal = ev('r2', 'REOPEN', 805_000, 800_000, { section: 2 });
    const { state } = run(reopenNach(10_000), zweitesTor);
    expect(state.status).toBe('finished');
    expect(effectiveScoreFor(state, 'fc-sued')).toBe(1);
    expect(effectiveScoreFor(state, 'fc-nord')).toBe(0);
    const { state: danach } = run(reopenNach(10_000), zweitesTor, nochmal);
    expect(danach.status).toBe('running');
    expect(effectiveScoreFor(danach, 'fc-sued')).toBe(0);
    expect(danach.retracted).toEqual(['g', 'g2']);
  });

  it('[Engine] @SL-279 Zusatz nach einem regulären Abpfiff (kein Golden Goal) nimmt das Fortsetzen kein Tor zurück', () => {
    const log = [
      ev('s', 'MATCH_START', 0, null), ev('t', 'GOAL', 100_000, 100_000, { teamId: 'fc-nord' }), ev('e', 'MATCH_END', 180_000, 180_000),
      ev('r', 'REOPEN', 190_000, 180_000),
    ];
    const { state } = continueLog(initialState(ctx), log, ctx);
    expect(state.status).toBe('running');
    expect(effectiveScoreFor(state, 'fc-nord')).toBe(1);
    expect(state.retracted).toEqual([]);
  });
});
