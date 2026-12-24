/**
 * @DR-065 über den echten Korrekturweg: die Turnierleitung korrigiert ein beendetes Spiel mit `MatchCommands.correct`, die
 * Engine rechnet den Stand (`reduceMatch`) und die Projektion (`applyEngineOverlay`) legt ihn in die Turnierkopie; daraus
 * entstehen „Tore“ und „Rekorde“ des Berichts.
 */
import { describe, expect, it } from 'vitest';
import { reduceMatch, type EngineEvent, type MatchContext } from '../../match';
import { applyEngineOverlay, engineOverlayFields } from '../../match/client';
import { B07_CTX, KICKOFF_AT, kickoff, makeHarness, plain } from '../../match/client/__tests__/commandHarness';
import { records, tournamentNumbers } from '../figures';
import { NIKO, nikoMatch, nikolausturnier } from './nikolausturnier';

const ctx: MatchContext = B07_CTX;
const goal = (teamId: string, at: number): EngineEvent => plain('GOAL', at, at - KICKOFF_AT, 1, { teamId });

function tournamentWith(log: EngineEvent[]) {
  const match = nikoMatch(1, NIKO.nord, NIKO.sued, 0, 0);
  const view = { result: { state: reduceMatch(log, ctx).state, localRejected: [], needsFullReload: false }, log, confirmedCount: 0 };
  // Teamkennungen der Engine auf die des Turniers abbilden, Ergebnis über dieselbe Projektion wie in der App
  const fields = engineOverlayFields(view, ctx);
  return applyEngineOverlay(nikolausturnier({ matches: [match] }), new Map([[match.id, fields]]));
}

describe('@DR-065 Zahlen folgen der Korrektur wie der Endstand', () => {
  it('@DR-065 eine Korrektur durch die Engine ändert „Tore“ und „Rekorde“', async () => {
    const played = [
      kickoff(),
      goal(ctx.teamAId, KICKOFF_AT + 60_000),
      goal(ctx.teamAId, KICKOFF_AT + 120_000),
      plain('MATCH_END', KICKOFF_AT + 1_200_000, 600_000, 1),
    ];
    const harness = makeHarness(played, KICKOFF_AT + 1_300_000);
    const before = tournamentWith(harness.log);
    expect(tournamentNumbers(before).goals).toBe(2);
    expect(records(before).biggestWin).toEqual([expect.objectContaining({ goalsA: 2, goalsB: 0 })]);

    await harness.commands.correct(
      ctx.matchId, ctx, 'leitung', { [ctx.teamAId]: 7, [ctx.teamBId]: 1 }, 'Zählfehler', reduceMatch(harness.log, ctx).state.lastScoreEventId, { knockout: false },
    );

    expect(harness.stored.map(e => e.type)).toEqual(['CORRECTION']);
    const after = tournamentWith(harness.log);
    expect(tournamentNumbers(after).goals).toBe(8);
    expect(records(after).biggestWin).toEqual([expect.objectContaining({ goalsA: 7, goalsB: 1 })]);
  });
});
