/**
 * Fortsetzen PR-5, Ebene [App]: die alte Regel für die Taste „Spiel fortsetzen“ bleibt bis PR-6 (Plan 3.5 Punkt 4, N1).
 * Engine und Datenbank (ab Einspielung B) lassen das Fortsetzen nach Hand-Abpfiff und mehrfach zu (@AP-015, 04.12.); das Cockpit bietet es
 * erst mit PR-6 an. Testwerte: @SL-146 („von Hand abgepfiffen: Toms Gerät setzt nicht fort“, Stand vor PR-6), @SL-075 („ein zweites Mal
 * setzt Toms Gerät das Spiel nicht fort“, Stand vor PR-6); Gegenprobe: Ende durch Ablauf, erstes Fortsetzen, 20 Sekunden: Taste möglich.
 */
import { describe, expect, it } from 'vitest';
import { continueLog } from '../../../../core/match/reduceMatch';
import { initialState } from '../../../../core/match/applyEvent';
import type { EngineEvent, MatchContext, MatchRules } from '../../../../core/match/types';
import { phaseViewOf } from '../../../../core/match/client/phaseView';
import { fortsetzenMoeglich } from '../fortsetzen';

const ctx: MatchContext = { matchId: 'spiel-11', teamAId: 'fc-nord', teamBId: 'sv-sued' };
const RULES: MatchRules = { sections: 1, sectionSeconds: 600, breakSeconds: 60, knockout: false, tiebreak: null, overtimeSeconds: 300, shootersPerTeam: 5, suddenDeathAfter: 5, penaltySeconds: 120 };
const T0 = 1_790_000_000_000;
const ev = (id: string, type: EngineEvent['type'], at: number, clockMs: number | null, extra: Partial<EngineEvent> = {}): EngineEvent => (
  { id, type, actor: 'helper', at: T0 + at, section: 1, clockMs, payload: type === 'MATCH_START' ? { rules: RULES } : {}, ...extra }
);
const LAGE = { kannSteuern: true, endstandSteht: true };

/** Sicht des Cockpits `nachMs` nach dem letzten Abpfiff im Log. */
function ansichtNach(log: EngineEvent[], abpfiffAt: number, nachMs: number) {
  const { state } = continueLog(initialState(ctx), log, ctx);
  return phaseViewOf(state, ctx, T0 + abpfiffAt + nachMs);
}

describe('Fortsetzen PR-5 [App]: die Taste bleibt bei der alten Regel bis PR-6', () => {
  it('[App] @AP-015 Zeile 1 (Stand vor PR-6): nach einem Abpfiff von Hand bei 3:00 zeigt das Cockpit keine Taste „Spiel fortsetzen“, auch nicht 20 Sekunden danach', () => {
    const log = [ev('s', 'MATCH_START', 0, null), ev('e', 'MATCH_END', 180_000, 180_000)];
    const ansicht = ansichtNach(log, 180_000, 20_000);
    expect(ansicht.fortsetzenSperre).toBe('NOT_ENDED_BY_CLOCK');
    expect(fortsetzenMoeglich(ansicht, LAGE)).toBe(false);
  });

  it('[App] @SL-075 Zeile „einmal“ (Stand vor PR-6): nach erneutem Ablauf bietet das Cockpit kein zweites Fortsetzen an, obwohl die Engine es annähme', () => {
    const log = [
      ev('s', 'MATCH_START', 0, null),
      ev('e1', 'MATCH_END', 600_000, 600_000),
      ev('r1', 'REOPEN', 620_000, 590_000),
      ev('e2', 'MATCH_END', 630_000, 600_000),
    ];
    const ansicht = ansichtNach(log, 630_000, 20_000);
    expect(ansicht.fortsetzenSperre).toBe('ALREADY_CONTINUED');
    expect(fortsetzenMoeglich(ansicht, LAGE)).toBe(false);
  });

  it('[App] @AP-015 Zeile 2 Gegenprobe: Ende durch Ablauf, erstes Fortsetzen, 20 Sekunden nach dem Abpfiff: die Taste steht', () => {
    const log = [ev('s', 'MATCH_START', 0, null), ev('e', 'MATCH_END', 600_000, 600_000)];
    const ansicht = ansichtNach(log, 600_000, 20_000);
    expect(ansicht.fortsetzenSperre).toBeNull();
    expect(fortsetzenMoeglich(ansicht, LAGE)).toBe(true);
  });

  it('[App] @SL-147 Frist: 31 Sekunden nach dem Abpfiff meldet die Engine „CONTINUE_WINDOW_EXPIRED“ (die Quittung von 30 Sekunden endet gleichzeitig)', () => {
    const log = [ev('s', 'MATCH_START', 0, null), ev('e', 'MATCH_END', 600_000, 600_000)];
    const ansicht = ansichtNach(log, 600_000, 31_000);
    expect(ansicht.fortsetzenSperre).toBe('CONTINUE_WINDOW_EXPIRED');
    expect(fortsetzenMoeglich(ansicht, LAGE)).toBe(false);
  });
});
