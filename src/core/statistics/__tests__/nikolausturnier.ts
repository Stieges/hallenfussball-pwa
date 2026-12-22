/**
 * Testdaten „Nikolausturnier“ (@DR-065, @DR-066): 8 Teams, 24 beendete Spiele, 71 Tore, 9 Karten (6 Gelb, 2 Gelb-Rot,
 * 1 Rot) und eine Zeitstrafe, höchster Sieg 6:0 von FC Nord gegen SV Süd, ein Halbfinale 1:1 mit Strafstoßschießen 4:3.
 * Erfundene Vereinsnamen.
 */
import type { Match, RuntimeMatchEvent, Team, Tournament } from '../../../types/tournament';
import { createMockTournament } from '../../../test/factories';
import { looseVs } from '../../../test/matchSlotFixtures';
import { testUuid } from '../../../test/testIds';

export const NIKO = {
  nord: testUuid(301), sued: testUuid(302), berg: testUuid(303), tal: testUuid(304),
  west: testUuid(305), ost: testUuid(306), mitte: testUuid(307), hof: testUuid(308),
} as const;

export const NIKO_TEAMS: Team[] = [
  { id: NIKO.nord, name: 'FC Nord' }, { id: NIKO.sued, name: 'SV Süd' }, { id: NIKO.berg, name: 'DJK Berg' },
  { id: NIKO.tal, name: 'TuS Tal' }, { id: NIKO.west, name: 'TSV West' }, { id: NIKO.ost, name: 'TSV Ost' },
  { id: NIKO.mitte, name: 'SG Mitte' }, { id: NIKO.hof, name: 'SV Hof' },
];

let seq = 0;
export function nikoEvent(type: RuntimeMatchEvent['type'], payload: RuntimeMatchEvent['payload']): RuntimeMatchEvent {
  seq += 1;
  return { id: `niko-${seq}`, matchId: 'niko', timestampSeconds: seq, type, payload, scoreAfter: { home: 0, away: 0 } };
}

export function nikoMatch(number: number, a: string, b: string, scoreA: number, scoreB: number, extra: Partial<Match> = {}): Match {
  return { id: `niko-m${number}`, matchNumber: number, round: number, field: 1, ...looseVs(a, b), scoreA, scoreB, matchStatus: 'finished', ...extra };
}

export function nikoMatches(): Match[] {
  const order = [NIKO.berg, NIKO.tal, NIKO.west, NIKO.ost, NIKO.mitte, NIKO.hof, NIKO.nord, NIKO.sued];
  const pair = (i: number): [string, string] => [order[i % 8], order[(i + 3) % 8]];
  const cards: RuntimeMatchEvent[] = [
    nikoEvent('YELLOW_CARD', { teamId: NIKO.berg, playerNumber: 2 }), nikoEvent('YELLOW_CARD', { teamId: NIKO.berg, playerNumber: 3 }),
    nikoEvent('YELLOW_CARD', { teamId: NIKO.tal, playerNumber: 4 }), nikoEvent('YELLOW_CARD', { teamId: NIKO.west, playerNumber: 5 }),
    nikoEvent('YELLOW_CARD', { teamId: NIKO.ost, playerNumber: 6 }), nikoEvent('YELLOW_CARD', { teamId: NIKO.mitte, playerNumber: 8 }),
    nikoEvent('RED_CARD', { teamId: NIKO.hof, playerNumber: 2, cardType: 'YELLOW_RED' }),
    nikoEvent('RED_CARD', { teamId: NIKO.tal, playerNumber: 9, cardType: 'YELLOW_RED' }),
    nikoEvent('RED_CARD', { teamId: NIKO.mitte, playerNumber: 3 }),
    nikoEvent('TIME_PENALTY', { teamId: NIKO.west, playerNumber: 7 }),
  ];
  const goals: RuntimeMatchEvent[] = [9, 9, 9, 9, 7, 7].map(number => nikoEvent('GOAL', { teamId: NIKO.nord, playerNumber: number }));
  const matches: Match[] = [
    nikoMatch(1, NIKO.nord, NIKO.sued, 6, 0, { events: goals }),
    nikoMatch(2, NIKO.berg, NIKO.west, 5, 4, { events: cards }),
  ];
  for (let i = 0; i < 12; i++) { matches.push(nikoMatch(3 + i, ...pair(i), 2, 1)); }
  for (let i = 0; i < 9; i++) { matches.push(nikoMatch(15 + i, ...pair(i + 2), 1, 1)); }
  matches.push(nikoMatch(24, NIKO.nord, NIKO.mitte, 1, 1, {
    phase: 'semifinal', isFinal: true, decidedBy: 'penalty', penaltyScoreA: 4, penaltyScoreB: 3,
  }));
  return matches;
}

export function nikolausturnier(overrides: Partial<Tournament> = {}): Tournament {
  return createMockTournament({ id: 'tour-nikolaus', title: 'Nikolausturnier', teams: NIKO_TEAMS, matches: nikoMatches(), ...overrides });
}

export const NIKO_PLACEMENT = ['FC Nord', 'SG Mitte', 'DJK Berg', 'TuS Tal', 'TSV West', 'TSV Ost', 'SV Hof', 'SV Süd']
  .map((teamName, index) => ({ place: index + 1, teamName }));
