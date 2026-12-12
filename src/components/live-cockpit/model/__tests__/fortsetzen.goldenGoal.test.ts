/**
 * @SL-279 Golden Goal zählt wie ein Abpfiff: 30 Sekunden „Spiel fortsetzen“, Fortsetzen nimmt das beendende Tor zurück (Befund C-GOLDEN-GOAL-RUECKNAHME,
 * Review PR #647 K7). Ebene `[Engine]` und `[App]`. Die Rücknahme des Tors gibt es in der Engine und im Datenbank-Zwilling noch nicht; solange bietet das
 * Cockpit die Taste nach einem Golden Goal NICHT an (sonst bliebe das beendende Tor stehen und das Spiel liefe mit 1:0 weiter). Der Bau ist als
 * Folgepaket offen (eigene Migration, Freigabe durch Daniel); die `it.fails` werden mit ihm grün.
 */
import { describe, expect, it } from 'vitest';
import { continueLog } from '../../../../core/match/reduceMatch';
import { initialState } from '../../../../core/match/applyEvent';
import { effectiveScoreFor, type EngineEvent, type MatchContext, type MatchRules } from '../../../../core/match/types';
import { phaseViewOf } from '../../../../core/match/client/phaseView';
import { fortsetzenMoeglich } from '../fortsetzen';

const ctx: MatchContext = { matchId: 'halbfinale-1', teamAId: 'fc-sued', teamBId: 'fc-nord' };
const RULES: MatchRules = { sections: 1, sectionSeconds: 600, breakSeconds: 60, knockout: true, tiebreak: null, overtimeSeconds: 300, shootersPerTeam: 5, suddenDeathAfter: 5, penaltySeconds: 120 };
const T0 = 1_790_000_000_000;
const ev = (id: string, type: EngineEvent['type'], at: number, clockMs: number | null, extra: Partial<EngineEvent> = {}): EngineEvent => (
  { id, type, actor: 'helper', at: T0 + at, section: 1, clockMs, payload: type === 'MATCH_START' ? { rules: RULES } : {}, ...extra }
);
/** Halbfinale 1 steht 0:0, geht in die Verlängerung mit Golden Goal (Spieluhr 10:00 bis 15:00); Tom erfasst bei 12:50 (Restzeit 2:10) ein Tor für FC Nord. */
const GOLDEN_GOAL_LOG = [
  ev('s', 'MATCH_START', 0, null),
  ev('e', 'MATCH_END', 600_000, 600_000),
  ev('w', 'TIEBREAK_CHOICE', 610_000, null, { actor: 'leitung', payload: { choice: 'goldenGoal' } }),
  ev('v', 'SECTION_START', 620_000, 600_000, { section: 2 }),
  ev('g', 'GOAL', 770_000, 770_000, { section: 2, teamId: 'fc-nord' }),
];

describe('@SL-279 Nach einem Golden Goal lässt sich das Spiel 30 Sekunden lang fortsetzen wie nach einem Abpfiff', () => {
  it.fails('[Engine] @SL-279 Tom wählt 10 Sekunden nach dem Golden Goal „Spiel fortsetzen“: das Tor für FC Nord ist zurückgenommen (0:0) und die Verlängerung läuft mit der Restzeit weiter (Befund C-GOLDEN-GOAL-RUECKNAHME, Folgepaket)', () => {
    const reopen = ev('r', 'REOPEN', 780_000, 770_000, { section: 2 });
    const { state } = continueLog(initialState(ctx), [...GOLDEN_GOAL_LOG, reopen], ctx);
    expect(state.status).toBe('running');
    expect(effectiveScoreFor(state, 'fc-nord')).toBe(0);
    expect(effectiveScoreFor(state, 'fc-sued')).toBe(0);
  });

  it('[App] @SL-279 Zusatz bis zum Folgepaket: nach einem Golden Goal bietet das Cockpit „Spiel fortsetzen“ nicht an (die Rücknahme des Tors fehlt in Engine und Datenbank)', () => {
    const { state } = continueLog(initialState(ctx), GOLDEN_GOAL_LOG, ctx);
    expect(state.baseDecidedBy).toBe('goldenGoal');
    expect(fortsetzenMoeglich(phaseViewOf(state, ctx, T0 + 780_000), { kannSteuern: true, endstandSteht: true })).toBe(false);
  });
});
