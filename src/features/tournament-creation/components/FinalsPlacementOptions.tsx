/** Schritt 2: Häkchen „gleichzeitig spielen“ je K.-o.-Runde (nur bei mehreren Feldern). */
import { useTranslation } from 'react-i18next';
import { cssVars } from '../../../design-tokens';
import { Tournament, FinalsConfig } from '../../../types/tournament';
import { planHasQuarterfinals } from '../model/finalsChoices';
import { zeileMitAuswahl } from './zeileMitAuswahl';

interface FinalsPlacementOptionsProps {
  formData: Partial<Tournament>;
  /** Die angezeigte (abgeleitete) Wahl; fehlt sie, gilt die gespeicherte. */
  shown?: FinalsConfig;
  onUpdate: <K extends keyof Tournament>(field: K, value: Tournament[K]) => void;
}

export const FinalsPlacementOptions: React.FC<FinalsPlacementOptionsProps> = ({ formData, shown, onUpdate }) => {
  const { t } = useTranslation('wizard');
  const numberOfFields = formData.numberOfFields ?? 1;
  const currentPreset = (shown ?? formData.finalsConfig)?.preset ?? 'none';

  const handleParallelChange = (field: keyof FinalsConfig, value: boolean) => {
    if (!formData.finalsConfig) {return;}
    const newConfig: FinalsConfig = {
      ...formData.finalsConfig,
      [field]: value,
    };
    onUpdate('finalsConfig', newConfig);
  };

  return (
    <>
      {/* Parallelization Options */}
      {['top-4', 'top-8', 'top-16', 'all-places'].includes(currentPreset) && numberOfFields > 1 && (
        <div style={{
          marginTop: '20px',
          padding: cssVars.spacing.md,
          background: cssVars.colors.accentMedium,
          borderRadius: cssVars.borderRadius.md,
          border: `1px solid ${cssVars.colors.accentLight}`
        }}>
          <h4 style={{
            color: cssVars.colors.accent,
            fontSize: cssVars.fontSizes.sm,
            margin: '0 0 12px 0',
            fontWeight: cssVars.fontWeights.semibold
          }}>
            {t('finalsConfig.parallelization.title')}
          </h4>

          {['top-4', 'top-8', 'top-16', 'all-places'].includes(currentPreset) && (
            <label style={{ ...zeileMitAuswahl, marginBottom: cssVars.spacing.sm }}>
              <input
                type="checkbox"
                checked={formData.finalsConfig?.parallelSemifinals ?? true}
                onChange={(e) => handleParallelChange('parallelSemifinals', e.target.checked)}
                style={{ width: '18px', height: '18px', cursor: 'pointer', accentColor: cssVars.colors.accent }}
              />
              <span style={{ color: cssVars.colors.textPrimary, fontSize: cssVars.fontSizes.sm }}>
                {t('finalsConfig.parallelization.semifinals')}
              </span>
            </label>
          )}

          {planHasQuarterfinals(formData) && (
            <label style={{ ...zeileMitAuswahl, marginBottom: cssVars.spacing.sm }}>
              <input
                type="checkbox"
                checked={formData.finalsConfig?.parallelQuarterfinals ?? true}
                onChange={(e) => handleParallelChange('parallelQuarterfinals', e.target.checked)}
                style={{ width: '18px', height: '18px', cursor: 'pointer', accentColor: cssVars.colors.accent }}
              />
              <span style={{ color: cssVars.colors.textPrimary, fontSize: cssVars.fontSizes.sm }}>
                {t('finalsConfig.parallelization.quarterfinals')}
              </span>
            </label>
          )}

          {currentPreset === 'top-16' && (
            <label style={zeileMitAuswahl}>
              <input
                type="checkbox"
                checked={formData.finalsConfig?.parallelRoundOf16 ?? true}
                onChange={(e) => handleParallelChange('parallelRoundOf16', e.target.checked)}
                style={{ width: '18px', height: '18px', cursor: 'pointer', accentColor: cssVars.colors.accent }}
              />
              <span style={{ color: cssVars.colors.textPrimary, fontSize: cssVars.fontSizes.sm }}>
                {t('finalsConfig.parallelization.roundOf16')}
              </span>
            </label>
          )}

          <p style={{ fontSize: cssVars.fontSizes.xs, color: cssVars.colors.textSecondary, marginTop: '12px', lineHeight: '1.4' }}>
            {t('finalsConfig.parallelization.hint')}
          </p>
        </div>
      )}
    </>
  );
};
