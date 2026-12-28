import { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { cssVars } from '../../../design-tokens'
import { Tournament } from '../../../types/tournament';
import { useDurationEstimate } from '../hooks/useDurationEstimate';

// Duration thresholds in minutes
const DURATION_WARNING_THRESHOLD = 480; // 8 hours
const DURATION_CRITICAL_THRESHOLD = 600; // 10 hours

interface DurationEstimateProps {
  formData: Partial<Tournament>;
  /** @TM-153: bei „Jeder gegen jeden“ die Dauer aus dem erzeugten Plan (`useRoundRobinEstimate`), sonst die Formel. */
  plannedMinutes?: number | null;
}

export const DurationEstimate: React.FC<DurationEstimateProps> = ({ formData, plannedMinutes = null }) => {
  const { t } = useTranslation('wizard');
  // @W4-051: dieselbe Rechnung wie die Dauerwarnung darunter
  const figures = useDurationEstimate(formData, plannedMinutes);
  if (figures === null) {
    return null;
  }
  const { fields, groupGameDuration, groupMatches, groupMinutes, finalsMatches, finalsMinutes, totalMinutes } = figures;

  const durationText = (value: number): string => {
    const hours = Math.floor(value / 60);
    const minutes = value % 60;
    return hours > 0 ? t('durationEstimate.hoursAndMinutes', { hours, minutes }) : t('durationEstimate.minutesOnly', { minutes });
  };
  const phaseBreak = totalMinutes === null ? 0 : totalMinutes - groupMinutes - finalsMinutes;

  const isWarning = totalMinutes !== null && totalMinutes > DURATION_WARNING_THRESHOLD;
  const isCritical = totalMinutes !== null && totalMinutes > DURATION_CRITICAL_THRESHOLD;

  const containerStyle: CSSProperties = {
    marginTop: '16px',
    padding: '12px 16px',
    background: isCritical
      ? cssVars.colors.errorSubtle
      : isWarning
        ? cssVars.colors.warningMedium
        : cssVars.colors.secondaryBadge,
    borderRadius: cssVars.borderRadius.md,
    border: `1px solid ${
      isCritical
        ? cssVars.colors.errorBorder
        : isWarning
          ? cssVars.colors.warningBorder
          : cssVars.colors.secondaryBorder
    }`,
  };

  const titleColor = isCritical
    ? cssVars.colors.error
    : isWarning
      ? cssVars.colors.warning
      : cssVars.colors.textPrimary;

  return (
    <div style={containerStyle} data-testid="duration-estimate">
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
        <span style={{ fontSize: cssVars.fontSizes.md }}>
          {isCritical ? '⚠️' : isWarning ? '⏰' : '📊'}
        </span>
        <div>
          <span style={{
            color: titleColor,
            fontSize: cssVars.fontSizes.md,
            fontWeight: cssVars.fontWeights.semibold,
          }}>
            {t('durationEstimate.estimatedDuration')}{totalMinutes === null ? '…' : durationText(totalMinutes)}
          </span>
          {totalMinutes !== null && (
            <span style={{ color: cssVars.colors.textSecondary, fontSize: cssVars.fontSizes.md, marginLeft: '8px' }}>
              {t('durationEstimate.matchInfo', { matches: groupMatches + finalsMatches, fields, fieldLabel: fields === 1 ? t('durationEstimate.fieldSingular') : t('durationEstimate.fieldPlural') })}
            </span>
          )}
        </div>
      </div>

      {/* Breakdown */}
      {finalsMatches > 0 && totalMinutes !== null && (
        <div data-testid="duration-breakdown" style={{
          display: 'flex',
          flexWrap: 'wrap',
          columnGap: cssVars.spacing.md,
          marginTop: cssVars.spacing.sm,
          fontSize: cssVars.fontSizes.sm,
          color: cssVars.colors.textSecondary
        }}>
          <span>{t('durationEstimate.groupPhaseBreakdown', { matches: groupMatches, duration: durationText(groupMinutes) })}</span>
          {phaseBreak > 0 && <span>{t('durationEstimate.phaseBreak', { duration: durationText(phaseBreak) })}</span>}
          <span>{t('durationEstimate.finalsBreakdown', { matches: finalsMatches, duration: durationText(finalsMinutes) })}</span>
        </div>
      )}

      {isCritical && (
        <p style={{ fontSize: cssVars.fontSizes.sm, color: cssVars.colors.error, margin: '8px 0 0 0', lineHeight: '1.4' }}>
          {t('durationEstimate.criticalWarning', { fields: Math.ceil(fields * ((totalMinutes ?? 0) / 360)), duration: Math.max(5, groupGameDuration - 3) })}
        </p>
      )}
      {isWarning && !isCritical && (
        <p style={{ fontSize: cssVars.fontSizes.sm, color: cssVars.colors.warning, margin: '8px 0 0 0', lineHeight: '1.4' }}>
          {t('durationEstimate.durationWarning', { fields: fields + 1, hours: Math.round(((totalMinutes ?? 0) / (fields + 1)) / 60 * 10) / 10, duration: Math.max(5, groupGameDuration - 2) })}
        </p>
      )}
    </div>
  );
};
