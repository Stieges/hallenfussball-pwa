/**
 * Testdaten zu @ET-088: „Hallencup Nord“ wie in @ET-012, Spiele der Finalrunde teils noch offen. Eine offene Seite ist ein
 * Platzhalter (Sieger/Verlierer eines Spiels bzw. Gruppenplatz), solange der Vorgänger nicht entschieden ist. Nur Testumgebung.
 */
import { groupRank, resultOf, testUuid } from '../../../../test/matchSlotFixtures';
import { applyCompleteGroup } from '../../../repositories/localGroupCompletion';
import { planCompletion } from '../../../services/groupCompletionPlan';
import { teamSlot } from '../../../models/matchSlot';
import type { GroupCompletion, Match, Tournament } from '../../../../types/tournament';
import { H, finale, hallencup, koMatch, platz3, platz5, platz7, semi1, semi2, type HKey, type KoGame, type KoResult } from './hallencupKit';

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

/**
 * @ET-089: Spielplan der Finalrunde mit Gruppenplätzen als Platzhalter („Alle Plätze“ bzw. nur Halbfinals und Finale);
 * in Gruppe B ist SG Mitte – TuS Tal noch offen, keine Gruppe ist abgeschlossen.
 */
export function groupBRunning(allPlaces: boolean): Tournament {
  const cup = cupWith([
    openSemi1(groupRank('A', 1), groupRank('B', 2)),
    openSemi2(groupRank('B', 1), groupRank('A', 2)),
    ...(allPlaces ? [
      openPlatz3(),
      openGame(platz5(NO_RESULT), groupRank('A', 3), groupRank('B', 3), 17),
      openGame(platz7(NO_RESULT), groupRank('A', 4), groupRank('B', 4), 18),
    ] : []),
    openFinale(),
  ]);
  return {
    ...cup,
    matches: cup.matches.map((m) => (m.id === 'gB3' ? { ...m, matchStatus: 'scheduled' as const, scoreA: undefined, scoreB: undefined } : m)),
  };
}

/** „Gruppe abschließen“ mit den Funktionen der App: trägt den Abschluss ein und besetzt die Finalrunde. */
export function closeGroup(t: Tournament, groupId: 'A' | 'B'): Tournament {
  const plan = planCompletion(t, groupId);
  if (plan.code !== 'READY') {
    throw new Error(`Testlage: Gruppe ${groupId} nicht bereit (${plan.code})`);
  }
  const closed = applyCompleteGroup(plan.preview, plan.request).tournament;
  if (closed === undefined) {
    throw new Error('Testlage: Abschluss ohne Änderung');
  }
  return closed;
}
