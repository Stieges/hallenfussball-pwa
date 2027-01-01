/**
 * Rundenname eines Finalrunden-Spiels (A-36c): aus der Ansicht („Halbfinale 1“, „Finale“, @ZM-141, W7);
 * ohne Bezeichnung nach Art des Finalspiels.
 */
import type { ScheduledMatch } from '../../core/generators';
import { matchHeading, type SideContext } from './matchSides';

/** Schlüssel der Rundennamen (`tournament:finals.labels.*`) */
type FinalsLabelKey = `finals.labels.${'final' | 'thirdPlace' | 'fifthSixth' | 'seventhEighth' | 'semifinal' | 'quarterfinal' | 'roundOf16' | 'finalMatch'}`;

export function finalMatchLabel(match: ScheduledMatch, sides: SideContext, t: (key: FinalsLabelKey) => string): string {
  const heading = matchHeading(match, sides);
  if (heading !== undefined) { return heading; }
  return t(finalMatchLabelKey(match));
}

/** Name nach Art bzw. Runde, ohne Bezeichnung des Spiels (auch für den Korrektur-Dialog). */
export function finalMatchLabelKey(match: { finalType?: ScheduledMatch['finalType']; phase?: string }): FinalsLabelKey {
  if (match.finalType === 'final') { return 'finals.labels.final'; }
  if (match.finalType === 'thirdPlace') { return 'finals.labels.thirdPlace'; }
  if (match.finalType === 'fifthSixth') { return 'finals.labels.fifthSixth'; }
  if (match.finalType === 'seventhEighth') { return 'finals.labels.seventhEighth'; }
  if (match.phase === 'semifinal') { return 'finals.labels.semifinal'; }
  if (match.phase === 'quarterfinal') { return 'finals.labels.quarterfinal'; }
  if (match.phase === 'roundOf16') { return 'finals.labels.roundOf16'; }
  return 'finals.labels.finalMatch';
}
