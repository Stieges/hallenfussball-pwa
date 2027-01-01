/**
 * „Teams pfeifen“: der Stand einer Zuteilung. Alles, was nur am Spielplan hängt (wer spielt wann), wird einmal
 * vorbereitet; veränderlich ist nur, wer welches Spiel pfeift. Die Regeln selbst stehen in `teamReferees.ts`.
 * Teams heißen hier wie am Spiel: Platz in der ganzen Teamliste ab 1. Rein (kein React).
 */
import type { RefereeConfig, Team } from '../../types/tournament';
import { slotTeamId } from '../models/matchSlot';
import { possibleTeamIds } from './possibleTeams';
import { isFinalGame, sameTime, type MatchLike } from './refereeMatch';

export interface Game {
  match: MatchLike;
  /** Zuteilung darf sich ändern (sonst fest, ohne Schiedsrichter oder abgesetzt) */
  target: boolean;
  begin: number;
  /** andere, noch nicht beendete Spiele zur selben Zeit */
  overlaps: number[];
  /** wer während dieses Spiels spielt oder spielen könnte */
  blocked: Set<string>;
  /** 2 = spielt sicher im nächsten Anstoß, 1 = kann dort spielen */
  next: Map<string, 1 | 2>;
  previous: Set<string>;
  previousSameField: Set<string>;
}

export interface Board {
  /** in Anstoßordnung (Anstoß, Feld, Eingabereihenfolge), ohne abgesetzte Spiele */
  games: Game[];
  /** Eingabeindex je Eintrag von `games` */
  inputIndex: number[];
  /** Nummern der Teams, die pfeifen können (@W3-057: entfernte nicht) */
  numbers: number[];
  idOf: (number: number) => string;
  referee: Array<number | undefined>;
  /** Einsätze je Nummer */
  count: Map<number, number>;
  set: (game: number, number: number | undefined) => void;
}

export function buildBoard(matches: readonly MatchLike[], teams: readonly Team[], config: RefereeConfig): Board {
  const active = teams.filter((team) => !team.isRemoved);
  const byId = new Map(matches.map((match) => [match.id, match]));
  const live = matches.map((match, index) => ({ match, index })).filter(({ match }) => !match.skipped);
  const timed = live.every(({ match }) => match.startTime !== undefined && match.endTime !== undefined);
  const beginOf = (match: MatchLike, index: number): number => (timed ? match.startTime?.getTime() ?? 0 : match.slot ?? index);
  const endOf = (match: MatchLike, index: number): number => (timed ? match.endTime?.getTime() ?? 0 : beginOf(match, index) + 1);
  live.sort((a, b) => beginOf(a.match, a.index) - beginOf(b.match, b.index) || a.match.field - b.match.field || a.index - b.index);

  const known = live.map(({ match }) => [slotTeamId(match.slotA), slotTeamId(match.slotB)].filter((id) => id !== undefined) as string[]);
  const may = live.map(({ match }) => possibleTeamIds(match, byId, active));
  const begins = live.map(({ match, index }) => beginOf(match, index));
  const starts = [...new Set(begins)];
  const atStart = new Map(starts.map((start) => [start, begins.flatMap((b, i) => (b === start ? [i] : []))]));

  const games: Game[] = live.map(({ match, index }, i) => {
    const overlaps = live.flatMap((other, j) => (j !== i && !other.match.released && sameTime(match, other.match) ? [j] : []));
    const nextStart = starts.find((start) => start >= endOf(match, index));
    const previousStart = [...starts].reverse().find((start) => start < begins[i]);
    const nextGames = nextStart === undefined ? [] : atStart.get(nextStart) ?? [];
    const previousGames = previousStart === undefined ? [] : atStart.get(previousStart) ?? [];
    const next = new Map<string, 1 | 2>();
    for (const j of nextGames) { for (const id of may[j]) { if (!next.has(id)) { next.set(id, 1); } } }
    for (const j of nextGames) { for (const id of known[j]) { next.set(id, 2); } }
    return {
      match,
      target: match.referee === undefined && !match.noReferee && known[i].length === 2
        && !(config.finalsRefereeMode === 'none' && isFinalGame(match)),
      begin: begins[i],
      overlaps,
      blocked: new Set([...known[i], ...overlaps.flatMap((j) => [...may[j]])]),
      next,
      previous: new Set(previousGames.flatMap((j) => known[j])),
      previousSameField: new Set(previousGames.filter((j) => live[j].match.field === match.field).flatMap((j) => known[j])),
    };
  });

  const referee: Array<number | undefined> = games.map(({ match }) => (match.noReferee ? undefined : match.referee));
  const count = new Map<number, number>();
  const add = (number: number | undefined, delta: number): void => {
    if (number !== undefined) { count.set(number, (count.get(number) ?? 0) + delta); }
  };
  referee.forEach((number) => { add(number, 1); });
  return {
    games,
    inputIndex: live.map(({ index }) => index),
    numbers: teams.flatMap((team, i) => (team.isRemoved ? [] : [i + 1])),
    idOf: (number) => teams[number - 1].id,
    referee,
    count,
    set: (game, number) => {
      add(referee[game], -1);
      referee[game] = number;
      add(number, 1);
    },
  };
}
