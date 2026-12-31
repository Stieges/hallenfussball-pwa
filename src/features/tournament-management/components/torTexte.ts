/** Benennung eines Tors in den Korrektur-Rückfragen (hf-9ld9, @EK-011: „Tor FC Nord Nr. 7“). */
import type { TFunction } from 'i18next';
import type { TorAngabe } from '../hooks/scheduleCorrectionTore';

export function torName(tor: TorAngabe, teamName: string, t: TFunction<'tournament'>): string {
  const team = tor.eigentor ? tor.schuetzenTeam : teamName;
  if (tor.eigentor) {
    return tor.nummer === undefined ? t('schedule.resultEntry.goals.ownGoalUnnumbered', { team }) : t('schedule.resultEntry.goals.ownGoalNumbered', { team, number: tor.nummer });
  }
  return tor.nummer === undefined ? t('schedule.resultEntry.goals.unnumbered', { team }) : t('schedule.resultEntry.goals.numbered', { team, number: tor.nummer });
}
