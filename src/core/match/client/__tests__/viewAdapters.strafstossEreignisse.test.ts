/**
 * @SL-280 (Befund C-STRAFSTOSS-NICHT-IN-EREIGNISSEN), Ebene [Engine-Ansicht]: Die Schüsse des Strafstoßschießens stehen als eigene Liste
 * `shootoutKicks` in der Ansicht des Spiels, in Erfassungsreihenfolge. Sie sind KEIN Eintrag von `events` – dort zählen Tore, Fouls,
 * Karten (Gegenbeispiel: ein Treffer im Strafstoßschießen ist kein Tor der Spielzeit).
 */
import { describe, it, expect } from 'vitest';
import { continueLog, initialState, type EngineEvent } from '../../';
import { toLiveMatchView } from '../viewAdapters';
import { T, ctx, ev, goal, meta, RULES } from './fixtures';

const KO = { ...RULES, sections: 1, knockout: true, tiebreak: 'shootout' as const };

function schuss(id: string, at: number, teamId: string, scored: boolean, shooterNumber?: number): EngineEvent {
  return ev({ id, type: 'SHOOTOUT_KICK', at, teamId, clockMs: null, payload: { scored, ...(shooterNumber !== undefined ? { shooterNumber } : {}) } });
}

/** 1:1 nach der Spielzeit, dann im Strafstoßschießen: Treffer Heim #7, Fehlschuss Gast ohne Nummer. */
function halbfinale(extra: EngineEvent[] = []) {
  const log: EngineEvent[] = [
    ev({ id: 's', type: 'MATCH_START', at: 1000, payload: { rules: KO } }),
    goal('g1', 'teamA', 2000, 30_000, { playerNumber: 3 }),
    goal('g2', 'teamB', 3000, 60_000, { playerNumber: 9 }),
    ev({ id: 'f1', type: 'FOUL', at: 3500, teamId: 'teamA', clockMs: 70_000 }),
    ev({ id: 'e', type: 'MATCH_END', at: 4000, clockMs: 600_000 }),
    schuss('k1', 5000, 'teamA', true, 7),
    schuss('k2', 6000, 'teamB', false),
    ...extra,
  ];
  const state = continueLog(initialState(ctx), log, ctx);
  expect(state.results.filter((r) => r.status === 'rejected')).toEqual([]);
  return { log, state: state.state, match: toLiveMatchView(state.state, meta, { serverNow: T, offsetMs: 0 }, log) };
}

describe('@SL-280 [Engine-Ansicht] Schüsse des Strafstoßschießens in der Ansicht', () => {
  it('@SL-280 Dann-Zeile 1: beide Schüsse stehen in Reihenfolge der Erfassung in shootoutKicks (Treffer Heim #7, dann Fehlschuss Gast)', () => {
    const { match } = halbfinale();
    expect(match.shootoutKicks).toEqual([
      { id: 'k1', teamId: 'teamA', scored: true, shooterNumber: 7 },
      { id: 'k2', teamId: 'teamB', scored: false },
    ]);
  });

  it('@SL-280 Dann-Zeile 3: der Stand der regulären Spielzeit ändert sich nicht – Tore, scoreAfter und Spielstand bleiben 1:1, events enthält keinen Schuss', () => {
    const { match } = halbfinale();
    const ohneSchuss = halbfinale().match;
    expect([match.homeScore, match.awayScore]).toEqual([1, 1]);
    expect(match.events.map((e) => [e.id, e.type, e.scoreAfter])).toEqual([
      ['g1', 'GOAL', { home: 1, away: 0 }],
      ['g2', 'GOAL', { home: 1, away: 1 }],
      ['f1', 'FOUL', { home: 1, away: 1 }],
    ]);
    expect(match.events).toEqual(ohneSchuss.events);
  });

  it('@SL-280 Gegenbeispiel (kein Tor): ein Treffer im Strafstoßschießen erhöht weder den Spielstand noch zählt er als Tor in events', () => {
    const { match } = halbfinale([schuss('k3', 7000, 'teamA', true, 5)]);
    expect(match.shootoutKicks).toHaveLength(3);
    expect(match.events.filter((e) => e.type === 'GOAL')).toHaveLength(2);
    expect([match.homeScore, match.awayScore]).toEqual([1, 1]);
    expect(match.events.every((e) => (e.type as string) !== 'SHOOTOUT_KICK')).toBe(true);
  });

  it('@SL-280 ein zurückgenommener Schuss steht nicht mehr in der Liste; ohne Schüsse gibt es kein Feld', () => {
    const { match } = halbfinale([ev({ id: 'r', type: 'RETRACT', at: 8000, targetId: 'k2' })]);
    expect(match.shootoutKicks?.map((k) => k.id)).toEqual(['k1']);
    const log = [ev({ id: 's', type: 'MATCH_START', at: 1000, payload: { rules: RULES } })];
    const state = continueLog(initialState(ctx), log, ctx).state;
    expect(toLiveMatchView(state, meta, { serverNow: T, offsetMs: 0 }, log).shootoutKicks).toBeUndefined();
  });
});
