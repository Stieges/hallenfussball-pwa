/**
 * Fortsetzen PR-6, Ebene [App] (Modell): „Spiel fortsetzen“ auch nach einem Abpfiff von Hand (Plan 3.5, Befund C-FORTSETZEN-NACH-HANDABPFIFF-FEHLT).
 * Tests aus dem Gherkin von `2026-11-30_arbeitsplatz-laufendes-spiel.md` (@AP-015 Z. 1, 2, 3, 4, 6, 13), `2026-10-02_spiel-leiten.md` (@SL-074, @SL-268, @SL-279):
 * Taste nach Hand-Abpfiff, Dialog ohne Regler (Uhrstand = Uhr beim Abpfiff), nach Zeitablauf Regler, mehrfach, abgebrochenes Spiel.
 * @SL-279 (Golden Goal) ist im Bau offen: die Taste wird nach einem Golden Goal nicht angeboten, bis Engine UND Datenbank die Rücknahme des Tors
 * können (Befund C-GOLDEN-GOAL-RUECKNAHME); der Test dafür steht als `[Engine]`-it.fails in `fortsetzen.goldenGoal.test.ts`.
 */
import { describe, expect, it } from 'vitest';
import { continueLog } from '../../../../core/match/reduceMatch';
import { initialState } from '../../../../core/match/applyEvent';
import type { EngineEvent, MatchContext, MatchRules } from '../../../../core/match/types';
import { phaseViewOf } from '../../../../core/match/client/phaseView';
import { fortsetzenMoeglich, fortsetzenUhrMs, restGrenzenOf } from '../fortsetzen';

const ctx: MatchContext = { matchId: 'spiel-11', teamAId: 'fc-nord', teamBId: 'sv-sued' };
const RULES: MatchRules = { sections: 1, sectionSeconds: 600, breakSeconds: 60, knockout: false, tiebreak: null, overtimeSeconds: 300, shootersPerTeam: 5, suddenDeathAfter: 5, penaltySeconds: 120 };
const T0 = 1_790_000_000_000;
const ev = (id: string, type: EngineEvent['type'], at: number, clockMs: number | null, extra: Partial<EngineEvent> = {}): EngineEvent => (
  { id, type, actor: 'helper', at: T0 + at, section: 1, clockMs, payload: type === 'MATCH_START' ? { rules: RULES } : {}, ...extra }
);
const LAGE = { kannSteuern: true, endstandSteht: true };

/** Sicht des Cockpits `nachMs` nach dem Abpfiff (Wanduhr `abpfiffAt` im Log). */
function ansichtNach(log: EngineEvent[], abpfiffAt: number, nachMs: number) {
  const { state } = continueLog(initialState(ctx), log, ctx);
  return phaseViewOf(state, ctx, T0 + abpfiffAt + nachMs);
}
const VON_HAND = [ev('s', 'MATCH_START', 0, null), ev('e', 'MATCH_END', 180_000, 180_000)];
const DURCH_ABLAUF = [ev('s', 'MATCH_START', 0, null), ev('e', 'MATCH_END', 600_000, 600_000)];

