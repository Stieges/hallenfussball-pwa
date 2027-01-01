/** Noch nicht angepfiffene Spiele, denen ein Schiedsrichter fehlt (@W3-010, @W3-046); abgesetzte zählen nicht. */
import { isOpenRefereeGame } from '../../../core/generators/refereeMatch';
import type { Tournament } from '../../../types/tournament';
import { isStartedMatch } from '../../schedule-editor/utils/startedGuard';

export function openRefereeCount(tournament: Tournament): number {
  const config = tournament.refereeConfig;
  if (!config || config.mode === 'none') { return 0; }
  return tournament.matches
    .filter((m) => !isStartedMatch(m) && m.matchStatus !== 'skipped' && isOpenRefereeGame(config, m)).length;
}
