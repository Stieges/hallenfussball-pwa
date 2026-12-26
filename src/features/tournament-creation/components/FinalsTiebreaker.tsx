/** Schritt 2: Entscheidung bei Unentschieden in der Finalrunde. */
import { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { cssVars } from '../../../design-tokens';
import { Tournament, FinalsConfig, TiebreakerMode, TiebreakerRoundKey } from '../../../types/tournament';
import { knockoutRoundsForPreset, presetHasPlacementGames } from '../../../core/match/tiebreakDecision';
import { getSportConfig, DEFAULT_SPORT_ID } from '../../../config/sports';
import { zeileMitAuswahl } from './zeileMitAuswahl';

interface FinalsTiebreakerProps {
  formData: Partial<Tournament>;
  onUpdate: <K extends keyof Tournament>(field: K, value: Tournament[K]) => void;
}

const TIEBREAKER_MODES: readonly TiebreakerMode[] = ['shootout', 'overtime-then-shootout', 'goldenGoal'];

const roundSelectStyle: CSSProperties = {
  minHeight: cssVars.touchTargets.minimum,
  padding: `${cssVars.spacing.xs} ${cssVars.spacing.sm}`,
  background: cssVars.colors.inputBg,
  border: `${cssVars.borderWidth.thin} solid ${cssVars.colors.borderControl}`,
  borderRadius: cssVars.borderRadius.sm,
  color: cssVars.colors.textPrimary,
  fontSize: cssVars.fontSizes.lg,
};

export const FinalsTiebreaker: React.FC<FinalsTiebreakerProps> = ({ formData, onUpdate }) => {
  const { t } = useTranslation('wizard');
  const currentPreset = formData.finalsConfig?.preset ?? 'none';

  const handleTiebreakerChange = (tiebreaker: TiebreakerMode) => {
    const newConfig: FinalsConfig = {
      ...formData.finalsConfig,
      preset: formData.finalsConfig?.preset ?? 'none',
      tiebreaker,
    };
    onUpdate('finalsConfig', newConfig);
  };

  const handleTiebreakerDurationChange = (duration: number) => {
    const newConfig: FinalsConfig = {
      ...formData.finalsConfig,
      preset: formData.finalsConfig?.preset ?? 'none',
      tiebreakerDuration: duration,
    };
    onUpdate('finalsConfig', newConfig);
  };

  const handleTiebreakerRoundChange = (round: TiebreakerRoundKey, tiebreaker: TiebreakerMode) => {
    const newConfig: FinalsConfig = {
      ...formData.finalsConfig,
      preset: formData.finalsConfig?.preset ?? 'none',
      tiebreakerByRound: {
        ...formData.finalsConfig?.tiebreakerByRound,
        [round]: tiebreaker,
      },
    };
    onUpdate('finalsConfig', newConfig);
  };

  // Get sport config for defaults
  const sportConfig = getSportConfig(formData.sportId ?? DEFAULT_SPORT_ID);
  const currentTiebreaker = formData.finalsConfig?.tiebreaker ?? sportConfig.rules.defaultTiebreaker ?? 'shootout';
  const currentDuration = formData.finalsConfig?.tiebreakerDuration ?? sportConfig.rules.defaultTiebreakerDuration ?? 5;

  return (
    <>
      {/* Tiebreaker Options - only show when finals are enabled */}
      {currentPreset !== 'none' && (
        <div style={{
          marginTop: '20px',
          padding: cssVars.spacing.md,
          background: cssVars.colors.secondaryMedium,
          borderRadius: cssVars.borderRadius.md,
          border: `1px solid ${cssVars.colors.infoBorder}`
        }}>
          <h4 style={{
            color: cssVars.colors.secondary,
            fontSize: cssVars.fontSizes.sm,
            margin: '0 0 12px 0',
            fontWeight: cssVars.fontWeights.semibold
          }}>
            ⚖️ {t('finalsConfig.tiebreaker.title')}
          </h4>

          <div style={{ display: 'flex', flexDirection: 'column', gap: cssVars.spacing.sm }}>
            <label style={zeileMitAuswahl}>
              <input
                type="radio"
                name="tiebreaker"
                data-testid="tiebreaker-shootout"
                checked={currentTiebreaker === 'shootout'}
                onChange={() => handleTiebreakerChange('shootout')}
                style={{ width: '18px', height: '18px', cursor: 'pointer', accentColor: cssVars.colors.secondary }}
              />
              <div>
                <span style={{ color: cssVars.colors.textPrimary, fontSize: cssVars.fontSizes.sm }}>
                  {t('finalsConfig.tiebreaker.shootout')}
                </span>
                <span style={{ color: cssVars.colors.textSecondary, fontSize: cssVars.fontSizes.xs, marginLeft: cssVars.spacing.sm }}>
                  {t('finalsConfig.tiebreaker.shootoutHint')}
                </span>
              </div>
            </label>

            <label style={zeileMitAuswahl}>
              <input
                type="radio"
                name="tiebreaker"
                data-testid="tiebreaker-overtime-then-shootout"
                checked={currentTiebreaker === 'overtime-then-shootout'}
                onChange={() => handleTiebreakerChange('overtime-then-shootout')}
                style={{ width: '18px', height: '18px', cursor: 'pointer', accentColor: cssVars.colors.secondary }}
              />
              <div>
                <span style={{ color: cssVars.colors.textPrimary, fontSize: cssVars.fontSizes.sm }}>
                  {t('finalsConfig.tiebreaker.overtimeThenShootout')}
                </span>
                <span style={{ color: cssVars.colors.textSecondary, fontSize: cssVars.fontSizes.xs, marginLeft: cssVars.spacing.sm }}>
                  {t('finalsConfig.tiebreaker.overtimeHint')}
                </span>
              </div>
            </label>

            <label style={zeileMitAuswahl}>
              <input
                type="radio"
                name="tiebreaker"
                data-testid="tiebreaker-goldenGoal"
                checked={currentTiebreaker === 'goldenGoal'}
                onChange={() => handleTiebreakerChange('goldenGoal')}
                style={{ width: '18px', height: '18px', cursor: 'pointer', accentColor: cssVars.colors.secondary }}
              />
              <span style={{ color: cssVars.colors.textPrimary, fontSize: cssVars.fontSizes.sm }}>
                {t('finalsConfig.tiebreaker.goldenGoal')}
              </span>
            </label>
          </div>

          {/* Duration input for overtime/golden goal */}
          {(currentTiebreaker === 'overtime-then-shootout' || currentTiebreaker === 'goldenGoal') && (
            <div style={{ marginTop: '12px', display: 'flex', alignItems: 'center', gap: '12px' }}>
              <span style={{ color: cssVars.colors.textSecondary, fontSize: cssVars.fontSizes.sm }}>
                {currentTiebreaker === 'goldenGoal' ? t('finalsConfig.tiebreaker.goldenGoalDuration') : t('finalsConfig.tiebreaker.overtimeDuration')}
              </span>
              <input
                type="number"
                min={1}
                max={15}
                value={currentDuration}
                onChange={(e) => handleTiebreakerDurationChange(parseInt(e.target.value) || 5)}
                style={{
                  width: cssVars.touchTargets.primary,
                  minHeight: cssVars.touchTargets.minimum,
                  padding: `${cssVars.spacing.xs} ${cssVars.spacing.sm}`,
                  background: cssVars.colors.inputBg,
                  border: `1px solid ${cssVars.colors.borderControl}`,
                  borderRadius: cssVars.borderRadius.sm,
                  color: cssVars.colors.textPrimary,
                  fontSize: cssVars.fontSizes.lg,
                  textAlign: 'center',
                }}
              />
              <span style={{ color: cssVars.colors.textSecondary, fontSize: cssVars.fontSizes.sm }}>{t('finalsConfig.tiebreaker.minutes')}</span>
            </div>
          )}

          {/* Entscheidung je K.-o.-Runde (@W2A-007) */}
          {knockoutRoundsForPreset(currentPreset).map((round) => (
            <label
              key={round}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '12px',
                marginTop: cssVars.spacing.sm,
                cursor: 'pointer',
              }}
            >
              <span style={{ color: cssVars.colors.textPrimary, fontSize: cssVars.fontSizes.sm }}>
                {t(`finalsConfig.tiebreaker.byRound.${round}`)}
              </span>
              <select
                data-testid={`tiebreaker-round-${round}`}
                value={formData.finalsConfig?.tiebreakerByRound?.[round] ?? currentTiebreaker}
                onChange={(e) => {
                  const mode = TIEBREAKER_MODES.find((m) => m === e.target.value);
                  if (mode) {
                    handleTiebreakerRoundChange(round, mode);
                  }
                }}
                style={roundSelectStyle}
              >
                {TIEBREAKER_MODES.map((mode) => (
                  <option key={mode} value={mode}>
                    {t(`finalsConfig.tiebreaker.options.${mode}`)}
                  </option>
                ))}
              </select>
            </label>
          ))}

          {/* Platzierungsspiele: eigene Entscheidungsregel, vorbelegt mit der Finale-Regel (@W2A-039) */}
          {presetHasPlacementGames(currentPreset) && (
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: cssVars.spacing.sm,
                marginTop: cssVars.spacing.sm,
                cursor: 'pointer',
              }}
            >
              <span style={{ color: cssVars.colors.textPrimary, fontSize: cssVars.fontSizes.sm }}>
                {t('finalsConfig.tiebreaker.byRound.placement')}
              </span>
              <select
                data-testid="tiebreaker-round-placement"
                value={
                  formData.finalsConfig?.tiebreakerByRound?.placement
                  ?? formData.finalsConfig?.tiebreakerByRound?.final
                  ?? currentTiebreaker
                }
                onChange={(e) => {
                  const mode = TIEBREAKER_MODES.find((m) => m === e.target.value);
                  if (mode) {
                    handleTiebreakerRoundChange('placement', mode);
                  }
                }}
                style={roundSelectStyle}
              >
                {TIEBREAKER_MODES.map((mode) => (
                  <option key={mode} value={mode}>
                    {t(`finalsConfig.tiebreaker.options.${mode}`)}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      )}
    </>
  );
};
