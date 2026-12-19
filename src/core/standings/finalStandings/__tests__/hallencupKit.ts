/**
 * Test-Hilfen Endstand mit Finalrunde (Bündel B5, Record `2026-10-01_endstand-und-torschuetzen`, Beispielturnier
 * „Hallencup Nord“): Gruppen A und B mit den Tabellen des Records, Halbfinals, Finale, Spiel um Platz 3 und weitere
 * Platzierungsspiele als frei gesetzte Spiele. Nur Testumgebung.
 *
 * Gruppe A: Nord 7 Pkt (6:2), Süd 6 (5:3), West 4 (5:4), Ost 0 (1:8). Gruppe B: Mitte 9 (8:1), Berg 6 (5:4), Ufer 3 (3:6),
 * Tal 0 (2:7). Wertungsreihenfolge des Records: Punkte, direkter Vergleich, Tordifferenz, erzielte Tore.
 */
import type { Match, Team, Tournament } from '../../../../types/tournament';
import { createMockPlacementLogic, createMockTournament } from '../../../../test/factories';
import { testUuid, vs } from '../../../../test/matchSlotFixtures';

export const H = {
  nord: testUuid(940), sued: testUuid(941), west: testUuid(942), ost: testUuid(943),
  mitte: testUuid(944), berg: testUuid(945), ufer: testUuid(946), tal: testUuid(947),
} as const;
export type HKey = keyof typeof H;

export const NAMES: Record<HKey, string> = {
  nord: 'FC Nord', sued: 'SV Süd', west: 'TSV West', ost: 'SC Ost',
  mitte: 'SG Mitte', berg: 'DJK Berg', ufer: 'VfB Ufer', tal: 'TuS Tal',
};

const GROUP_OF: Record<HKey, 'A' | 'B'> = {
  nord: 'A', sued: 'A', west: 'A', ost: 'A', mitte: 'B', berg: 'B', ufer: 'B', tal: 'B',
};

export const TEAMS: Team[] = (Object.keys(H) as HKey[]).map((key) => ({ id: H[key], name: NAMES[key], group: GROUP_OF[key] }));

/** Gruppenspiel „x gegen y“ mit Ergebnis (Heim zuerst). */
export type GroupResult = readonly [HKey, HKey, number, number];

/** Gruppe A des Records (Tabelle oben). */
export const GROUP_A: readonly GroupResult[] = [
  ['nord', 'west', 1, 1], ['nord', 'sued', 2, 1], ['nord', 'ost', 3, 0],
  ['sued', 'west', 2, 1], ['sued', 'ost', 2, 0], ['west', 'ost', 3, 1],
];
/** Gruppe B des Records (Tabelle oben). */
export const GROUP_B: readonly GroupResult[] = [
  ['mitte', 'berg', 2, 1], ['mitte', 'ufer', 3, 0], ['mitte', 'tal', 3, 0],
  ['berg', 'ufer', 2, 1], ['berg', 'tal', 2, 1], ['ufer', 'tal', 2, 1],
];

export interface KoResult {
  score: readonly [number, number];
  overtime?: readonly [number, number];
  penalty?: readonly [number, number];
  forfeit?: 'A' | 'B';
}

/** Entscheidungsart eines K.-o.-Spiels aus dem Verlauf. */
function decidedByOf(result: KoResult): Match['decidedBy'] {
  if (result.forfeit !== undefined) { return 'forfeit'; }
  if (result.penalty !== undefined) { return 'penalty'; }
  return result.overtime === undefined ? 'regular' : 'overtime';
}

export interface KoGame {
  id: string;
  home: HKey;
  away: HKey;
  result: KoResult;
  finalType?: Match['finalType'];
  phase?: string;
  label?: string;
}

