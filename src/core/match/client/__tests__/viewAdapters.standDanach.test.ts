/**
 * „Stand danach“ (hf-9ld9, Record Ergebnisse korrigieren „So stimmen Stand, Torschützenliste und Verlauf überein“, @ET-065):
 * ein Ereignis VOR einer Überschreibung zeigt den damals gebuchten Stand, nie den nachträglich eingetragenen Endstand.
 */
import { describe, expect, it } from 'vitest';
import { reduceMatch, type EngineEvent } from '../../';
import { toRuntimeEvents } from '../viewAdapters';
import { ctx, ev, goal, start } from './fixtures';

const direkt = (id: string, at: number, a: number, b: number, basedOn: string): EngineEvent =>
  ev({ id, type: 'RESULT_ENTRY', actor: 'leitung', at, payload: { scores: { teamA: a, teamB: b }, basedOn } });
const staende = (log: EngineEvent[]) => {
  const reduced = reduceMatch(log, ctx);
  expect(reduced.results.map((r) => r.status)).toEqual(log.map(() => 'accepted'));
  return toRuntimeEvents(reduced.state, log, ctx).map((e) => e.scoreAfter);
};

describe('Stand danach', () => {
  it('1 Tor in Minute 3, beendet mit 3:1 → „1:0“', () => {
    expect(staende([start(), goal('g1', 'teamA', 2000, 180_000), direkt('r', 3000, 3, 1, 'g1')])).toEqual([{ home: 1, away: 0 }]);
  });

  it('nach Wieder öffnen zählt ein neues Tor ab dem eingetragenen Stand weiter', () => {
    expect(staende([
      start(), goal('g1', 'teamA', 2000, 180_000), direkt('r', 3000, 3, 1, 'g1'),
      ev({ id: 're', type: 'REOPEN', actor: 'leitung', at: 4000, clockMs: 600_000 }),
      goal('g2', 'teamB', 5000, 600_000),
    ])).toEqual([{ home: 1, away: 0 }, { home: 3, away: 2 }]);
  });

  it('Gegenbeispiel ohne Überschreibung: Tore zählen laufend', () => {
    expect(staende([start(), goal('g1', 'teamA', 2000, 1000), goal('g2', 'teamB', 3000, 2000)]))
      .toEqual([{ home: 1, away: 0 }, { home: 1, away: 1 }]);
  });
});
