/**
 * „Speichern & Zurück“ muss nur dann erst zur Ansicht führen, wenn eine gemerkte Wahl von Hand nicht mehr gilt
 * (@W3-036). Schlägt das Erzeugen fehl, führt der Weg ebenfalls dorthin: Dort steht der Grund.
 */
import type { Tournament } from '../../../types/tournament';
import { generateFullSchedule } from '../../../core/generators';
import { withEffectiveFinals } from '../../../core/generators/finalsChoice';

export function handRefereesNeedReview(tournament: Tournament): boolean {
  if (!tournament.refereeConfig?.handAssignments?.length) { return false; }
  try {
    return (generateFullSchedule(withEffectiveFinals({ ...tournament, matches: [] })).staleHandReferees ?? 0) > 0;
  } catch {
    return true;
  }
}
