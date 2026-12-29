/**
 * Hinweis „Turnierleitung hat entschieden“ (hf-pt8f, @TM-239, @TM-113, @TM-243): EINE Regel für alle Anzeigen. Ein Spiel
 * trägt ihn, solange es nicht angepfiffen ist und auf einer Seite genau das Team steht, das aus der Festlegung nach
 * „beide nicht angetreten“ folgt (Sieger = festgelegtes Team, Verlierer = das andere). Grund und Name spielen keine Rolle.
 * Von Hand besetzte Seiten haben keine Herkunft mehr. Rein, ohne React.
 */
import type { Match } from '../../types/tournament';
import { isDoubleForfeit } from '../models/forfeit';
import { matchSideTeamId, slotSource, slotTeamId } from '../models/matchSlot';
import type { MatchSlot } from '../models/schemas/MatchSlotSchema';

function sideDecided(slot: MatchSlot, matches: readonly Match[]): boolean {
  const source = slotSource(slot);
  const teamId = slotTeamId(slot);
  if (source?.kind !== 'matchResult' || teamId === undefined || (slot.kind === 'team' && slot.assignedBy !== undefined)) {
    return false;
  }
  const wanted = source.matchId.toLowerCase();
  const before = matches.find((match) => match.id.toLowerCase() === wanted);
  if (before?.matchStatus !== 'finished' || !isDoubleForfeit(before) || before.advanceTeamId === undefined) {
    return false;
  }
  if (source.role === 'winner') {
    return teamId === before.advanceTeamId;
  }
  const sides = [matchSideTeamId(before, 'A'), matchSideTeamId(before, 'B')];
  return sides.includes(before.advanceTeamId) && teamId !== before.advanceTeamId && sides.includes(teamId);
}

export function isLeadDecided(match: Match, matches: readonly Match[]): boolean {
  const notStarted = match.matchStatus === undefined || match.matchStatus === 'scheduled' || match.matchStatus === 'waiting';
  return notStarted && (sideDecided(match.slotA, matches) || sideDecided(match.slotB, matches));
}
