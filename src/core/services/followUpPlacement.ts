/**
 * Besetzen der ersten K.-o.-Runde mit der Rangfolge einer abgeschlossenen Gruppe – rein, ohne React.
 *
 * `planGroupSides` ist die EINE Rechnung am Gerät (Gast, `LocalStorageRepository` über `placeFollowUps`, und die Vorschau
 * `completionEffect`). Am Server rechnet der Zwilling `match_engine.plan_group_sides` (Migration `20261226_001`) dasselbe;
 * beide laufen gegen `__tests__/fixtures/nachruecken.json`.
 *
 * Regel (Plan Finalrunde § 3.11; @TM-016, @TM-071, @TM-099, @TM-145, @TM-217 bis @TM-221), in zwei Durchgängen – erst die
 * Hauptspiele, dann die Platzierungsspiele (Platz 3, 5, 7):
 * 1. Fest ist jede Seite, deren Spiel angepfiffen oder beendet ist oder die von Hand besetzt wurde: nie ändern; weicht sie
 *    von der Herkunft ab, gibt es einen Hinweis.
 * 2. Jede andere Seite mit Herkunft aus dieser Gruppe bekommt das Team ihres Platzes; offener Platz → Seite offen.
 * 3. Ausnahme: das Team ist schon vergeben (im ersten Durchgang: feste Seite eines Hauptspiels oder in diesem Durchgang
 *    vergeben; im zweiten: jede Seite eines Hauptspiels oder feste Seite eines Platzierungsspiels). Dann rückt das
 *    bestplatzierte freie Team nach, mit Hinweis; ist dessen Platz offen oder gibt es keines, bleibt die Seite leer.
 * 4. Je Seite höchstens ein offener Hinweis: `notice` ist der, der gelten soll (`null` = keiner).
 */
import type { Match, Tournament } from '../../types/tournament';
import { pendingSlot, resolveSlot, slotSource, slotTeamId } from '../models/matchSlot';
import type { MatchSlot, SlotSource } from '../models/schemas/MatchSlotSchema';

export type FollowUpResult = 'assigned' | 'reassigned' | 'released';

export interface FollowUpPlacement {
  tournament: Tournament;
  changed: Array<{ matchId: string; side: 'A' | 'B'; result: FollowUpResult }>;
}

/** Eine Spielseite, so wie die Rechnung sie braucht (gleiche Form wie `p_sides` am Server). */
export interface SideState {
  matchId: string;
  side: 'A' | 'B';
  isFinal: boolean;
  finalType?: string;
  status?: string;
  team: string | null;
  /** Von Hand besetzt: Team ohne Herkunft an der Seite selbst. */
  hand: boolean;
  /** Herkunft des Platzes (`originA/B`, ersatzweise die Herkunft an der Seite). */
  source: { kind: string; group?: string; rank?: number } | null;
}

export type FollowUpNoticeKind = 'manual_kept' | 'started_follow_up' | 'released';

export interface PlannedSide {
  matchId: string;
  side: 'A' | 'B';
  /** Team, das nach dem Abschluss dort steht (`null` = offen). */
  team: string | null;
  /** Der Hinweis, der an dieser Seite offen sein soll. `origin` = Team des Platzes, `current` = was dort steht bzw. stand. */
  notice: { kind: FollowUpNoticeKind; origin: string | null; current: string | null } | null;
  /** Die Seite war schon offen und bleibt es: ein offener Hinweis „Platz wieder offen“ bleibt stehen. */
  keepReleased: boolean;
}

const NOT_STARTED: ReadonlySet<string> = new Set(['scheduled', 'waiting']);
const PLACEMENT: ReadonlySet<string> = new Set(['thirdPlace', 'fifthSixth', 'seventhEighth']);

const isStarted = (s: SideState): boolean => !NOT_STARTED.has(s.status ?? 'scheduled');
const isFixed = (s: SideState): boolean => isStarted(s) || (s.team !== null && s.hand);
const isPlacementGame = (s: SideState): boolean => PLACEMENT.has(s.finalType ?? '');
const keyOf = (s: Pick<SideState, 'matchId' | 'side'>): string => `${s.matchId}:${s.side}`;
const byRank = (x: SideState, y: SideState): number =>
  (x.source?.rank ?? 0) - (y.source?.rank ?? 0) || (keyOf(x) < keyOf(y) ? -1 : keyOf(x) > keyOf(y) ? 1 : 0);

