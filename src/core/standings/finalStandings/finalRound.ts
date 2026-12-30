/**
 * Endstand für Turniere mit Finalrunde (Bündel B5b, Record Endstand „Wie ein Platz entsteht“, @ET-008 bis @ET-015, @EK-051;
 * Befunde C-KO-VERLIERER-NACH-GRUPPENPLATZ, C-FINALRUNDE-NICHT-ABSCHLIESSBAR):
 * - Plätze aus Finale und Platzierungsspielen sowie die in der Gruppenphase Ausgeschiedenen kommen unverändert aus dem
 *   heutigen Weg (`legacyStandings`);
 * - Verlierer derselben K.-o.-Runde ohne Platzierungsspiel stehen vor allen in der Gruppenphase Ausgeschiedenen, spätere
 *   Runde zuerst, und werden nach der Wertung je Spiel geordnet (`koLosers.ts`); Herkunft `koRound`, Werte je Spiel `perGame`.
 *   Trennt die Wertung zwei Teams nicht, teilen sie sich den Platz;
 * - davor steht, wer noch im Rennen ist (@ET-088): als bekannte Mannschaft in einem Spiel der Finalrunde, ohne verlorenes
 *   Spiel dort und ohne Zeile aus einem Platzierungsspiel. Reihenfolge wie bei den in der Gruppe Ausgeschiedenen, Zahlen aus
 *   allen Spielen (wie die Gesamtplatzierung). Sind alle Spiele der Finalrunde entschieden, ist niemand mehr im Rennen;
 * - fest (`complete`) ist der Endstand, wenn das Finale und alle anderen Spiele entschieden sind, kein Platzierungsspiel offen
 *   ist und unter den in der Gruppenphase Ausgeschiedenen kein Gleichstand offen ist. Sonst vorläufig.
 * Die in der Gruppenphase Ausgeschiedenen ordnet zuerst der Gruppenplatz, dann die Wertung je Spiel; gleichauf über Gruppen = geteilter Platz.
 * Rein, ohne React.
 */
import { getMatchWinner, isFinalMatchDecided } from '../../../utils/calculations';
import { FINAL_TYPE_RANKS } from '../../../utils/openPlacements';
import { matchTeamIds } from '../../models/matchSlot';
import { groupIds } from '../../services/GroupCompletionService';
import { isGroupMatchDecided } from '../countsForStandings';
import { rankTournamentGroup } from '../tournamentTable';
import { compareByCriteria, emptyTally, KO_ROUNDS, koLossRounds, koRoundOf, perGameCriteria, perGameOf, tallyTeams, type KoRound, type Tally } from './koLosers';
import { legacyStandings } from './legacy';
import { rankAcrossGroups } from './rankAcrossGroups';
import type { ComputedFinalStandings, FinalStandingRow, TableValues } from './types';
import type { FinalStandingsTournament } from './index';

/** Plätze, die Platzierungsspiele (auch offene, als Bereich) schon belegen. */
function takenPlaces(placed: readonly FinalStandingRow[]): Set<number> {
  const taken = new Set<number>();
  for (const row of placed) {
    taken.add(row.place);
    // @ET-004: beide Zeilen desselben Spiels als „Sieger“ = geteilter Platz; der untere Platz des Spiels ist mit belegt.
    const { origin } = row;
    if (origin.kind === 'placementGame' && origin.role === 'winner'
      && placed.filter((other) => other.origin.kind === 'placementGame' && other.origin.finalType === origin.finalType && other.place === row.place).length === 2) {
      taken.add(FINAL_TYPE_RANKS[origin.finalType]?.[1] ?? row.place);
    }
    if (row.origin.kind === 'open' && row.origin.finalType !== undefined) {
      (FINAL_TYPE_RANKS[row.origin.finalType] ?? []).forEach((place) => taken.add(place));
    }
  }
  return taken;
}

/** Teams, die noch in der Finalrunde gewinnen können (@ET-088). Ein Platzhalter („Sieger Halbfinale 1“) ist kein Team. */
function teamsInRace(matches: FinalStandingsTournament['matches']): Set<string> {
  const finals = matches.filter((match) => match.isFinal === true);
  if (finals.every(isFinalMatchDecided)) {
    return new Set();
  }
  const beaten = new Set<string>(finals.flatMap((match) => getMatchWinner(match)?.loser ?? []));
  return new Set(finals.flatMap(matchTeamIds).filter((id) => !beaten.has(id)));
}

/** Tabellenwerte aus den Summen aller Spiele – dieselbe Zählung wie die Gesamtplatzierung (@ET-083, @ET-088). */
const valuesFromTally = (tally: Tally): TableValues => ({
  games: tally.games, goalsFor: tally.goalsFor, goalsAgainst: tally.goalsAgainst,
  goalDiff: tally.goalsFor - tally.goalsAgainst, points: tally.points,
});