describe('@AP-015 Spiel fortsetzen nach dem Beenden, von Hand und durch Zeitablauf', () => {
  it('[App] Zusatz (Modell) zu @AP-015 Z. 1 von Hand bei 3:00 abgepfiffen, 20 Sekunden danach: die Taste steht, der Dialog hat keinen Regler und setzt die Uhr auf 3:00 (Restzeit von vorher)', () => {
    const ansicht = ansichtNach(VON_HAND, 180_000, 20_000);
    expect(fortsetzenMoeglich(ansicht, LAGE)).toBe(true);
    const grenzen = restGrenzenOf(ansicht);
    expect(grenzen.ohneRegler).toBe(true);
    expect(grenzen.start).toBe(420); // Restzeit von vorher: 10:00 − 3:00
    expect(fortsetzenUhrMs(ansicht, grenzen.start)).toBe(180_000);
  });

  it('[App] Zusatz (Modell) zu @AP-015 Z. 1 von Hand bei 3:02,4 abgepfiffen: der Dialog rundet die Restzeit von vorher auf wie die Uhr (6:58 statt 6:57), gesendet wird die Uhr beim Abpfiff ohne Rundung', () => {
    const ansicht = ansichtNach([ev('s', 'MATCH_START', 0, null), ev('e', 'MATCH_END', 182_400, 182_400)], 182_400, 20_000);
    expect(restGrenzenOf(ansicht).start).toBe(418); // 417,6 s aufgerundet
    expect(fortsetzenUhrMs(ansicht, 418)).toBe(182_400);
  });

  it('[App] Zusatz (Modell) zu @AP-015 Z. 1 von Hand 0,6 Sekunden vor Ablauf abgepfiffen, 20 Sekunden danach: die Taste steht, der Dialog zeigt 0:01 Restzeit', () => {
    const ansicht = ansichtNach([ev('s', 'MATCH_START', 0, null), ev('e', 'MATCH_END', 599_400, 599_400)], 599_400, 20_000);
    expect(fortsetzenMoeglich(ansicht, LAGE)).toBe(true);
    expect(restGrenzenOf(ansicht).start).toBe(1);
    expect(fortsetzenUhrMs(ansicht, 1)).toBe(599_400);
  });

  it('[App] Zusatz (Modell) zu @AP-015 Z. 2 durch Zeitablauf beendet, 20 Sekunden danach: die Taste steht, der Dialog behält den Regler für die Restzeit', () => {
    const ansicht = ansichtNach(DURCH_ABLAUF, 600_000, 20_000);
    expect(fortsetzenMoeglich(ansicht, LAGE)).toBe(true);
    const grenzen = restGrenzenOf(ansicht);
    expect(grenzen.ohneRegler).toBe(false);
    expect(fortsetzenUhrMs(ansicht, 40)).toBe(560_000); // Restzeit 0:40
  });

  // Grenze: der Record sagt „bis einschließlich 30 Sekunden“; die Quittung ist bei genau 30 000 ms schon 0, die Taste weg (der Server nimmt 30 000 ms noch an).
  // Befund C-FORTSETZEN-30S-GRENZE-EINSCHLIESSLICH (hf-vtx): rot, bis die Quittung die Grenze einschließt.
  it.fails('[App] @AP-015 Z. 3 (Befund C-FORTSETZEN-30S-GRENZE-EINSCHLIESSLICH) von Hand abgepfiffen, genau 30 Sekunden danach, das Gerät steuert das Spiel: die Taste steht noch', () => {
    expect(fortsetzenMoeglich(ansichtNach(VON_HAND, 180_000, 30_000), LAGE)).toBe(true);
  });

  it('[App] Zusatz (Modell) zu @AP-015 Z. 3 von Hand abgepfiffen, 29,9 Sekunden danach, das Gerät steuert das Spiel: die Taste steht noch', () => {
    expect(fortsetzenMoeglich(ansichtNach(VON_HAND, 180_000, 29_900), LAGE)).toBe(true);
  });

  it('[App] Zusatz (Modell) zu @AP-015 Z. 4 von Hand abgepfiffen, 20 Sekunden danach, das Gerät steuert das Feld und wird von einem Helfer bedient: die Taste steht (es zählt das Steuerrecht des Geräts)', () => {
    expect(fortsetzenMoeglich(ansichtNach(VON_HAND, 180_000, 20_000), { kannSteuern: true, endstandSteht: true })).toBe(true);
  });

  it('[App] @AP-015 Z. 6 von Hand abgepfiffen, 31 Sekunden danach: die Taste steht nicht mehr', () => {
    expect(fortsetzenMoeglich(ansichtNach(VON_HAND, 180_000, 31_000), LAGE)).toBe(false);
  });
});

describe('@SL-074 „Spiel fortsetzen“ hat keine Grenze „nur einmal“', () => {
  it('[App] @SL-074 Zusatz „mehrfach“: von Hand abgepfiffen, fortgesetzt, wieder von Hand abgepfiffen, 20 Sekunden danach: die Taste steht wieder', () => {
    const log = [...VON_HAND, ev('r', 'REOPEN', 200_000, 180_000), ev('e2', 'MATCH_END', 260_000, 240_000)];
    const ansicht = ansichtNach(log, 260_000, 20_000);
    expect(fortsetzenMoeglich(ansicht, LAGE)).toBe(true);
    expect(fortsetzenUhrMs(ansicht, restGrenzenOf(ansicht).start)).toBe(240_000); // Restzeit vom zweiten Abpfiff
  });

  it('[App] @SL-074 Zusatz „mehrfach“: durch Zeitablauf beendet, fortgesetzt, wieder durch Zeitablauf beendet, 20 Sekunden danach: die Taste steht wieder', () => {
    const log = [...DURCH_ABLAUF, ev('r', 'REOPEN', 620_000, 590_000), ev('e2', 'MATCH_END', 630_000, 600_000)];
    expect(fortsetzenMoeglich(ansichtNach(log, 630_000, 20_000), LAGE)).toBe(true);
  });
});

describe('@SL-268 Ein abgebrochenes Spiel setzt das steuernde Gerät innerhalb der 30 Sekunden fort wie jedes beendete Spiel', () => {
  // Ein Abbruch von Hand ist für die Engine ein Abpfiff von Hand (die Wertung bleibt bei der Turnierleitung).
  it('[App] Zusatz (Modell) zu @SL-268 Z. 1 / @AP-015 Z. 13 Abbruch wegen einer Verletzung bei 1:0 von Hand abgepfiffen, 15 Sekunden danach, Toms Gerät steuert das Feld: die Taste steht', () => {
    const log = [ev('s', 'MATCH_START', 0, null), ev('t', 'GOAL', 60_000, 60_000, { teamId: 'fc-nord' }), ev('e', 'MATCH_END', 120_000, 120_000)];
    expect(fortsetzenMoeglich(ansichtNach(log, 120_000, 15_000), LAGE)).toBe(true);
  });

  it('[App] Zusatz (Modell) zu @SL-268 Z. 2 Abbruch wegen einer Verletzung von Hand abgepfiffen, 45 Sekunden danach: die Taste steht nicht mehr', () => {
    expect(fortsetzenMoeglich(ansichtNach(VON_HAND, 180_000, 45_000), LAGE)).toBe(false);
  });

  it('[App] Zusatz (Modell) zu @SL-268 Z. 3 Abbruch von Hand abgepfiffen, 15 Sekunden danach, Tom als Helfer ohne Steuerrecht: das Cockpit bietet die Taste nicht an', () => {
    expect(fortsetzenMoeglich(ansichtNach(VON_HAND, 180_000, 15_000), { kannSteuern: false, endstandSteht: true })).toBe(false);
  });
});