/** Plant jede Seite mit Herkunft aus `groupId`; Reihenfolge der Antwort = Spiel, Seite. */
export function planGroupSides(
  sides: readonly SideState[],
  groupId: string,
  ranking: readonly string[],
  openRanks: readonly number[] = [],
): PlannedSide[] {
  const ofGroup = (s: SideState): boolean => s.source?.kind === 'groupRank' && s.source.group === groupId;
  // Erste K.-o.-Runde: Finalspiele, deren Herkunft auf keiner Seite ein Spielergebnis ist.
  const later = new Set(sides.filter((s) => s.source?.kind === 'matchResult').map((s) => s.matchId));
  const considered = sides.filter((s) => (s.isFinal && !later.has(s.matchId)) || ofGroup(s));
  const planned = new Map<string, PlannedSide>();
  const rankTeam = (rank: number): string | null => (openRanks.includes(rank) ? null : ranking[rank - 1] ?? null);
  const teamAfter = (s: SideState): string | null => {
    const plan = planned.get(keyOf(s));
    return plan === undefined ? s.team : plan.team;
  };
  const put = (s: SideState, team: string | null, notice: PlannedSide['notice'], keepReleased = false): void => {
    planned.set(keyOf(s), { matchId: s.matchId, side: s.side, team, notice, keepReleased });
  };
  /** Seite leeren bzw. leer lassen, weil ein Platz offen ist. */
  const release = (s: SideState): void => {
    put(s, null, s.team === null ? null : { kind: 'released', origin: null, current: s.team }, s.team === null);
  };

  for (const placement of [false, true]) {
    const taken = new Set<string>();
    for (const s of considered) {
      const counts = placement ? !isPlacementGame(s) || isFixed(s) : !isPlacementGame(s) && isFixed(s);
      const team = teamAfter(s);
      if (counts && team !== null) {
        taken.add(team);
      }
    }
    const open: SideState[] = [];
    for (const s of considered.filter((c) => ofGroup(c) && isPlacementGame(c) === placement).sort(byRank)) {
      if (!isFixed(s)) {
        open.push(s);
        continue;
      }
      const desired = rankTeam(s.source?.rank ?? 0);
      const hand = s.team !== null && s.hand;
      put(s, s.team, desired === s.team ? null : { kind: hand ? 'manual_kept' : 'started_follow_up', origin: desired, current: s.team });
    }
    const gaps: Array<{ s: SideState; desired: string }> = [];
    for (const s of open) {
      const desired = rankTeam(s.source?.rank ?? 0);
      if (desired === null) {
        release(s);
      } else if (taken.has(desired)) {
        gaps.push({ s, desired });
      } else {
        taken.add(desired);
        put(s, desired, null);
      }
    }
    for (const { s, desired } of gaps) {
      const next = ranking.findIndex((team) => !taken.has(team));
      const team = next < 0 ? null : ranking[next];
      if (team !== null && openRanks.includes(next + 1)) {
        release(s);
        continue;
      }
      if (team !== null) {
        taken.add(team);
      }
      put(s, team, { kind: 'started_follow_up', origin: desired, current: team });
    }
  }
  return [...planned.values()].sort((x, y) => (keyOf(x) < keyOf(y) ? -1 : keyOf(x) > keyOf(y) ? 1 : 0));
}

const slotOf = (match: Match, side: 'A' | 'B'): MatchSlot => (side === 'A' ? match.slotA : match.slotB);

/** Herkunft des Platzes: gespeichert am Spiel (`originA/B`), sonst die Herkunft an der Seite. */
function placeSource(match: Match, side: 'A' | 'B'): SlotSource | undefined {
  return (side === 'A' ? match.originA : match.originB) ?? slotSource(slotOf(match, side));
}

function sideStates(matches: readonly Match[]): SideState[] {
  return matches.filter((m) => m.isFinal === true).flatMap((m) => (['A', 'B'] as const).map((side) => {
    const slot = slotOf(m, side);
    return {
      matchId: m.id,
      side,
      isFinal: true,
      finalType: m.finalType,
      status: m.matchStatus,
      team: slotTeamId(slot) ?? null,
      hand: slot.kind === 'team' && slot.resolvedFrom === undefined,
      source: placeSource(m, side) ?? null,
    };
  }));
}

/** Plan je Seite der Gruppe für die Spiele eines Turniers. */
export function planMatchSides(
  matches: readonly Match[],
  groupId: string,
  ranking: readonly string[],
  openRanks: readonly number[] = [],
): PlannedSide[] {
  return planGroupSides(sideStates(matches), groupId, ranking, openRanks);
}

export function placeFollowUps(
  tournament: Tournament,
  groupId: string,
  ranking: readonly string[],
  openRanks: readonly number[] = [],
): FollowUpPlacement {
  const changed: FollowUpPlacement['changed'] = [];
  const plan = new Map(planMatchSides(tournament.matches, groupId, ranking, openRanks).map((p) => [keyOf(p), p]));
  const place = (match: Match, side: 'A' | 'B'): MatchSlot => {
    const slot = slotOf(match, side);
    const planned = plan.get(keyOf({ matchId: match.id, side }));
    const source = placeSource(match, side);
    const current = slotTeamId(slot) ?? null;
    if (planned === undefined || source === undefined || planned.team === current) {
      return slot;
    }
    if (planned.team === null) {
      changed.push({ matchId: match.id, side, result: 'released' });
      return pendingSlot(source);
    }
    changed.push({ matchId: match.id, side, result: current === null ? 'assigned' : 'reassigned' });
    return resolveSlot(source, planned.team);
  };
  const matches = tournament.matches.map((match) => {
    if (match.isFinal !== true) {
      return match;
    }
    const slotA = place(match, 'A');
    const slotB = place(match, 'B');
    return slotA === match.slotA && slotB === match.slotB ? match : { ...match, slotA, slotB };
  });
  return { tournament: changed.length === 0 ? tournament : { ...tournament, matches }, changed };
}
