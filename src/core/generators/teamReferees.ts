/**
 * „Teams pfeifen“ (@W3-006 bis @W3-010): Rangfolge je Spiel
 *   1. nie während eines eigenen Spiels, nie zwei Spiele zugleich; offene Paarungen sperren alle möglichen Teams (hart)
 *   2. so viele Spiele wie möglich besetzen
 *   3. nicht direkt vor dem eigenen Spiel
 *   4. so gleich oft wie möglich
 *   5. gern direkt nach dem eigenen Spiel
 *   6. gleiches Feld zuvor, längste Zeit nicht gepfiffen, Listenplatz (nur damit das Ergebnis eindeutig ist)
 * Ablauf: der Reihe nach besetzen, offene Spiele durch Umbesetzen auffüllen, dann die Einsätze ausgleichen.
 * Gleiche Eingaben liefern immer dasselbe. Rein (kein React).
 */
import type { RefereeConfig, Team } from '../../types/tournament';
import type { MatchLike } from './refereeMatch';
import { buildBoard, type Board } from './teamRefereeBoard';

/** Spiele zur selben Zeit, die das Team schon pfeift. */
const whistles = (board: Board, number: number, game: number): number[] =>
  board.games[game].overlaps.filter((other) => board.referee[other] === number);

const plays = (board: Board, number: number, game: number): boolean => board.games[game].blocked.has(board.idOf(number));

const free = (board: Board, number: number, game: number): boolean =>
  !plays(board, number, game) && whistles(board, number, game).length === 0;

const before = (board: Board, number: number, game: number): number => board.games[game].next.get(board.idOf(number)) ?? 0;

/** Die Teams, beste Wahl für das Spiel zuerst. */
function ranked(board: Board, numbers: readonly number[], game: number): number[] {
  const { previous, previousSameField } = board.games[game];
  const last = new Map<number, number>();
  board.referee.forEach((number, i) => {
    if (number !== undefined) { last.set(number, Math.max(last.get(number) ?? -Infinity, board.games[i].begin)); }
  });
  const key = (number: number): number[] => [
    before(board, number, game),
    board.count.get(number) ?? 0,
    previous.has(board.idOf(number)) ? 0 : 1,
    previousSameField.has(board.idOf(number)) ? 0 : 1,
    last.get(number) ?? -Number.MAX_VALUE,
    number,
  ];
  return numbers
    .map((number) => ({ number, key: key(number) }))
    .sort((a, b) => {
      const i = a.key.findIndex((value, index) => value !== b.key[index]);
      return i < 0 ? 0 : a.key[i] - b.key[i];
    })
    .map((entry) => entry.number);
}

/** Ein offenes Spiel besetzen und dafür, wenn nötig, andere Zuteilungen verschieben (@W3-010). */
function fill(board: Board, game: number): void {
  const seen = new Set<string>();
  const undo: Array<[number, number | undefined]> = [];
  const set = (target: number, number: number | undefined): void => {
    undo.push([target, board.referee[target]]);
    board.set(target, number);
  };
  const attempt = (open: number): boolean => {
    for (const number of ranked(board, board.numbers.filter((n) => !plays(board, n, open)), open)) {
      const taken = whistles(board, number, open);
      if (taken.length === 0) { set(open, number); return true; }
      if (!taken.every((other) => board.games[other].target)) { continue; }
      const keys = taken.map((other) => `${String(other)}:${String(number)}`);
      if (keys.some((key) => seen.has(key))) { continue; }
      keys.forEach((key) => seen.add(key));
      const mark = undo.length;
      taken.forEach((other) => { set(other, undefined); });
      set(open, number);
      if (taken.every((other) => attempt(other))) { return true; }
      for (const [target, previous] of undo.splice(mark).reverse()) { board.set(target, previous); }
    }
    return false;
  };
  attempt(game);
}

/**
 * Einmal ausgleichen: eine Kette von Umbesetzungen vom Team mit vielen Einsätzen zu einem mit mindestens zwei weniger,
 * ohne ein Spiel zu öffnen oder jemanden näher an sein eigenes Spiel zu rücken. `false` = nichts mehr zu tun.
 */
function balanceOnce(board: Board): boolean {
  const count = (number: number): number => board.count.get(number) ?? 0;
  for (const from of [...board.numbers].sort((a, b) => count(b) - count(a) || a - b)) {
    const start = count(from);
    const seen = new Set([from]);
    const move = (giver: number): boolean => {
      const own = board.games.flatMap((g, i) => (g.target && board.referee[i] === giver ? [i] : []));
      for (const game of own) {
        for (const taker of board.numbers) {
          if (seen.has(taker)) { continue; }
          board.set(game, undefined);
          if (!free(board, taker, game) || before(board, taker, game) > before(board, giver, game)) {
            board.set(game, giver);
            continue;
          }
          board.set(game, taker);
          seen.add(taker);
          if (count(taker) <= start - 1 || move(taker)) { return true; }
          board.set(game, giver);
        }
      }
      return false;
    };
    if (move(from)) { return true; }
  }
  return false;
}

/** Nur Spiele ohne Schiedsrichter mit bekannter Paarung bekommen einen; die Reihenfolge der Liste bleibt. */
export function assignTeamReferees<T extends MatchLike>(matches: T[], teams: readonly Team[], config: RefereeConfig): T[] {
  const board = buildBoard(matches, teams, config);
  const targets = board.games.flatMap((game, i) => (game.target ? [i] : []));
  for (const i of targets) {
    board.set(i, ranked(board, board.numbers.filter((n) => free(board, n, i)), i).at(0));
  }
  for (const i of targets) {
    if (board.referee[i] === undefined) { fill(board, i); }
  }
  while (balanceOnce(board)) { /* die Summe der Einsatzquadrate sinkt, also endet es */ }

  const assigned = new Map<number, number>();
  for (const i of targets) {
    const number = board.referee[i];
    if (number !== undefined) { assigned.set(board.inputIndex[i], number); }
  }
  return matches.map((match, index) => {
    const referee = assigned.get(index);
    return referee === undefined ? match : { ...match, referee };
  });
}
