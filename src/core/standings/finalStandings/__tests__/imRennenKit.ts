/**
 * Testdaten zu @ET-088: „Hallencup Nord“ wie in @ET-012, Spiele der Finalrunde teils noch offen. Eine offene Seite ist ein
 * Platzhalter (Sieger/Verlierer eines Spiels bzw. Gruppenplatz), solange der Vorgänger nicht entschieden ist. Nur Testumgebung.
 */
import { resultOf, testUuid } from '../../../../test/matchSlotFixtures';
import { teamSlot } from '../../../models/matchSlot';
import type { GroupCompletion, Match, Tournament } from '../../../../types/tournament';
import { H, finale, hallencup, koMatch, platz3, semi1, semi2, type HKey, type KoGame, type KoResult } from './hallencupKit';

export type Side = HKey | Match['slotA'];

const slot = (side: Side): Match['slotA'] => (typeof side === 'string' ? teamSlot(H[side]) : side);

/** Angesetztes, noch nicht gespieltes Spiel der Finalrunde. */
export function openGame(game: KoGame, a: Side, b: Side, round = 14): Match {
  const match: Match = { ...koMatch(game, round), slotA: slot(a), slotB: slot(b), matchStatus: 'scheduled' };
  delete match.scoreA;
  delete match.scoreB;
  delete match.decidedBy;
  return match;
}

const NO_RESULT: KoResult = { score: [0, 0] };

export const openSemi1 = (a: Side = 'nord', b: Side = 'berg'): Match => openGame(semi1(NO_RESULT), a, b, 13);
export const openSemi2 = (a: Side = 'mitte', b: Side = 'sued'): Match => openGame(semi2(NO_RESULT), a, b, 14);
export const openPlatz3 = (a: Side = resultOf(testUuid(960), 'loser'), b: Side = resultOf(testUuid(961), 'loser')): Match =>
  openGame(platz3(NO_RESULT), a, b, 15);
export const openFinale = (a: Side = resultOf(testUuid(960), 'winner'), b: Side = resultOf(testUuid(961), 'winner')): Match =>
  openGame(finale(NO_RESULT), a, b, 16);

/** Hallencup Nord mit diesen Spielen der Finalrunde. */
export function cupWith(finals: readonly Match[]): Tournament {
  const base = hallencup({ ko: [] });
  return { ...base, matches: [...base.matches, ...finals] };
}

/** Beide Gruppen abgeschlossen (erst dann stehen die Halbfinals fest), Rangfolge wie die Tabellen des Records. */
const completed = (groupId: 'A' | 'B', keys: readonly HKey[]): GroupCompletion =>
  ({ groupId, ranking: keys.map((key) => H[key]), openRanks: [], stale: false, completedAt: '2026-11-28T11:00:00Z' });
const GROUPS_COMPLETED = [completed('A', ['nord', 'sued', 'west', 'ost']), completed('B', ['mitte', 'berg', 'ufer', 'tal'])];

/** @ET-088: Halbfinale 1 Nord – Berg gespielt, Halbfinale 2 Mitte – Süd offen, Finale im Plan. */
export function firstSemiPlayed(result: KoResult = { score: [2, 1] }, withThirdPlace = false): Tournament {
  const cup = cupWith([
    koMatch(semi1(result), 13),
    openSemi2(),
    ...(withThirdPlace ? [openPlatz3('berg')] : []),
    openFinale('nord'),
  ]);
  return { ...cup, groupCompletions: GROUPS_COMPLETED };
}
