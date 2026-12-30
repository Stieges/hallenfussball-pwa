/**
 * @ET-088: Zwischen den Spielen der Finalrunde steht kein ausgeschiedenes Team vor einem, das noch im Rennen ist.
 * Erwartungen von Hand aus dem Szenario und den Tabellen des „Hallencup Nord“ (`hallencupKit.ts`): Reihenfolge im Rennen wie
 * bei der Herkunft aus der Gruppe (Gruppenplatz, dann Werte je Spiel), dahinter K.-o.-Verlierer, dann die Ausgeschiedenen.
 */
import { describe, expect, it, vi } from 'vitest';
import type { Tournament } from '../../../../types/tournament';
import { groupRank, resultOf, testUuid } from '../../../../test/matchSlotFixtures';
import { computeFinalStandings, type FinalStandingRow } from '..';
import { fourGroupCup } from './tm199Kit';
import { H, RECORD_KO, TEAMS, finale, hallencup, koMatch, semi1, semi2, type HKey, type KoGame } from './hallencupKit';
import { cupWith, firstSemiPlayed, openFinale, openGame, openPlatz3, openSemi1, openSemi2 } from './imRennenKit';

// 4 Gruppen mit Viertelfinale kommen aus der neuen Vorlage (wie @TM-199)
vi.mock('../../../generators/finalsSwitches', () => ({
  FINALS_NEW_TEMPLATES_ENABLED: true, FINALS_ALLOCATION_ENABLED: false, FINALS_ROUND_OF_16_ENABLED: false,
}));

const ranking = (t: Tournament): FinalStandingRow[] => computeFinalStandings(t).ranking;
const places = (t: Tournament): Array<[string, number]> => ranking(t).map((row) => [row.teamName, row.place]);
const rowOf = (t: Tournament, key: HKey): FinalStandingRow => {
  const row = ranking(t).find((r) => r.teamId === H[key]);
  if (row === undefined) { throw new Error(`Testlage: ${key} fehlt im Endstand`); }
  return row;
};
const values = (games: number, goalsFor: number, goalsAgainst: number, points: number) =>
  ({ games, goalsFor, goalsAgainst, goalDiff: goalsFor - goalsAgainst, points });

/** Mitte, Nord, Süd im Rennen (Gruppenerste vor Gruppenzweitem, Mitte 3,0 vor Nord 2,5 Punkte je Spiel), Berg ausgeschieden. */
const NACH_HF1: Array<[string, number]> = [
  ['SG Mitte', 1], ['FC Nord', 2], ['SV Süd', 3], ['DJK Berg', 4], ['TSV West', 5], ['VfB Ufer', 6], ['TuS Tal', 7], ['SC Ost', 8],
];

describe('@ET-088 nach dem ersten Halbfinale', () => {
  it('@ET-088 FC Nord, SG Mitte und SV Süd stehen vor DJK Berg (Platz 4)', () => {
    const t = firstSemiPlayed();
    expect(places(t)).toEqual(NACH_HF1);
    expect(rowOf(t, 'berg').origin).toEqual({ kind: 'koRound', round: 'semi' });
    expect(computeFinalStandings(t).state).toBe('provisional');
  });

  it('@ET-088 Zahlen der Teams im Rennen sind die aus allen Spielen, dieselben wie in der Gesamtplatzierung', () => {
    const t = firstSemiPlayed();
    expect(rowOf(t, 'nord').tableValues).toEqual(values(4, 8, 3, 10));
    expect(rowOf(t, 'mitte').tableValues).toEqual(values(3, 8, 1, 9));
    expect(rowOf(t, 'sued').tableValues).toEqual(values(3, 5, 3, 6));
    expect(rowOf(t, 'berg').tableValues).toBeUndefined();
    expect(rowOf(t, 'west').tableValues).toEqual(values(3, 5, 4, 4));
  });

  it('@ET-088 mit Spiel um Platz 3 im Plan (nur DJK Berg bekannt): kein Team im Rennen hinter Berg', () => {
    expect(places(firstSemiPlayed({ score: [2, 1] }, true))).toEqual(NACH_HF1);
  });

  it('@ET-088 spiegelbildlich: Halbfinale 2 zuerst gespielt, Süd scheidet aus', () => {
    const t = cupWith([openSemi1(), koMatch(semi2({ score: [3, 0] }), 14), openPlatz3(), openFinale(resultOf(testUuid(960), 'winner'), 'mitte')]);
    expect(places(t).slice(0, 4)).toEqual([['SG Mitte', 1], ['FC Nord', 2], ['DJK Berg', 3], ['SV Süd', 4]]);
    expect(rowOf(t, 'sued').origin).toEqual({ kind: 'koRound', round: 'semi' });
  });

  it('@ET-088 Halbfinale per Nichtantritt entschieden: Berg hinter allen Teams im Rennen', () => {
    expect(places(firstSemiPlayed({ score: [3, 0], forfeit: 'B' }))).toEqual(NACH_HF1);
  });

  it('@ET-088 Halbfinale im Strafstoßschießen entschieden: Berg hinter allen Teams im Rennen', () => {
    expect(places(firstSemiPlayed({ score: [1, 1], penalty: [5, 4] }))).toEqual(NACH_HF1);
  });

  it('@ET-088 ein Team im Rennen wurde entfernt: jedes übrige Team genau einmal, Berg hinter den beiden im Rennen', () => {
    const t = firstSemiPlayed();
    const removed = { ...t, teams: TEAMS.map((team) => (team.id === H.sued ? { ...team, isRemoved: true } : team)) };
    expect(places(removed)).toEqual([
      ['SG Mitte', 1], ['FC Nord', 2], ['DJK Berg', 3], ['TSV West', 4], ['VfB Ufer', 5], ['TuS Tal', 6], ['SC Ost', 7],
    ]);
  });
});