/** Beendetes Spiel der Finalrunde. */
export function koMatch(game: KoGame, round: number): Match {
  const { result } = game;
  return {
    id: game.id, round, field: 1, ...vs(H[game.home], H[game.away]), isFinal: true,
    ...(game.finalType === undefined ? {} : { finalType: game.finalType }),
    ...(game.phase === undefined ? {} : { phase: game.phase }),
    ...(game.label === undefined ? {} : { label: game.label }),
    matchStatus: 'finished', scoreA: result.score[0], scoreB: result.score[1],
    ...(result.overtime === undefined ? {} : { overtimeScoreA: result.overtime[0], overtimeScoreB: result.overtime[1] }),
    ...(result.penalty === undefined ? {} : { penaltyScoreA: result.penalty[0], penaltyScoreB: result.penalty[1] }),
    ...(result.forfeit === undefined ? {} : { forfeitAbsent: result.forfeit }),
    decidedBy: decidedByOf(result),
  };
}

export function groupMatches(results: readonly GroupResult[], group: 'A' | 'B', first = 1): Match[] {
  return results.map(([x, y, sa, sb], i) => ({
    id: `g${group}${String(i + 1)}`, round: first + i, field: 1, ...vs(H[x], H[y]), group,
    matchStatus: 'finished' as const, scoreA: sa, scoreB: sb,
  }));
}

/** Halbfinale 1 (Nord – Berg), Halbfinale 2 (Mitte – Süd): Erster A gegen Zweiter B und umgekehrt. */
export const semi1 = (result: KoResult, home: HKey = 'nord', away: HKey = 'berg'): KoGame =>
  ({ id: 'hf1', home, away, result, phase: 'semifinal', label: '1. Halbfinale' });
export const semi2 = (result: KoResult, home: HKey = 'mitte', away: HKey = 'sued'): KoGame =>
  ({ id: 'hf2', home, away, result, phase: 'semifinal', label: '2. Halbfinale' });
export const finale = (result: KoResult, home: HKey = 'nord', away: HKey = 'mitte'): KoGame =>
  ({ id: 'finale', home, away, result, finalType: 'final', label: 'Finale' });
export const platz3 = (result: KoResult, home: HKey = 'berg', away: HKey = 'sued'): KoGame =>
  ({ id: 'platz3', home, away, result, finalType: 'thirdPlace', label: 'Spiel um Platz 3' });
export const platz5 = (result: KoResult, home: HKey = 'west', away: HKey = 'ufer'): KoGame =>
  ({ id: 'platz5', home, away, result, finalType: 'fifthSixth', label: 'Spiel um Platz 5' });
export const platz7 = (result: KoResult, home: HKey = 'ost', away: HKey = 'tal'): KoGame =>
  ({ id: 'platz7', home, away, result, finalType: 'seventhEighth', label: 'Spiel um Platz 7' });

export interface CupParts {
  groupA?: readonly GroupResult[];
  groupB?: readonly GroupResult[];
  ko: readonly KoGame[];
  teams?: Team[];
}

/** Hallencup Nord, Gruppen + Finalrunde, Wertungsreihenfolge des Records; K.-o.-Spiele nach Liste. */
export function hallencup(parts: CupParts): Tournament {
  const matches = [
    ...groupMatches(parts.groupA ?? GROUP_A, 'A'),
    ...groupMatches(parts.groupB ?? GROUP_B, 'B', 7),
    ...parts.ko.map((game, i) => koMatch(game, 13 + i)),
  ];
  const placementLogic = createMockPlacementLogic();
  const byId = (id: string) => placementLogic.find((c) => c.id === id);
  const ordered = ['points', 'directComparison', 'goalDifference', 'goalsFor']
    .flatMap((id) => { const c = byId(id); return c === undefined ? [] : [c]; });
  return createMockTournament({
    teams: parts.teams ?? TEAMS, matches, groupSystem: 'groupsAndFinals', numberOfGroups: 2, placementLogic: ordered,
  });
}

/** Die Halbfinals und das Finale des Records (Nord, Mitte im Finale). */
export const RECORD_KO: readonly KoGame[] = [
  semi1({ score: [2, 1] }),
  semi2({ score: [3, 0] }),
  platz3({ score: [2, 0] }),
  finale({ score: [1, 1], overtime: [0, 0], penalty: [4, 3] }),
];
