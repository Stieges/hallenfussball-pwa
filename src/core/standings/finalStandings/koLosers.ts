/**
 * Verlierer derselben K.-o.-Runde im Endstand (Record Endstand „Wie ein Platz entsteht“, @ET-009, @ET-011 bis @ET-015, @EK-051):
 * Wer in einer K.-o.-Runde ausscheidet und kein Platzierungsspiel hat, steht vor allen früher Ausgeschiedenen und wird mit
 * den anderen Verlierern derselben Runde nach der Wertungsreihenfolge des Turniers geordnet – je Spiel gerechnet, ohne
 * direkten Vergleich und ohne Vorrang des Gruppenplatzes.
 * - Ein K.-o.-Spiel zählt mit seinem Ergebnis nach Verlängerung bzw. Golden Goal; die Tore des Strafstoßschießens zählen
 *   nicht, steht es davor unentschieden, bekommen beide die Punkte eines Unentschiedens (`matchFinalScore`).
 * - Eine Wertung wegen Nichtantritts zählt wie im Gruppenspiel (`matchOutcome`).
 * - Gerechnet wird mit ganzen Zahlen (Summen und Spiele); verglichen wird über Kreuz multipliziert, nie über gerundete
 *   Durchschnitte: 4 Punkte aus 3 Spielen und 8 aus 6 sind gleich. Gerundet wird höchstens für die Anzeige.
 * Rein, ohne React.
 */
import type { ForfeitScore, Match, PlacementCriterion, PointSystem, Team, Tournament } from '../../../types/tournament';
import { getMatchWinner } from '../../../utils/calculations';
import { effectiveForfeitScore, isDoubleForfeit } from '../../models/forfeit';
import { matchSideTeamId } from '../../models/matchSlot';
import type { TeamId } from '../../models/schemas/MatchSlotSchema';
import { matchFinalScore } from '../../view/finalScore';
import { countsForStandings, matchOutcome, type SideOutcome } from '../countsForStandings';
import { effectivePlacementLogic } from '../placementDefaults';
import type { PerGameValues, PlaceOrigin } from './types';

export type KoRound = Extract<PlaceOrigin, { kind: 'koRound' }>['round'];

/** Runden von der spätesten zur frühesten: wer später ausscheidet, steht vorn. */
export const KO_ROUNDS: readonly KoRound[] = ['semi', 'quarter', 'r16'];

const ROUND_OF_PHASE: Readonly<Record<string, KoRound>> = { semifinal: 'semi', quarterfinal: 'quarter', roundOf16: 'r16' };

/** Summen eines Teams über alle gezählten Spiele des Turniers (ganze Zahlen). */
export interface Tally {
  games: number;
  points: number;
  goalsFor: number;
  goalsAgainst: number;
  wins: number;
  /** Nur für die Anzeige (@ET-083); die Reihenfolge nutzt sie nicht. */
  draws: number;
  losses: number;
}

/** Summen eines Teams ohne gezähltes Spiel. */
export const emptyTally = (): Tally => ({ games: 0, points: 0, goalsFor: 0, goalsAgainst: 0, wins: 0, draws: 0, losses: 0 });

type TallyTournament = Pick<Tournament, 'matches' | 'pointSystem' | 'forfeitScore' | 'placementLogic'>;

/** Runde eines K.-o.-Spiels ohne Platzierungsspiel aus `phase`; `undefined`, wenn es keine solche Runde ist oder die Phase fehlt (Altdaten). */
export function koRoundOf(match: Match): KoRound | undefined {
  return match.isFinal === true && match.finalType === undefined && match.phase !== undefined ? ROUND_OF_PHASE[match.phase] : undefined;
}

/** Runde, in der das Team ausgeschieden ist (spätestes verlorenes K.-o.-Spiel ohne Platzierungsspiel); sonst nicht enthalten. */
export function koLossRounds(matches: readonly Match[]): Map<string, KoRound> {
  const rounds = new Map<string, KoRound>();
  for (const match of matches) {
    const round = koRoundOf(match);
    const winner = round !== undefined ? getMatchWinner(match) : null;
    if (round === undefined || winner === null) {
      continue;
    }
    const known = rounds.get(winner.loser);
    if (known === undefined || KO_ROUNDS.indexOf(round) < KO_ROUNDS.indexOf(known)) {
      rounds.set(winner.loser, round);
    }
  }
  return rounds;
}