/** Ist alles entschieden, was den Endstand bestimmt? (Zustand `complete`) */
function isFinished(t: FinalStandingsTournament, ranking: readonly FinalStandingRow[]): boolean {
  const finals = t.matches.filter((match) => match.isFinal === true);
  // Ohne ein Finale ist die Finalrunde noch nicht erzeugt (Vorlage gewählt, Spiele fehlen) – nie „fest“.
  if (!finals.some((match) => match.finalType === 'final') || !finals.every(isFinalMatchDecided)) {
    return false;
  }
  // Ein K.-o.-Spiel ohne Platzierungsart und ohne bekannte Runde (Altdaten) lässt sich nicht einordnen – nie „fest“.
  if (finals.some((match) => match.finalType === undefined && koRoundOf(match) === undefined)) {
    return false;
  }
  if (!t.matches.filter((match) => match.isFinal !== true).every(isGroupMatchDecided) || ranking.some((row) => row.origin.kind === 'open')) {
    return false;
  }
  // Ein offener Gleichstand unter den in der Gruppenphase Ausgeschiedenen wird nie still zu einem Platz.
  const fromGroup = new Set<string>(ranking.filter((row) => row.origin.kind === 'groupPlace').map((row) => row.teamId));
  return groupIds(t).every((groupId) => rankTournamentGroup(t, groupId).openTies.every((block) => !block.some((id) => fromGroup.has(id))));
}

export function finalRoundStandings(t: FinalStandingsTournament): ComputedFinalStandings {
  const base = legacyStandings(t).ranking;
  const placed = base.filter((row) => row.origin.kind === 'placementGame' || row.origin.kind === 'open');
  const rest = base.filter((row) => !placed.includes(row));

  const rounds = koLossRounds(t.matches);
  const tallies = tallyTeams(t.teams, t);
  const tallyOf = (row: FinalStandingRow): Tally => tallies.get(row.teamId) ?? emptyTally();
  const criteria = perGameCriteria(t.placementLogic);
  const sameWertung = (a: FinalStandingRow, b: FinalStandingRow): boolean => compareByCriteria(tallyOf(a), tallyOf(b), criteria) === 0;

  const koLosers = KO_ROUNDS.flatMap((round: KoRound) => rest
    .filter((row) => rounds.get(row.teamId) === round && tallyOf(row).games > 0)
    .sort((a, b) => compareByCriteria(tallyOf(a), tallyOf(b), criteria)) // stabil: bei Gleichheit bleibt die Reihenfolge des heutigen Wegs
    .map((row): FinalStandingRow => ({
      place: 0, teamId: row.teamId, teamName: row.teamName, origin: { kind: 'koRound', round }, perGame: perGameOf(tallyOf(row)),
    })));
  const koIds = new Set(koLosers.map((row) => row.teamId));
  const others = rest.filter((row) => !koIds.has(row.teamId));
  // Noch im Rennen (@ET-088): vor allen Ausgeschiedenen; Zahlen aus allen Spielen.
  const racing = teamsInRace(t.matches);
  const inRace = rankAcrossGroups(others.filter((row) => racing.has(row.teamId)), { tallyOf, criteria })
    .map(({ row, shares }) => ({ shares, row: { ...row, tableValues: valuesFromTally(tallyOf(row)) } }));
  // In der Gruppenphase Ausgeschiedene (@ET-010, @ET-017, @ET-018, @ET-019): Reihenfolge über die Gruppen (`rankAcrossGroups.ts`).
  const fromGroup = rankAcrossGroups(others.filter((row) => !racing.has(row.teamId)), { tallyOf, criteria });

  // Platzziffern: die freien Plätze der Reihe nach; geteilt = Ziffer des Vorgängers, danach geht es so viele Plätze später weiter.
  const taken = takenPlaces(placed);
  const free: number[] = [];
  for (let place = 1; free.length < inRace.length + koLosers.length + fromGroup.length; place++) {
    if (!taken.has(place)) {
      free.push(place);
    }
  }
  // `shares` der Gruppen-Reihenfolgen; K.-o.-Verlierer vergleichen sich unten selbst.
  const sequence = [...inRace, ...koLosers.map((row) => ({ row, shares: false })), ...fromGroup];
  const numbered: FinalStandingRow[] = [];
  sequence.forEach(({ row, shares: sharesInGroup }, i) => {
    const previous = sequence[i - 1]?.row;
    const shares = row.origin.kind === 'koRound'
      ? previous?.origin.kind === 'koRound' && previous.origin.round === row.origin.round && sameWertung(previous, row)
      : sharesInGroup;
    numbered.push({ ...row, place: shares ? numbered[i - 1].place : free[i] });
  });

  const ranking = [...placed, ...numbered].sort((a, b) => a.place - b.place);
  return { state: isFinished(t, ranking) ? 'complete' : 'provisional', ranking };
}
