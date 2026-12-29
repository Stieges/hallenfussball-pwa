/**
 * Herkunft eines Platzes, den niemand erspielt hat (hf-pt8f, @ET-070, @ET-071): beim Anzeigen aus dem Spiel abgeleitet,
 * nie gespeichert – die Form des gespeicherten Endstands bleibt (`final_standing_row_valid`). Rein, ohne React.
 */
import type { Match } from '../../types/tournament';
import { isSharedPlacement } from './advancement';
import { isDoubleForfeit } from './forfeit';
import { matchInvolvesTeam } from './matchSlot';

export type PlacementDecision = 'decided' | 'shared';

/** `undefined` = der Platz wurde erspielt (oder das Spiel passt nicht zum Team der Zeile). */
export function placementDecision(
  matches: readonly Match[], finalType: NonNullable<Match['finalType']>, teamId: string,
): PlacementDecision | undefined {
  const match = matches.find((candidate) => candidate.finalType === finalType);
  if (match === undefined || !matchInvolvesTeam(match, teamId)) {
    return undefined;
  }
  if (isSharedPlacement(match)) {
    return 'shared';
  }
  return match.matchStatus === 'finished' && isDoubleForfeit(match) && match.advanceTeamId !== undefined ? 'decided' : undefined;
}
