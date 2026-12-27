/**
 * Testdaten zu @TM-199 (Gruppen mit Viertelfinale), gemeinsam für Endstand und Rangliste. Die Tests setzen den Schalter der
 * neuen Vorlagen selbst. Nur Testumgebung.
 */
import { generateFullSchedule } from '../../../generators';
import { createMockTournament } from '../../../../test/factories';
import { testUuid, vs } from '../../../../test/matchSlotFixtures';
import type { Match, Team, Tournament } from '../../../../types/tournament';
import type { SlotSource } from '../../../models/schemas/MatchSlotSchema';

type GroupGame = readonly [number, number, number, number];

/** Vier Teams je Gruppe; Spiele als [Heim, Gast, Tore, Tore] mit Index 0–3 = Rang in der Gruppe. */
export const PATTERNS = {
  // Alle 4 Punkte; Erster über die Tordifferenz (SC Mühle, Erster mit 4 Punkten)
  even: [[0, 1, 0, 0], [2, 3, 0, 0], [0, 2, 5, 0], [2, 1, 1, 0], [1, 3, 1, 0], [3, 0, 1, 0]] as GroupGame[],
  // Zweiter mit 7 Punkten (2 Siege, 1 Remis), Erster ebenfalls 7 mit besseren Toren (SV Süd)
  secondSeven: [[0, 1, 0, 0], [0, 2, 5, 0], [0, 3, 5, 0], [1, 2, 1, 0], [1, 3, 1, 0], [2, 3, 0, 0]] as GroupGame[],
  // Zweiter mit 6 Punkten (DJK Berg)
  secondSix: [[0, 1, 1, 0], [0, 2, 1, 0], [0, 3, 1, 0], [1, 2, 1, 0], [1, 3, 1, 0], [2, 3, 0, 0]] as GroupGame[],
  // Erster mit 5 Punkten (TuS Tal): 1 Sieg, 2 Remis
  firstFive: [[0, 1, 0, 0], [0, 2, 0, 0], [0, 3, 3, 0], [1, 2, 0, 0], [1, 3, 0, 0], [2, 3, 0, 0]] as GroupGame[],
  // Dritte Gruppe bei 3 Gruppen: Erster 7 Punkte, Zweiter 6 (DJK Berg), Dritter 5 (TuS Tal)
  sixAndFive: [[0, 1, 0, 1], [0, 2, 0, 0], [0, 3, 3, 0], [2, 1, 1, 0], [1, 3, 1, 0], [2, 3, 0, 0]] as GroupGame[],
};

interface Named { group: string; rank: number; name: string }

export function teamsFor(groups: readonly string[], named: readonly Named[]): Team[] {
  return groups.flatMap((group, g) => [1, 2, 3, 4].map((rank) => ({
    id: testUuid(g * 10 + rank),
    name: named.find((n) => n.group === group && n.rank === rank)?.name ?? `Team ${group}${String(rank)}`,
    group,
  })));
}

export const teamId = (groups: readonly string[], group: string, rank: number): string => testUuid(groups.indexOf(group) * 10 + rank);

export function groupGames(groups: readonly string[], patterns: readonly GroupGame[][]): Match[] {
  return groups.flatMap((group, g) => patterns[g].map(([home, away, a, b], i): Match => ({
    id: testUuid(500 + g * 10 + i), round: i + 1, field: g + 1, group, isFinal: false, phase: 'groupStage',
    ...vs(teamId(groups, group, home + 1), teamId(groups, group, away + 1)),
    matchStatus: 'finished', scoreA: a, scoreB: b, decidedBy: 'regular',
  })));
}

export const played = (match: Match, winner: 'A' | 'B'): Match =>
  ({ ...match, matchStatus: 'finished', scoreA: winner === 'A' ? 1 : 0, scoreB: winner === 'B' ? 1 : 0, decidedBy: 'regular' });

export function cup(teams: Team[], matches: Match[], groups: number): Tournament {
  return createMockTournament({ teams, numberOfTeams: teams.length, matches, groupSystem: 'groupsAndFinals', numberOfGroups: groups, finalsConfig: { preset: 'top-8' } });
}

export const LOSERS = ['SV Süd', 'DJK Berg', 'TuS Tal', 'SC Mühle'];
export const nameOf = (teams: readonly Team[], id: string): string => teams.find((t) => t.id === id)?.name ?? '';

/** 4 Gruppen zu 4, Finalrunde aus der Vorlage „8 Teams“, alle Spiele beendet. */
export function fourGroupCup(): Tournament {
  const groups = ['A', 'B', 'C', 'D'];
  // VF1 1A–2B, VF2 1C–2D, VF3 1B–2A, VF4 1D–2C: die vier Verlierer stehen in vier verschiedenen Viertelfinals
  const teams = teamsFor(groups, [
    { group: 'A', rank: 1, name: 'SC Mühle' }, { group: 'B', rank: 1, name: 'TuS Tal' },
    { group: 'C', rank: 2, name: 'SV Süd' }, { group: 'D', rank: 2, name: 'DJK Berg' },
  ]);
  const generated = generateFullSchedule(cup(teams, [], 4)).allMatches.filter((m) => m.phase !== 'groupStage');
  const winners = new Map<string, string>();
  const losers = new Map<string, string>();
  const resolve = (source: SlotSource | undefined): string => {
    if (source?.kind === 'groupRank') { return teamId(groups, source.group, source.rank); }
    if (source?.kind === 'matchResult') { return (source.role === 'winner' ? winners : losers).get(source.matchId) ?? ''; }
    return '';
  };
  const finals = generated.map((m, index): Match => {
    const [home, away] = [resolve(m.originA), resolve(m.originB)];
    const winner = LOSERS.includes(nameOf(teams, home)) ? 'B' : 'A';
    winners.set(m.id, winner === 'A' ? home : away);
    losers.set(m.id, winner === 'A' ? away : home);
    return played({
      id: m.id, round: 20 + index, field: m.field, isFinal: true, label: m.label, phase: m.phase,
      ...(m.finalType === undefined ? {} : { finalType: m.finalType }), ...vs(home, away),
    }, winner);
  });
  return cup(teams, [
    ...groupGames(groups, [PATTERNS.even, PATTERNS.firstFive, PATTERNS.secondSeven, PATTERNS.secondSix]), ...finals,
  ], 4);
}
