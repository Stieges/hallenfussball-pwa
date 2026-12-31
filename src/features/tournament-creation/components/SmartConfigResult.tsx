/** Ergebnis-Karte der Zeit-Empfehlung: Spielstruktur, Werte, Spielzahl und Dauer des Spielplans. */
import { useTranslation } from 'react-i18next';
import type { Recommendation } from '../utils/smartConfigCalculator';
import { durationText } from '../utils/durationText';
import { FINALS_LABEL_KEYS } from './smartConfigFinalsLabel';
import styles from './SmartConfig.module.css';

interface SmartConfigResultProps {
  recommendation: Recommendation;
  /** Die Zeit reicht nicht: die Dauer steht hervorgehoben da. */
  timeShort: boolean;
}

export const SmartConfigResult: React.FC<SmartConfigResultProps> = ({ recommendation, timeShort }) => {
  const { t } = useTranslation('wizard');
  return (
    <div className={styles.resultCard} role="region" aria-label={t('smartConfig.result.title')}>
      <div className={styles.resultTitle}>{t('smartConfig.result.title')}</div>

      {recommendation.groupCount !== undefined && recommendation.finalsPlan !== undefined && (
        <div className={styles.resultStructure} data-testid="smart-config-structure">
          {t('smartConfig.result.structure', {
            groups: t('smartConfig.result.groupCount', { count: recommendation.groupCount }),
            finals: t(FINALS_LABEL_KEYS[recommendation.finalsPlan]),
          })}
        </div>
      )}

      <div className={styles.statsGrid}>
        <StatItem label={t('smartConfig.result.teams')} value={recommendation.teams} />
        <StatItem label={t('smartConfig.result.fields')} value={recommendation.fields} />
        <StatItem label={t('smartConfig.result.gameDuration')} value={`${recommendation.gameDuration} ${t('smartConfig.result.minuteSuffix')}`} />
        <StatItem label={t('smartConfig.result.pause')} value={`${recommendation.breakDuration} ${t('smartConfig.result.minuteSuffix')}`} />
      </div>

      <div className={styles.resultFooter}>
        <span>{t('smartConfig.result.matches', { count: recommendation.totalMatches })}</span>
        <span className={timeShort ? styles.resultDurationShort : undefined} data-testid="smart-config-duration">
          {t('smartConfig.result.duration', { duration: durationText(t, recommendation.durationMinutes) })}
        </span>
      </div>
    </div>
  );
};

const StatItem: React.FC<{ label: string; value: string | number }> = ({ label, value }) => (
  <div className={styles.statItem}>
    <div className={styles.statLabel}>{label}</div>
    <div className={styles.statValue}>{value}</div>
  </div>
);
