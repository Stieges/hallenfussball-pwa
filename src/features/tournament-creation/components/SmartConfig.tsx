import { useTranslation } from 'react-i18next';
import { Tournament } from '../../../types/tournament';
import { SmartConfigResult } from '../utils/smartConfigCalculator';
import { useSmartConfig } from '../hooks/useSmartConfig';
import { SmartConfigResult as ResultCard } from './SmartConfigResult';
import { ConstraintRow } from './SmartConfigConstraintRow';
import { durationText } from '../utils/durationText';
import { Icons } from '../../../components/ui/Icons';
import { iconSizeValues } from '../../../design-tokens';
import styles from './SmartConfig.module.css';

interface SmartConfigProps {
  formData: Partial<Tournament>;
  onApply: (config: SmartConfigResult) => void;
}

export const SmartConfig: React.FC<SmartConfigProps> = ({ formData, onApply }) => {
  const { t } = useTranslation('wizard');
  const {
    isOpen,
    togglePanel,
    hours,
    setHours,
    minutes,
    setMinutes,
    availableHours,
    recommendation,
    teamsKeptTimeShort,
    reducedTeamsTimeShort,
    noPlan,
    calculating,
    stale,
    lastApplied,
    lockTeams,
    setLockTeams,
    lockFields,
    setLockFields,
    lockGameDuration,
    setLockGameDuration,
    lockBreakDuration,
    setLockBreakDuration,
    constraintTeams,
    setConstraintTeams,
    constraintFields,
    setConstraintFields,
    constraintGameDuration,
    setConstraintGameDuration,
    constraintBreakDuration,
    setConstraintBreakDuration,
    handleCalculate,
    handleApply,
    handleQuickApply,
    showTeamsWarning,
    applied,
  } = useSmartConfig({ formData, onApply });
  const timeShort = teamsKeptTimeShort || reducedTeamsTimeShort;
  // „auch mit“ nur, wenn der Vorschlag wirklich weniger Teams hat als eingestellt
  const fewerTeams = (recommendation?.teams ?? 0) < (formData.numberOfTeams ?? 6);

  return (
    <div className={styles.container}>
      <button
        onClick={togglePanel}
        className={styles.toggleButton}
        aria-expanded={isOpen}
        aria-controls="smart-config-panel"
      >
        <span>{t('smartConfig.title')}</span>
        <span className={styles.toggleIcon} aria-hidden="true">
          {isOpen ? '▼' : '▶'}
        </span>
      </button>

      {isOpen && (
        <div id="smart-config-panel" className={styles.panel} role="region" aria-label={t('smartConfig.ariaLabel')}>
          {/* Quick Apply from last session */}
          {/* @W4-056: nicht, solange Eingaben überholt sind – sonst käme die alte Empfehlung zurück */}
          {lastApplied && !recommendation && !calculating && !stale && (
            <div className={styles.quickApply}>
              <span className={styles.quickApplyLabel}>
                {t('smartConfig.lastConfig', { teams: lastApplied.teams, fields: lastApplied.fields, fieldLabel: lastApplied.fields === 1 ? t('smartConfig.fieldSingular') : t('smartConfig.fieldPlural'), duration: lastApplied.gameDuration })}
              </span>
              <button
                onClick={handleQuickApply}
                className={styles.quickApplyButton}
                aria-label={t('smartConfig.restoreAriaLabel')}
              >
                {t('smartConfig.restore')}
              </button>
            </div>
          )}

          <div className={styles.inputGroup}>
            <label className={styles.inputLabel}>
              {t('smartConfig.timeQuestion')}
            </label>
            <div className={styles.inputRow}>
              <div className={styles.timeInputWrapper}>
                <input
                  id="available-hours"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={12}
                  value={hours}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === '') {
                      setHours(0);
                    } else {
                      const num = parseInt(val, 10);
                      if (!isNaN(num)) {
                        setHours(num);
                      }
                    }
                  }}
                  className={styles.hoursInput}
                  aria-label={t('smartConfig.hoursAriaLabel')}
                />
                <span className={styles.timeUnit}>h</span>
              </div>
              <div className={styles.timeInputWrapper}>
                <input
                  id="available-minutes"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={59}
                  step={15}
                  value={minutes}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === '') {
                      setMinutes(0);
                    } else {
                      const num = parseInt(val, 10);
                      if (!isNaN(num)) {
                        setMinutes(num);
                      }
                    }
                  }}
                  className={styles.minutesInput}
                  aria-label={t('smartConfig.minutesAriaLabel')}
                />
                <span className={styles.timeUnit}>{t('smartConfig.minutesUnit')}</span>
              </div>
              <button
                onClick={handleCalculate}
                className={styles.calculateButton}
                aria-label={t('smartConfig.calculateAriaLabel')}
              >
                {t('smartConfig.calculate')}
              </button>
            </div>
            {stale && (
              <p className={styles.staleText} role="status" data-testid="smart-config-stale">
                {t('smartConfig.inputsChanged')}
              </p>
            )}
          </div>

          {/* Fixed Constraints */}
          <div className={styles.constraintsSection}>
            <div className={styles.constraintsHeader}>
              <Icons.Lock size={iconSizeValues.sm} />
              <span>{t('smartConfig.constraints.title')}</span>
            </div>
            <p className={styles.constraintsHint}>
              {t('smartConfig.constraints.hint')}
            </p>

            <div className={styles.constraintsList}>
              {/* Teams Constraint */}
              <ConstraintRow
                label={t('smartConfig.constraints.teamCount')}
                checked={lockTeams}
                onCheckedChange={setLockTeams}
                value={constraintTeams}
                formValue={formData.numberOfTeams}
                onValueChange={setConstraintTeams}
                options={[4, 5, 6, 7, 8, 9, 10, 12, 14, 16, 18, 20, 24]}
              />

              {/* Fields Constraint */}
              <ConstraintRow
                label={t('smartConfig.constraints.fieldCount')}
                checked={lockFields}
                onCheckedChange={setLockFields}
                value={constraintFields}
                formValue={formData.numberOfFields}
                onValueChange={setConstraintFields}
                options={[1, 2, 3, 4]}
              />

              {/* Game Duration Constraint */}
              <ConstraintRow
                label={t('smartConfig.constraints.gameDuration')}
                checked={lockGameDuration}
                onCheckedChange={setLockGameDuration}
                value={constraintGameDuration}
                formValue={formData.groupPhaseGameDuration}
                onValueChange={setConstraintGameDuration}
                options={[5, 6, 7, 8, 10, 12, 15]}
                suffix={t('smartConfig.constraints.minuteSuffix')}
              />

              {/* Break Duration Constraint */}
              <ConstraintRow
                label={t('smartConfig.constraints.breakDuration')}
                checked={lockBreakDuration}
                onCheckedChange={setLockBreakDuration}
                value={constraintBreakDuration}
                formValue={formData.groupPhaseBreakDuration}
                onValueChange={setConstraintBreakDuration}
                options={[0, 1, 2, 3, 5]}
                suffix={t('smartConfig.constraints.minuteSuffix')}
              />
            </div>
          </div>

          {calculating && (
            <p className={styles.statusText} role="status" data-testid="smart-config-calculating">
              {t('smartConfig.calculating')}
            </p>
          )}

          {noPlan && (
            <p className={styles.warningText} role="alert" data-testid="smart-config-no-plan">
              {t('smartConfig.noPlan')}
            </p>
          )}

          {recommendation && (
            <>
              <ResultCard recommendation={recommendation} timeShort={timeShort} />

              <button
                onClick={handleApply}
                className={styles.applyButton}
                aria-label={t('smartConfig.applyAriaLabel')}
              >
                {t('smartConfig.apply')}
              </button>
            </>
          )}

          {teamsKeptTimeShort && (
            <p className={styles.warningText} role="alert" data-testid="smart-config-teams-short">
              {t('smartConfig.teamsKeptTimeShort', { teams: recommendation?.teams })}
            </p>
          )}

          {reducedTeamsTimeShort && (
            <p className={styles.warningText} role="alert" data-testid="smart-config-time-short">
              {t(fewerTeams ? 'smartConfig.reducedTeamsShort' : 'smartConfig.timeShort', { teams: recommendation?.teams })}
            </p>
          )}

          {showTeamsWarning && (
            <p className={styles.warningText} role="alert">
              {t('smartConfig.teamsWarning', {
                current: formData.numberOfTeams,
                time: durationText(t, Math.round(availableHours * 60)),
                suggested: recommendation?.teams,
              })}
            </p>
          )}
        </div>
      )}

      {applied && (
        <p className={styles.appliedText} role="status" data-testid="smart-config-applied">
          {t('smartConfig.applied')}
        </p>
      )}
    </div>
  );
};