/** Viertelfinale: Nord–Tal, Mitte–Ost, Süd–Ufer, Berg–West, Sieger jeweils der Erstgenannte; `done` Spiele gespielt. */
function quarterFinals(done: number): Tournament {
  const pairs: Array<[HKey, HKey]> = [['nord', 'tal'], ['mitte', 'ost'], ['sued', 'ufer'], ['berg', 'west']];
  const games = pairs.map(([home, away], i) => {
    const game: KoGame = { id: `vf${String(i + 1)}`, home, away, result: { score: [1, 0] }, phase: 'quarterfinal' };
    return i < done ? koMatch(game, 13 + i) : openGame(game, home, away, 13 + i);
  });
  return cupWith([
    ...games,
    openSemi1(resultOf(testUuid(962), 'winner'), resultOf(testUuid(965), 'winner')),
    openSemi2(resultOf(testUuid(963), 'winner'), resultOf(testUuid(964), 'winner')),
    openFinale(),
  ]);
}

describe('@ET-088 Viertelfinale mit 8 Teams', () => {
  it.each([
    [1, ['TuS Tal']],
    [3, ['TuS Tal', 'SC Ost', 'VfB Ufer']],
  ])('@ET-088 %i von 4 Spielen fertig: alle im Rennen vor allen Verlierern', (done, losers) => {
    const rows = ranking(quarterFinals(done));
    const behind = rows.slice(rows.length - losers.length);
    expect(behind.map((row) => row.teamName).sort()).toEqual([...losers].sort());
    expect(rows.map((row) => row.place)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(new Set(rows.map((row) => row.teamId)).size).toBe(8);
  });
});

describe('@ET-088 Finalrunde in anderen Lagen', () => {
  const beideHalbfinals = [koMatch(semi1({ score: [2, 1] }), 13), koMatch(semi2({ score: [3, 0] }), 14)];
  const finalisten: Array<[string, number]> = [['SG Mitte', 1], ['FC Nord', 2]];

  it.each([
    ['Finale mit beiden Finalisten', openFinale('nord', 'mitte')],
    ['Finale noch mit Platzhaltern', openFinale()],
  ])('@ET-088 Halbfinals fertig, %s: Finalisten auf 1 und 2, dann die Verlierer', (_name, endspiel) => {
    const t = cupWith([...beideHalbfinals, endspiel]);
    expect(places(t).slice(0, 2).map(([name]) => name).sort()).toEqual(finalisten.map(([name]) => name).sort());
    expect(places(t).slice(2, 4).map(([name]) => name).sort()).toEqual(['DJK Berg', 'SV Süd']);
  });

  it('@ET-088 kein K.-o.-Spiel gespielt, Teams stehen fest: Qualifizierte vor Ausgeschiedenen', () => {
    // Halbfinals „Erster gegen Dritten“: die Dritten West und Ufer stehen vor den Zweiten Süd und Berg.
    const t = cupWith([openSemi1('nord', 'ufer'), openSemi2('mitte', 'west'), openFinale()]);
    expect(places(t)).toEqual([
      ['SG Mitte', 1], ['FC Nord', 2], ['TSV West', 3], ['VfB Ufer', 4], ['SV Süd', 5], ['DJK Berg', 6], ['TuS Tal', 7], ['SC Ost', 8],
    ]);
  });

  it('@ET-088 Gegenbeispiel: Gruppenphase läuft, nur Platzhalter: Reihenfolge nach Gruppenplatz wie bisher', () => {
    const base = cupWith([
      openSemi1(groupRank('A', 1), groupRank('B', 3)), openSemi2(groupRank('B', 1), groupRank('A', 3)), openFinale(),
    ]);
    // Mitte gegen Tal (gB3) noch offen
    const matches = base.matches.map((m) => (m.id === 'gB3' ? { ...m, matchStatus: 'scheduled' as const, scoreA: undefined, scoreB: undefined } : m));
    expect(places({ ...base, matches })).toEqual([
      ['SG Mitte', 1], ['FC Nord', 2], ['SV Süd', 3], ['DJK Berg', 4], ['TSV West', 5], ['VfB Ufer', 6], ['TuS Tal', 7], ['SC Ost', 8],
    ]);
  });
});

/** Zeile für Zeile: Platz, Team, Herkunft, Zahlen. */
const lines = (t: Tournament): string[] => ranking(t).map((row) => [
  row.place, row.teamName, row.origin.kind,
  row.tableValues === undefined ? '-' : `${row.tableValues.games}/${row.tableValues.goalsFor}:${row.tableValues.goalsAgainst}/${row.tableValues.points}`,
  row.perGame === undefined ? '-' : `${row.perGame.games}`,
].join(' | '));

describe('@ET-088 Gegenbeispiel: alles entschieden, Zeile für Zeile wie vor dem Umbau', () => {
  it('2 Gruppen mit Spiel um Platz 3', () => {
    expect(lines(hallencup({ ko: [...RECORD_KO] }))).toMatchInlineSnapshot(`
      [
        "1 | FC Nord | placementGame | - | -",
        "2 | SG Mitte | placementGame | - | -",
        "3 | DJK Berg | placementGame | - | -",
        "4 | SV Süd | placementGame | - | -",
        "5 | TSV West | groupPlace | 3/5:4/4 | -",
        "6 | VfB Ufer | groupPlace | 3/3:6/3 | -",
        "7 | TuS Tal | groupPlace | 3/2:7/0 | -",
        "8 | SC Ost | groupPlace | 3/1:8/0 | -",
      ]
    `);
  });

  it('2 Gruppen ohne Spiel um Platz 3', () => {
    const t = hallencup({ ko: [semi1({ score: [2, 1] }), semi2({ score: [3, 0] }), finale({ score: [1, 0] })] });
    expect(lines(t)).toMatchInlineSnapshot(`
      [
        "1 | FC Nord | placementGame | - | -",
        "2 | SG Mitte | placementGame | - | -",
        "3 | DJK Berg | koRound | - | 4",
        "4 | SV Süd | koRound | - | 4",
        "5 | TSV West | groupPlace | 3/5:4/4 | -",
        "6 | VfB Ufer | groupPlace | 3/3:6/3 | -",
        "7 | TuS Tal | groupPlace | 3/2:7/0 | -",
        "8 | SC Ost | groupPlace | 3/1:8/0 | -",
      ]
    `);
  });

  it('ein zusätzliches Spiel ohne Runde (Altdaten): sein Sieger SC Ost (4. der Gruppe A) bleibt hinter TSV West (3.)', () => {
    const extra = { ...koMatch({ id: 'x1', home: 'ost', away: 'west', result: { score: [1, 0] } }, 17), phase: undefined };
    const t = hallencup({ ko: [...RECORD_KO] });
    const names = ranking({ ...t, matches: [...t.matches, extra] }).map((row) => row.teamName);
    expect(names.indexOf('TSV West')).toBeLessThan(names.indexOf('SC Ost'));
  });

  it('4 Gruppen mit Viertelfinale', () => {
    expect(lines(fourGroupCup())).toMatchInlineSnapshot(`
      [
        "1 | Team B2 | placementGame | - | -",
        "2 | Team A2 | placementGame | - | -",
        "3 | Team C1 | placementGame | - | -",
        "4 | Team D1 | placementGame | - | -",
        "5 | SV Süd | koRound | - | 4",
        "6 | DJK Berg | koRound | - | 4",
        "7 | TuS Tal | koRound | - | 4",
        "8 | SC Mühle | koRound | - | 4",
        "9 | Team B3 | groupPlace | 3/0:0/3 | -",
        "10 | Team A4 | groupPlace | 3/1:1/4 | -",
        "11 | Team D3 | groupPlace | 3/0:2/1 | -",
        "12 | Team D4 | groupPlace | 3/0:2/1 | -",
        "13 | Team C3 | groupPlace | 3/0:6/1 | -",
        "14 | Team C4 | groupPlace | 3/0:6/1 | -",
        "15 | Team A3 | groupPlace | 3/1:5/4 | -",
        "16 | Team B4 | groupPlace | 3/0:3/2 | -",
      ]
    `);
  });
});
