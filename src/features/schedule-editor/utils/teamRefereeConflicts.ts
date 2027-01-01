/**
 * @W3-055: Der Konflikttext „Schiedsrichter doppelt“ nennt bei „Teams pfeifen“ das Team statt der Nummer. Die Prüfung selbst
 * bleibt in `scheduleConflicts.ts`; hier wird nur der Text ersetzt.
 */
import i18next from 'i18next';
import { teamRefereeName } from '../../../core/models/refereeDisplay';
import type { RefereeConfig, Team } from '../../../types/tournament';
import type { ScheduleConflict } from '../types';

export function nameTeamRefereeConflicts(
  conflicts: ScheduleConflict[],
  config: RefereeConfig | undefined,
  teams: readonly Team[],
): ScheduleConflict[] {
  return conflicts.map((conflict) => {
    if (conflict.type !== 'referee_double_booking') { return conflict; }
    const team = teamRefereeName(config, teams, conflict.context?.refereeId);
    if (team === undefined) { return conflict; } // kein „Teams pfeifen“: Nummer wie bisher
    return {
      ...conflict,
      message: team
        ? i18next.t('tournament:scheduleEditor.refereeTeamDoubleBooked', { team })
        : i18next.t('tournament:scheduleEditor.refereeUnknownDoubleBooked'), // Nummer ohne Team: nie die Nummer
    };
  });
}
