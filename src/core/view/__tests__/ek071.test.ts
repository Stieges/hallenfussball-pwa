/**
 * @EK-071: Wird ein korrigiertes Spiel wieder geöffnet und im Strafstoßschießen entschieden, gilt dessen Sieger.
 * Weg am Gerät (Gast-Turnier, ohne Netz): echte Kette Rechenkern -> `cacheColumns` -> Überlagerung -> Endstand-Regel und
 * Weiterrücken ins Finale. Die Gegenfälle (Korrektur nach dem Schießen, Ende ohne Änderung) bleiben „regulär“.
 */
import { describe, expect, it } from 'vitest';
import { BERG, GAME, NORD } from '../__fixtures__/hallencupNord';
import { halbfinale1NordBerg } from '../__fixtures__/ek062Halbfinale';
import { matchFinalScore } from '../finalScore';
import { resolveBracketAfterPlayoffMatch } from '../../generators/playoffResolver';
import { matchSideTeamId } from '../../models/matchSlot';
import { reduceMatch } from '../../match/reduceMatch';
import { applyEngineOverlay, engineOverlayFields } from '../../match/client/applyEngineOverlay';
import type { EngineEvent, MatchContext } from '../../match/types';

const id = (n: number): string => `0000e071-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`;
const ev = (n: number, type: EngineEvent['type'], at: number, extra: Partial<EngineEvent> = {}): EngineEvent => ({
  id: id(n), type, actor: 'leitung', at, section: 1, clockMs: 0, payload: {}, ...extra,
});

const RULES = {
  sections: 1, sectionSeconds: 600, breakSeconds: 60, knockout: true, tiebreak: 'shootout', overtimeSeconds: 300,
  shootersPerTeam: 5, suddenDeathAfter: 5, penaltySeconds: 120,
} as const;

/** Fünf Schützen je Team, 4:3 für FC Nord. */
function schiessen(start: number, at: number): EngineEvent[] {
  const folge: Array<[string, boolean]> = [
    [NORD, true], [BERG, true], [NORD, true], [BERG, true], [NORD, true], [BERG, true], [NORD, true], [BERG, false], [NORD, false], [BERG, false],
  ];
  return [
    ...folge.map(([teamId, scored], i) => ev(start + i, 'SHOOTOUT_KICK', at + i, { teamId, payload: { scored } })),
    ev(start + folge.length, 'SHOOTOUT_END', at + folge.length),
  ];
}

/** Ablauf 1: 1:0, Korrektur 2:1, wieder geöffnet, Tor Gast (2:2), Spielende, Schießen 4:3. */
const bisKorrektur: EngineEvent[] = [
  ev(1, 'MATCH_START', 1000, { actor: 'helper', payload: { rules: RULES } }),
  ev(2, 'GOAL', 2000, { actor: 'helper', teamId: NORD }),
  ev(3, 'MATCH_END', 3000, { actor: 'helper', clockMs: 600000 }),
  ev(4, 'CORRECTION', 4000, { payload: { scores: { [NORD]: 2, [BERG]: 1 }, reason: 'input_error', basedOn: id(2) } }),
];
const ablauf1: EngineEvent[] = [
  ...bisKorrektur,
  ev(5, 'REOPEN', 5000),
  ev(6, 'GOAL', 6000, { actor: 'helper', teamId: BERG, clockMs: 600000 }),
  ev(7, 'MATCH_END', 7000, { actor: 'helper', clockMs: 600000 }),
  ...schiessen(8, 8000),
];

async function amGeraet(events: EngineEvent[]) {
  const cup = await halbfinale1NordBerg();
  const hf1 = cup.tournament.matches[GAME.HF1];
  const ctx: MatchContext = { matchId: hf1.id, teamAId: NORD, teamBId: BERG };
  const { state, results } = reduceMatch(events, ctx);
  const rejected = results.filter((r) => r.status !== 'accepted');
  const fields = engineOverlayFields({ result: { state, localRejected: [], needsFullReload: false }, log: [], confirmedCount: 0 }, ctx);
  const tournament = applyEngineOverlay(cup.tournament, new Map([[hf1.id, fields]]));
  return { tournament, hf1: tournament.matches[GAME.HF1], rejected };
}

describe('@EK-071 Strafstoßschießen nach Korrektur und „Wieder öffnen“', () => {
  it('zeigt 2:2 und 4:3 nach Strafstoßschießen mit FC Nord als Sieger', async () => {
    const { hf1, rejected } = await amGeraet(ablauf1);
    expect(rejected).toEqual([]);
    expect(matchFinalScore(hf1)).toMatchObject({ a: 2, b: 2, penalty: { a: 4, b: 3 }, decidedBy: 'penalty', winner: 'a' });
  });

  it('besetzt die Heimseite des Finales mit FC Nord', async () => {
    const { tournament } = await amGeraet(ablauf1);
    resolveBracketAfterPlayoffMatch(tournament);
    expect(matchSideTeamId(tournament.matches[GAME.FINAL], 'A')).toBe(NORD);
  });

  it('Gegenfall: eine Korrektur nach dem Schießen gilt weiter (3:2, regulär)', async () => {
    const korrektur = ev(30, 'CORRECTION', 30000, { payload: { scores: { [NORD]: 3, [BERG]: 2 }, reason: 'input_error', basedOn: id(6) } });
    const { hf1 } = await amGeraet([...ablauf1, korrektur]);
    expect(matchFinalScore(hf1)).toMatchObject({ a: 3, b: 2, decidedBy: 'regular', winner: 'a' });
    expect(matchFinalScore(hf1)?.penalty).toBeUndefined();
  });

  it('Gegenfall: wieder geöffnet und ohne Änderung beendet bleibt regulär (2:1)', async () => {
    const { hf1 } = await amGeraet([...bisKorrektur, ev(5, 'REOPEN', 5000), ev(6, 'MATCH_END', 6000, { actor: 'helper', clockMs: 600000 })]);
    expect(matchFinalScore(hf1)).toMatchObject({ a: 2, b: 1, decidedBy: 'regular', winner: 'a' });
  });
});
