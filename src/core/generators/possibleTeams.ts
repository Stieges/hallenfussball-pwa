/**
 * @W3-054: Welche Teams können in einem Spiel spielen? Besetzte Seiten nennen ihr Team, offene alle, die nach ihrer
 * Herkunft noch dorthin kommen können. Lässt sich das nicht sagen, sind es alle. Rein (kein React).
 */
import type { Team } from '../../types/tournament';
import { slotSource, slotTeamId, type MatchSides } from '../models/matchSlot';
import type { MatchSlot } from '../models/schemas/MatchSlotSchema';

type Game = MatchSides & { id: string };

export function possibleTeamIds(match: Game, byId: ReadonlyMap<string, Game>, teams: readonly Team[]): ReadonlySet<string> {
  const found = new Set<string>();
  const addAll = (): void => { for (const team of teams) { found.add(team.id); } };
  const addSide = (slot: MatchSlot, path: ReadonlySet<string>): void => {
    const teamId = slotTeamId(slot);
    if (teamId !== undefined) { found.add(teamId); return; }
    const source = slotSource(slot);
    if (source?.kind === 'groupRank') {
      const group = teams.filter((team) => team.group === source.group);
      if (group.length === 0) { addAll(); }
      for (const team of group) { found.add(team.id); }
      return;
    }
    const before = source?.kind === 'matchResult' ? byId.get(source.matchId) : undefined;
    if (!before || path.has(before.id)) { addAll(); return; }
    const next = new Set(path).add(before.id);
    addSide(before.slotA, next);
    addSide(before.slotB, next);
  };
  const start = new Set([match.id]);
  addSide(match.slotA, start);
  addSide(match.slotB, start);
  return found;
}
