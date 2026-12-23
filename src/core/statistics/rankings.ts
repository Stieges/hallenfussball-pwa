/**
 * Ranglisten des Statistik-Berichts (@DR-072): gleicher Wert = gleicher Rang, danach Lücke (1, 1, 3); im Rang nach
 * Teamname (DIN 5007-2). Die Torschützenliste rechnet `computeScorers` nach derselben Regel. Rein, ohne React.
 */
import { DEFAULT_FAIR_PLAY_PROFILE, type FairPlayProfile } from '../stats/fairPlayProfiles';
import type { Tournament } from '../../types/tournament';
import { calculateFairPlay, type EngineEventsById, type FairPlayEntry } from '../../utils/calculations';
import { compareNames } from '../standings/nameOrder';
import { countedMatches } from './figures';
import { countsForStandings } from '../standings/countsForStandings';

/** Sortiert nach Wert (Richtung über `compare`), dann Teamname, und vergibt geteilte Ränge. */
function ranked<T extends { teamName: string }>(rows: readonly T[], compare: (a: T, b: T) => number): Array<T & { rank: number }> {
  const sorted = [...rows].sort((a, b) => compare(a, b) || compareNames(a.teamName, b.teamName));
  let rank = 0;
  return sorted.map((row, index) => {
    const previous = sorted[index - 1];
    if (previous === undefined || compare(previous, row) !== 0) {
      rank = index + 1;
    }
    return { ...row, rank };
  });
}

export interface RankedRow {
  rank: number;
  teamId: string;
  teamName: string;
  value: number;
}

/** Spiele ohne Gegentor je Team, absteigend; alle Teams. Ohne gewertetes Spiel leer. */
export function cleanSheets(t: Pick<Tournament, 'teams' | 'matches'>): RankedRow[] {
  const counted = countedMatches(t);
  if (counted.length === 0) {
    return [];
  }
  const rows = t.teams.map(team => ({
    teamId: team.id,
    teamName: team.name,
    value: counted.filter(m => (m.teamAId === team.id && m.goalsB === 0) || (m.teamBId === team.id && m.goalsA === 0)).length,
  }));
  return ranked(rows, (a, b) => b.value - a.value);
}

export type RankedFairPlayRow = FairPlayEntry & { rank: number };

/** Fair-Play-Tabelle: wenige Punkte zuerst (@ET-054). */
export function fairPlayRanking(
  t: Tournament, events?: EngineEventsById, profile: FairPlayProfile = DEFAULT_FAIR_PLAY_PROFILE,
): RankedFairPlayRow[] {
  return ranked(calculateFairPlay(t, events, profile), (a, b) => a.points - b.points);
}

/**
 * Die Fair-Play-Tabelle ist erst gefüllt, wenn ein Spiel gewertet ist oder es eine Karte oder Zeitstrafe gab (@DR-067):
 * vorher stünden nur alle Teams mit 0 Punkten da.
 */
export function fairPlayHasContent(t: Tournament, events?: EngineEventsById): boolean {
  return t.matches.some(m => countsForStandings(m) && m.scoreA !== undefined && m.scoreB !== undefined)
    || calculateFairPlay(t, events).some(f => f.yellowCards + f.yellowRedCards + f.redCards + f.timePenalties > 0);
}

export interface PlacementRow {
  place: number;
  teamName: string;
}

/** Endplatzierung aus dem gespeicherten Endstand: Plätze unverändert, im Platz nach Teamname (@ET-020). */
export function placementRows(ranking: ReadonlyArray<PlacementRow>): PlacementRow[] {
  return ranking.map(({ place, teamName }) => ({ place, teamName }))
    .sort((a, b) => a.place - b.place || compareNames(a.teamName, b.teamName));
}
