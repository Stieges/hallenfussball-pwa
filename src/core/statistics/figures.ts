/**
 * Zahlen, Rekorde und Strafstoßschießen des Statistik-Berichts (@DR-066). Gewertet wird nur ein beendetes Spiel ohne
 * Nichtantritts-Wertung (wie @ET-035; ausgefallene Spiele sind nicht beendet). Tore nur über `finalGoals` (regulär plus
 * Verlängerung, nie Strafstöße). Rein, ohne React.
 */
import type { Match, Tournament } from '../../types/tournament';
import { calculateFairPlay, type EngineEventsById } from '../../utils/calculations';
import { isForfeitMatch } from '../models/forfeit';
import { matchSideTeamId } from '../models/matchSlot';
import { finalGoals, matchFinalScore } from '../view/finalScore';

type StatisticsSource = Pick<Tournament, 'teams' | 'matches'>;

/** Ein gewertetes Spiel mit Teamnamen und Toren. */
export interface CountedMatch {
  match: Match;
  teamAId: string;
  teamBId: string;
  nameA: string;
  nameB: string;
  goalsA: number;
  goalsB: number;
}

export function countedMatches(t: StatisticsSource): CountedMatch[] {
  const nameOf = new Map(t.teams.map(team => [team.id, team.name]));
  return t.matches.flatMap(match => {
    const { scoreA, scoreB } = match;
    if (match.matchStatus !== 'finished' || isForfeitMatch(match) || scoreA === undefined || scoreB === undefined) {
      return [];
    }
    const teamAId = matchSideTeamId(match, 'A');
    const teamBId = matchSideTeamId(match, 'B');
    const nameA = teamAId === undefined ? undefined : nameOf.get(teamAId);
    const nameB = teamBId === undefined ? undefined : nameOf.get(teamBId);
    if (teamAId === undefined || teamBId === undefined || nameA === undefined || nameB === undefined) {
      return [];
    }
    const goals = finalGoals({ a: scoreA, b: scoreB }, match);
    return [{ match, teamAId, teamBId, nameA, nameB, goalsA: goals.a, goalsB: goals.b }];
  });
}

export interface TournamentNumbers {
  matches: number;
  goals: number;
  goalsPerMatch: number | null;
  /** Gelb, Gelb-Rot und Rot wie in der Fair-Play-Tabelle; Zeitstrafen sind keine Karten. */
  cards: number;
}

export function tournamentNumbers(t: Tournament, events?: EngineEventsById): TournamentNumbers {
  const counted = countedMatches(t);
  const goals = counted.reduce((sum, m) => sum + m.goalsA + m.goalsB, 0);
  const cards = calculateFairPlay(t, events).reduce((sum, f) => sum + f.yellowCards + f.yellowRedCards + f.redCards, 0);
  return { matches: counted.length, goals, goalsPerMatch: counted.length === 0 ? null : goals / counted.length, cards };
}

export interface RecordMatch {
  matchNumber: number | undefined;
  nameA: string;
  nameB: string;
  goalsA: number;
  goalsB: number;
}

export interface Records {
  biggestWin: RecordMatch[];
  mostGoals: RecordMatch[];
}

const byNumber = (a: { matchNumber?: number }, b: { matchNumber?: number }): number => (a.matchNumber ?? 0) - (b.matchNumber ?? 0);

/** Alle Spiele mit dem größten Wert (verglichen Stelle für Stelle), in Spielnummer-Folge; ohne positiven ersten Wert keines. */
function best(counted: readonly CountedMatch[], score: (m: CountedMatch) => [number, number]): RecordMatch[] {
  const [first, second] = counted.map(score).reduce<[number, number]>(
    (top, value) => (value[0] > top[0] || (value[0] === top[0] && value[1] > top[1]) ? value : top), [0, 0]);
  if (first === 0) {
    return [];
  }
  return counted
    .filter(m => { const [x, y] = score(m); return x === first && y === second; })
    .map(m => ({ matchNumber: m.match.matchNumber, nameA: m.nameA, nameB: m.nameB, goalsA: m.goalsA, goalsB: m.goalsB }))
    .sort(byNumber);
}

/** Höchster Sieg: größte Tordifferenz, dann mehr Tore. Torreichstes Spiel: meiste Tore. Gleichauf: alle (@DR-072). */
export function records(t: StatisticsSource): Records {
  const counted = countedMatches(t);
  return {
    biggestWin: best(counted, m => [Math.abs(m.goalsA - m.goalsB), m.goalsA + m.goalsB]),
    mostGoals: best(counted, m => [m.goalsA + m.goalsB, 0]),
  };
}

export interface ShootoutRow {
  matchNumber: number | undefined;
  nameA: string;
  nameB: string;
  /** Ergebnis des Strafstoßschießens. */
  a: number;
  b: number;
}

/** Spiele, die das Strafstoßschießen entschieden hat, in Spielnummer-Folge. */
export function shootouts(t: StatisticsSource): ShootoutRow[] {
  return countedMatches(t)
    .flatMap(m => {
      const penalty = matchFinalScore(m.match)?.penalty;
      return penalty === undefined ? [] : [{ matchNumber: m.match.matchNumber, nameA: m.nameA, nameB: m.nameB, a: penalty.a, b: penalty.b }];
    })
    .sort(byNumber);
}
