/**
 * @SL-279 Golden Goal zählt wie ein Abpfiff: 30 Sekunden „Spiel fortsetzen“, Fortsetzen nimmt das beendende Tor zurück (Befund C-GOLDEN-GOAL-RUECKNAHME,
 * Review PR #647 K7). Ebene `[App]` (Modell des Cockpits); die Ebene `[Engine]` steht in `src/core/match/__tests__/goldenGoalFortsetzen.test.ts`, die Ebene
 * `[Server]` in `scripts/fortsetzen-spaet-check.sh`. Teil B (Datenbank-Änderung 20261212_001 ist eingespielt): die Gerätesperre `GOLDEN_GOAL_OFFEN` ist
 * entfernt, nach dem Golden Goal steht die Taste wie nach einem Abpfiff.
 */
import { describe, expect, it } from 'vitest';
import { continueLog } from '../../../../core/match/reduceMatch';
import { initialState } from '../../../../core/match/applyEvent';
import type { EngineEvent, MatchContext, MatchRules } from '../../../../core/match/types';
import { phaseViewOf } from '../../../../core/match/client/phaseView';
import { fortsetzenMoeglich, fortsetzenUhrMs, restGrenzenOf } from '../fortsetzen';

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
const LAGE = { kannSteuern: true, endstandSteht: true };
const ansichtNach = (ms: number) => {
  const { state } = continueLog(initialState(ctx), GOLDEN_GOAL_LOG, ctx);
  return { state, ansicht: phaseViewOf(state, ctx, T0 + 770_000 + ms) };
};


describe('@SL-279 Nach einem Golden Goal lässt sich das Spiel 30 Sekunden lang fortsetzen wie nach einem Abpfiff', () => {
  it('[App] @SL-279 Z. 2 Hauptfall: 10 Sekunden nach dem Golden Goal steht die Taste „Spiel fortsetzen“; der Dialog hat keinen Regler und setzt die Uhr auf 12:50, die Restzeit von vorher (2:10)', () => {
    const { state, ansicht } = ansichtNach(10_000);
    expect(state.baseDecidedBy).toBe('goldenGoal');
    expect(fortsetzenMoeglich(ansicht, LAGE)).toBe(true);
    const grenzen = restGrenzenOf(ansicht);
    expect(grenzen.ohneRegler).toBe(true);
    expect(grenzen.start).toBe(130);
    expect(fortsetzenUhrMs(ansicht, grenzen.start)).toBe(770_000);
  });

  it('[App] @SL-279 Z. 4 Tippzeit 30,1 Sekunden: 30,1 Sekunden nach dem Golden Goal steht die Taste nicht mehr da (Spiel bleibt beendet, Korrektur über die Turnierleitung)', () => {
    expect(fortsetzenMoeglich(ansichtNach(30_100).ansicht, LAGE)).toBe(false);
  });

  it('[App] Zusatz Grenzfall (ohne Kennung): 29,9 Sekunden nach dem Golden Goal steht die Taste noch da', () => {
    expect(fortsetzenMoeglich(ansichtNach(29_900).ansicht, LAGE)).toBe(true);
  });

  it('[App] Zusatz H6 (ohne Kennung): die Ansicht nennt das beendende Tor (Team und Spielzeit 12:50) für die zweite Zeile des Dialogs; nach einem Abpfiff ohne Golden Goal fehlt es', () => {
    expect(ansichtNach(10_000).ansicht.fortsetzenTor).toEqual({ teamId: 'fc-nord', atMs: 770_000 });
    const { state } = continueLog(initialState(ctx), GOLDEN_GOAL_LOG.slice(0, 2), ctx);
    expect(phaseViewOf(state, ctx, T0 + 700_000).fortsetzenTor).toBeNull();
  });
});
