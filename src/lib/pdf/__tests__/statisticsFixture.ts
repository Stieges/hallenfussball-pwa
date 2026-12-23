/**
 * Fixture des Statistik-Berichts (Plan PDFKit-Umstieg, Task 16/17; @ET-053, @ET-054): acht Teams, darunter FC Nord (eine Gelbe Karte und
 * eine Zeitstrafe = 4 Punkte), SG Mitte (eine Rote Karte = 5 Punkte) und SV Süd (keine Strafe = 0 Punkte), dazu Torschützen. Reine Testdaten.
 */
import type { Match, RuntimeMatchEvent, Team, Tournament } from '../../../types/tournament';
import { hallencupTournament } from './pdfFixture';
import { looseVs } from '../../../test/matchSlotFixtures';
import { testUuid } from '../../../test/testIds';

export const STAT_IDS = {
  nord: testUuid(201), sued: testUuid(202), berg: testUuid(203), tal: testUuid(204), west: testUuid(205), ost: testUuid(206), mitte: testUuid(207), hof: testUuid(208),
} as const;

export const STAT_TEAMS: Team[] = [
  { id: STAT_IDS.nord, name: 'FC Nord', group: 'A' },
  { id: STAT_IDS.sued, name: 'SV Süd', group: 'A' },
  { id: STAT_IDS.berg, name: 'DJK Berg', group: 'A' },
  { id: STAT_IDS.tal, name: 'TuS Tal', group: 'A' },
  { id: STAT_IDS.west, name: 'TSV West', group: 'B' },
  { id: STAT_IDS.ost, name: 'SC Ost', group: 'B' },
  { id: STAT_IDS.mitte, name: 'SG Mitte', group: 'B' },
  { id: STAT_IDS.hof, name: 'SV Hof', group: 'B' },
];

let counter = 0;
const event = (type: RuntimeMatchEvent['type'], payload: RuntimeMatchEvent['payload']): RuntimeMatchEvent => {
  counter += 1;
  return { id: `ev-${counter}`, matchId: 'm-stat', timestampSeconds: counter * 10, type, payload, scoreAfter: { home: 0, away: 0 } };
};

export const goal = (teamId: string, playerNumber: number, assists: number[] = []): RuntimeMatchEvent => event('GOAL', { teamId, playerNumber, assists });
export const yellow = (teamId: string, playerNumber?: number): RuntimeMatchEvent => event('YELLOW_CARD', { teamId, ...(playerNumber === undefined ? {} : { playerNumber }) });
export const yellowRed = (teamId: string, playerNumber?: number): RuntimeMatchEvent => event('RED_CARD', { teamId, cardType: 'YELLOW_RED', ...(playerNumber === undefined ? {} : { playerNumber }) });
export const red = (teamId: string, playerNumber?: number): RuntimeMatchEvent => event('RED_CARD', { teamId, ...(playerNumber === undefined ? {} : { playerNumber }) });
export const timePenalty = (teamId: string, playerNumber?: number): RuntimeMatchEvent => event('TIME_PENALTY', { teamId, ...(playerNumber === undefined ? {} : { playerNumber }) });

/** Turnier mit den Ereignissen in einem Spiel (FC Nord gegen SG Mitte). Ohne Angabe: Gelb und Zeitstrafe für FC Nord, Rot für SG Mitte, drei Torschützen. */
export function statisticsTournament(events?: RuntimeMatchEvent[], overrides: Partial<Tournament> = {}): Tournament {
  const list = events ?? [
    goal(STAT_IDS.nord, 9, [7]), goal(STAT_IDS.nord, 9), goal(STAT_IDS.mitte, 4), goal(STAT_IDS.nord, 7, [9]),
    yellow(STAT_IDS.nord, 5), timePenalty(STAT_IDS.nord, 6), red(STAT_IDS.mitte, 3),
  ];
  const match: Match = { id: 'm-stat', round: 1, field: 1, ...looseVs(STAT_IDS.nord, STAT_IDS.mitte), events: list };
  return hallencupTournament({ title: 'Hallencup Nord', teams: STAT_TEAMS, matches: [match], ...overrides });
}

/**
 * Ein gewertetes 0:0 der ersten beiden Teams: füllt die Fair-Play-Tabelle (@DR-067), alle Teams bleiben bei 0 Punkten.
 */
export const gewertetesSpiel = ([a, b]: readonly Team[]): Match[] => [
  { id: 'm-gewertet', round: 1, field: 1, ...looseVs(a.id, b.id), scoreA: 0, scoreB: 0, matchStatus: 'finished' },
];
