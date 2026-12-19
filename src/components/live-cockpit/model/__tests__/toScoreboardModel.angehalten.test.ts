/**
 * toScoreboardModel: angehaltene Uhr (PR-06). @AP-018 „angehalten seit 0:23“ neben der Uhr; ohne bekannten Zeitpunkt (Spiel ohne Engine-Kopie)
 * bleibt der bisherige Text „Uhr steht“ (Rückfall); @AP-023 Ansage nur bei angehaltener Uhr. Übersetzung ist ein Schlüssel-Stub.
 */
import { describe, it, expect } from 'vitest';
import { toScoreboardModel, type ScoreboardInput } from '../toScoreboardModel';
import { cockpitPhaseOf } from '../cockpitPhase';
import { makeLiveMatch, makePhaseView } from '../../__tests__/cockpitFixtures';
import type { PhaseView } from '../../../../core/match/client/phaseView';

const t = (key: string, o?: Record<string, unknown>) => (o ? `${key}:${JSON.stringify(o)}` : key);
function input(view: Partial<PhaseView>, extra: Partial<ScoreboardInput> = {}): ScoreboardInput {
  const v = makePhaseView({ sectionLimitMs: 360_000, sectionElapsedMs: 192_000, ...view });
  return {
    match: makeLiveMatch({ homeScore: 1, awayScore: 0 }), phase: cockpitPhaseOf({ view: v, matchStatus: 'RUNNING', leer: null }), view: v,
    links: 'home', rechts: 'away', uhrArt: 'durchlaufend-letzte-minute-angehalten', eintraegeWarten: 0, helferAnfragen: 0, jetztMs: 0, ...extra,
  };
}

describe('toScoreboardModel: angehaltene Uhr', () => {
  it('@AP-018 mit bekanntem Zeitpunkt steht „angehalten seit 0:23“ als Zeile der Uhr, die Ansage „Uhr angehalten“ folgt', () => {
    const m = toScoreboardModel(input({ status: 'paused' }, { angehalten: { seitText: 'angehalten seit 0:23', ansage: 'Uhr angehalten' } }), t);
    expect(m.uhr).toMatchObject({ steht: true, label: 'angehalten seit 0:23' });
    expect(m.uhrAnsage).toBe('Uhr angehalten');
  });

  it('@AP-018 ohne bekannten Zeitpunkt (Spiel ohne Engine-Kopie) bleibt der Rückfall „Uhr steht“', () => {
    const m = toScoreboardModel(input({ status: 'paused' }, { angehalten: { seitText: null, ansage: 'Uhr angehalten' } }), t);
    expect(m.uhr?.label).toBe('tafel.uhr.steht');
  });

  it('@AP-023 Gegenbeispiel: läuft die Uhr, gibt es weder die Zeile „angehalten seit“ noch eine Ansage', () => {
    const m = toScoreboardModel(input({}, { angehalten: undefined }), t);
    expect(m.uhr?.label).toBe('tafel.uhr.restzeit');
    expect(m.uhrAnsage).toBeNull();
  });
});