/** Tore und Punkte beider Seiten eines gezählten Spiels; K.-o.-Spiele mit Verlängerung, ohne Strafstoßschießen; `null`, wenn es nicht zählt. */
function sidesOf(match: Match, pointSystem: PointSystem, forfeitScore: ForfeitScore): readonly SideOutcome[] | null {
  if (isDoubleForfeit(match)) {
    return matchOutcome(match, pointSystem, forfeitScore); // beide nicht angetreten: Wertung des Turniers, wie in der Tabelle
  }
  const idA = matchSideTeamId(match, 'A');
  const idB = matchSideTeamId(match, 'B');
  const goals = countsForStandings(match) ? matchFinalScore(match) : null;
  if (goals === null || idA === undefined || idB === undefined) {
    return null;
  }
  const side = (teamId: TeamId, goalsFor: number, goalsAgainst: number): SideOutcome => {
    const result = goalsFor > goalsAgainst ? 'won' : goalsFor < goalsAgainst ? 'lost' : 'drawn';
    return { teamId, goalsFor, goalsAgainst, result, points: result === 'won' ? pointSystem.win : result === 'lost' ? pointSystem.loss : pointSystem.draw };
  };
  return [side(idA, goals.a, goals.b), side(idB, goals.b, goals.a)];
}

/** Summen je Team-ID über alle Spiele des Turniers, die zählen (Gruppe und K.-o., K.-o. mit Verlängerung ohne Strafstoßschießen). */
export function tallyTeams(teams: readonly Team[], t: TallyTournament): Map<string, Tally> {
  const tallies = new Map<string, Tally>(teams.map((team) => [team.id, emptyTally()]));
  const forfeitScore = effectiveForfeitScore(t);
  for (const match of t.matches) {
    for (const side of sidesOf(match, t.pointSystem, forfeitScore) ?? []) {
      const tally = tallies.get(side.teamId);
      if (tally !== undefined) {
        tally.games++;
        tally.points += side.points;
        tally.goalsFor += side.goalsFor;
        tally.goalsAgainst += side.goalsAgainst;
        tally.wins += side.result === 'won' ? 1 : 0;
        tally.draws += side.result === 'drawn' ? 1 : 0;
        tally.losses += side.result === 'lost' ? 1 : 0;
      }
    }
  }
  return tallies;
}

/** Zähler eines Kriteriums je Spiel (Nenner = Spiele); größer ist besser. */
const NUMERATORS: Readonly<Record<string, (tally: Tally) => number>> = {
  points: (tally) => tally.points,
  goalDifference: (tally) => tally.goalsFor - tally.goalsAgainst,
  goalsFor: (tally) => tally.goalsFor,
  goalsAgainst: (tally) => -tally.goalsAgainst,
  wins: (tally) => tally.wins,
};

/** Kriterien der Wertungsreihenfolge ohne direkten Vergleich (gruppenübergreifend gibt es ihn nicht), in der eingestellten Reihenfolge. */
export function perGameCriteria(placementLogic: readonly PlacementCriterion[] | undefined): Array<(tally: Tally) => number> {
  return effectivePlacementLogic(placementLogic).flatMap((criterion) => {
    const numerator = criterion.enabled ? NUMERATORS[criterion.id] : undefined;
    return numerator === undefined ? [] : [numerator];
  });
}

/** Vergleich je Spiel, exakt: a/gamesA gegen b/gamesB über Kreuz multipliziert (negativ = erstes Team besser). */
export function compareByCriteria(a: Tally, b: Tally, criteria: ReadonlyArray<(tally: Tally) => number>): number {
  for (const numerator of criteria) {
    const diff = numerator(b) * a.games - numerator(a) * b.games;
    if (diff !== 0) {
      return diff;
    }
  }
  return 0;
}

/** Werte je Spiel (Durchschnitte, Form laut Gleichlauf-Datei) für die Anzeige und die Speicherung. */
export function perGameOf(tally: Tally): PerGameValues {
  return {
    points: tally.points / tally.games,
    goalDiff: (tally.goalsFor - tally.goalsAgainst) / tally.games,
    goals: tally.goalsFor / tally.games,
    games: tally.games,
  };
}
