/**
 * Aktionsblatt am gewerteten Finalrunden-Spiel (hf-pt8f, @TM-062, @TM-233): „Weiterkommen festlegen“ als Haupttaste,
 * festgelegt „ändern“ als normale Aktion.
 */
import { describe, expect, it } from 'vitest';
import { matchActionsFor, primaryActionOf, type MatchActionWiring } from '../matchActions';

const wired: MatchActionWiring = {
  enterResult: true, cockpit: true, shiftFrom: true, referee: true, field: true, forfeit: true, correct: true, endAndEnter: true,
};
const rights = { lead: true, play: true, schedule: true };

describe('gewertetes Spiel mit Festlegung', () => {
  it('offen: Haupttaste; festgelegt: normale Aktion', () => {
    const actions = matchActionsFor({ status: 'awarded', rights, wired: { ...wired, advancement: true } });
    expect(actions).toEqual(['advancement', 'revokeForfeit']);
    expect(primaryActionOf('awarded', actions, true)).toBe('advancement');
    expect(primaryActionOf('awarded', actions, false)).toBeUndefined();
  });

  it('Gegenbeispiel: ohne Festlegung am Spiel oder in anderem Zustand keine Aktion', () => {
    expect(matchActionsFor({ status: 'awarded', rights, wired })).toEqual(['revokeForfeit']);
    expect(matchActionsFor({ status: 'finished', rights, wired: { ...wired, advancement: true } })).not.toContain('advancement');
  });
});
