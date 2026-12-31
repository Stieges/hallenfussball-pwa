import type { TFunction } from 'i18next';

/** „2 Std. 10 Minuten“ – dasselbe Format für die Schätzung und die Zeit-Empfehlung. */
export function durationText(t: TFunction<'wizard'>, value: number): string {
  const hours = Math.floor(value / 60);
  const minutes = value % 60;
  return hours > 0 ? t('durationEstimate.hoursAndMinutes', { hours, minutes }) : t('durationEstimate.minutesOnly', { minutes });
}
