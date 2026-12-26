/**
 * @TM-199 (Record Turniermodi): Die Verlierer der Viertelfinals stehen ohne Platzierungsspiel auf den Plätzen 5 bis 8
 * nach Wertung je Spiel (3/1/0), auch wenn einer von ihnen Gruppenerster war. `:teil`: 3 Gruppen gibt es bis B1.5 nur als
 * gespeicherte Spiele, 4 Gruppen kommen aus der neuen Vorlage (Schalter an).
 */
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../../generators/finalsSwitches', () => ({
  FINALS_NEW_TEMPLATES_ENABLED: true, FINALS_ALLOCATION_ENABLED: false, FINALS_ROUND_OF_16_ENABLED: false,
}));

import { generateFullSchedule } from '../../../generators';
import { computeFinalStandings } from '..';
import { createMockTournament } from '../../../../test/factories';
import { testUuid, vs } from '../../../../test/matchSlotFixtures';
import type { Match, Team, Tournament } from '../../../../types/tournament';
import type { SlotSource } from '../../../models/schemas/MatchSlotSchema';

type GroupGame = readonly [number, number, number, number];

/** Vier Teams je Gruppe; Spiele als [Heim, Gast, Tore, Tore] mit Index 0–3 = Rang in der Gruppe. */
const PATTERNS = {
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

function teamsFor(groups: readonly string[], named: readonly Named[]): Team[] {
  return groups.flatMap((group, g) => [1, 2, 3, 4].map((rank) => ({
    id: testUuid(g * 10 + rank),
    name: named.find((n) => n.group === group && n.rank === rank)?.name ?? `Team ${group}${String(rank)}`,
    group,
  })));
}

const teamId = (groups: readonly string[], group: string, rank: number): string => testUuid(groups.indexOf(group) * 10 + rank);

function groupGames(groups: readonly string[], patterns: readonly GroupGame[][]): Match[] {
  return groups.flatMap((group, g) => patterns[g].map(([home, away, a, b], i): Match => ({
    id: testUuid(500 + g * 10 + i), round: i + 1, field: g + 1, group, isFinal: false, phase: 'groupStage',
    ...vs(teamId(groups, group, home + 1), teamId(groups, group, away + 1)),
    matchStatus: 'finished', scoreA: a, scoreB: b, decidedBy: 'regular',
  })));
}

const played = (match: Match, winner: 'A' | 'B'): Match =>
  ({ ...match, matchStatus: 'finished', scoreA: winner === 'A' ? 1 : 0, scoreB: winner === 'B' ? 1 : 0, decidedBy: 'regular' });

function cup(teams: Team[], matches: Match[], groups: number): Tournament {
  return createMockTournament({ teams, numberOfTeams: teams.length, matches, groupSystem: 'groupsAndFinals', numberOfGroups: groups, finalsConfig: { preset: 'top-8' } });
}

const places5to8 = (t: Tournament): string[] =>
  computeFinalStandings(t).ranking.filter((r) => r.place >= 5 && r.place <= 8).map((r) => `${String(r.place)}. ${r.teamName}`);

const EXPECTED = ['5. SV Süd', '6. DJK Berg', '7. TuS Tal', '8. SC Mühle'];
const LOSERS = ['SV Süd', 'DJK Berg', 'TuS Tal', 'SC Mühle'];
const nameOf = (teams: readonly Team[], id: string): string => teams.find((t) => t.id === id)?.name ?? '';
const noPlacementGames = (t: Tournament): boolean => t.matches.every((m) => m.finalType !== 'fifthSixth' && m.finalType !== 'seventhEighth');

describe('@TM-199:teil Verlierer der Viertelfinals auf den Plätzen 5 bis 8 nach Wertung je Spiel', () => {
  it('@TM-199:teil 3 Gruppen (gespeicherte Spiele)', () => {
    const groups = ['A', 'B', 'C'];
    const teams = teamsFor(groups, [
      { group: 'A', rank: 1, name: 'SC Mühle' }, { group: 'B', rank: 2, name: 'SV Süd' },
      { group: 'C', rank: 2, name: 'DJK Berg' }, { group: 'C', rank: 3, name: 'TuS Tal' },
    ]);
    const team = (group: string, rank: number): string => teamId(groups, group, rank);
    const ko = (id: number, label: string, home: string, away: string, phase: string, finalType?: Match['finalType']): Match => played({
      id: testUuid(700 + id), round: 20 + id, field: 1, isFinal: true, label, phase,
      ...(finalType === undefined ? {} : { finalType }), ...vs(home, away),
    }, nameOf(teams, home) !== '' && LOSERS.includes(nameOf(teams, home)) ? 'B' : 'A');
    const matches = [
      ...groupGames(groups, [PATTERNS.even, PATTERNS.secondSeven, PATTERNS.sixAndFive]),
      ko(1, 'Viertelfinale 1', team('A', 1), team('C', 1), 'quarterfinal'),
      ko(2, 'Viertelfinale 2', team('B', 1), team('C', 2), 'quarterfinal'),
      ko(3, 'Viertelfinale 3', team('A', 2), team('B', 2), 'quarterfinal'),
      ko(4, 'Viertelfinale 4', team('A', 3), team('C', 3), 'quarterfinal'),
      ko(5, '1. Halbfinale', team('C', 1), team('B', 1), 'semifinal'),
      ko(6, '2. Halbfinale', team('A', 2), team('A', 3), 'semifinal'),
      ko(7, 'Spiel um Platz 3', team('B', 1), team('A', 3), 'final', 'thirdPlace'),
      ko(8, 'Finale', team('C', 1), team('A', 2), 'final', 'final'),
    ];
    // Verlierer der Viertelfinals sind genau die vier genannten Teams
    const losers = matches.filter((m) => m.phase === 'quarterfinal').map((m) => {
      const side = (m.scoreA ?? 0) > (m.scoreB ?? 0) ? m.slotB : m.slotA;
      return side?.kind === 'team' ? nameOf(teams, side.teamId) : '';
    });
    expect([...losers].sort()).toEqual([...LOSERS].sort());
    const t = cup(teams, matches, 3);

    expect(places5to8(t)).toEqual(EXPECTED);
    expect(noPlacementGames(t)).toBe(true);
  });

  it('@TM-199:teil 4 Gruppen (Finalrunde aus der Vorlage)', () => {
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
    const t = cup(teams, [
      ...groupGames(groups, [PATTERNS.even, PATTERNS.firstFive, PATTERNS.secondSeven, PATTERNS.secondSix]), ...finals,
    ], 4);
    const quarterLosers = finals.filter((m) => m.phase === 'quarterfinal').map((m) => nameOf(teams, losers.get(m.id) ?? ''));

    expect([...quarterLosers].sort()).toEqual([...LOSERS].sort());
    expect(places5to8(t)).toEqual(EXPECTED);
    expect(noPlacementGames(t)).toBe(true);
  });
});
