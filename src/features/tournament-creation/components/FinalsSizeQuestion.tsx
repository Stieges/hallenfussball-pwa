/** Schritt 2: die Wahl der Finalrunde (Vorschläge, weitere Möglichkeiten, Hinweise). */
import { CSSProperties, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { cssVars } from '../../../design-tokens';
import { Tournament, FinalsPreset, FinalsConfig } from '../../../types/tournament';
import { getFinalsOptions, FinalsOption } from '../../../constants/finalsOptions';
import { finalsConfigWithPreset } from '../../../core/models/finalsDefaults';

interface FinalsSizeQuestionProps {
  formData: Partial<Tournament>;
  onUpdate: <K extends keyof Tournament>(field: K, value: Tournament[K]) => void;
}

export const FinalsSizeQuestion: React.FC<FinalsSizeQuestionProps> = ({ formData, onUpdate }) => {
  const { t } = useTranslation('wizard');
  const [showAdvancedOptions, setShowAdvancedOptions] = useState(false);

  const numberOfGroups = formData.numberOfGroups ?? 2;
  const finalsOptions = getFinalsOptions(numberOfGroups);
  const recommendedOptions = finalsOptions.filter(opt => opt.category === 'recommended');
  const possibleOptions = finalsOptions.filter(opt => opt.category === 'possible');

  const currentPreset = formData.finalsConfig?.preset ?? 'none';

  const handlePresetChange = (preset: FinalsPreset) => {
    // @W2A-008: Ein Moduswechsel setzt die Entscheidungsregel(n) bewusst NICHT zurück —
    // sie bleiben auch über „Modus ohne K.-o.“ hinweg gespeichert und werden beim
    // Zurückwechseln wieder angezeigt. Die erste Finalrunde bekommt die Vorgabe der Sportart.
    const newConfig: FinalsConfig = {
      ...finalsConfigWithPreset(formData.finalsConfig, preset, formData),
      parallelSemifinals: formData.finalsConfig?.parallelSemifinals,
      parallelQuarterfinals: formData.finalsConfig?.parallelQuarterfinals,
      parallelRoundOf16: formData.finalsConfig?.parallelRoundOf16,
    };
    onUpdate('finalsConfig', newConfig);
  };

  const renderOption = (option: FinalsOption, isRecommended: boolean) => {
    const isSelected = currentPreset === option.preset;

    const labelStyle: CSSProperties = {
      display: 'flex',
      alignItems: 'center',
      gap: '12px',
      padding: '14px 16px',
      background: isSelected
        ? isRecommended ? cssVars.colors.accentLight : cssVars.colors.warningLight
        : isRecommended ? cssVars.colors.surfaceDarkMedium : cssVars.colors.surfaceDarkLight,
      border: isSelected
        ? `2px solid ${isRecommended ? cssVars.colors.accent : cssVars.colors.warning}`
        : isRecommended ? `2px solid ${cssVars.colors.accentBorder}` : `2px solid ${cssVars.colors.border}`,
      borderRadius: cssVars.borderRadius.md,
      cursor: 'pointer',
      transition: 'all 0.2s',
    };

    return (
      <label key={option.preset} style={labelStyle}>
        <input
          type="radio"
          name="finalsPreset"
          value={option.preset}
          data-testid={`finals-preset-${option.preset}`}
          checked={isSelected}
          onChange={() => handlePresetChange(option.preset)}
          style={{
            width: '18px',
            height: '18px',
            cursor: 'pointer',
            accentColor: isRecommended ? cssVars.colors.accent : cssVars.colors.warning
          }}
        />
        <div style={{ flex: 1 }}>
          <div style={{
            color: cssVars.colors.textPrimary,
            fontSize: cssVars.fontSizes.md,
            fontWeight: cssVars.fontWeights.medium,
            display: 'flex',
            alignItems: 'center',
            gap: cssVars.spacing.sm
          }}>
            {isRecommended && <span>⭐</span>}
            {option.label}
          </div>
          <div style={{ color: cssVars.colors.textSecondary, fontSize: cssVars.fontSizes.sm, marginTop: '2px' }}>
            {option.description}
          </div>
          {option.explanation && (
            <div style={{
              color: isRecommended ? cssVars.colors.textSecondary : cssVars.colors.warning,
              fontSize: cssVars.fontSizes.xs,
              marginTop: cssVars.spacing.xs,
              fontStyle: 'italic'
            }}>
              {!isRecommended && '⚠️ '}{option.explanation}
            </div>
          )}
        </div>
      </label>
    );
  };

  return (
    <>
      <h3 style={{ color: cssVars.colors.accent, fontSize: cssVars.fontSizes.md, margin: `0 0 ${cssVars.spacing.sm} 0` }}>
        {t('finalsConfig.title')}
      </h3>
      <p style={{ fontSize: cssVars.fontSizes.sm, color: cssVars.colors.textSecondary, margin: `0 0 ${cssVars.spacing.md} 0` }}>
        {t('finalsConfig.recommendedHint', { count: numberOfGroups })}
      </p>

      {/* Recommended Options */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        {recommendedOptions.map(opt => renderOption(opt, true))}
      </div>

      {/* Advanced Options Toggle */}
      {possibleOptions.length > 0 && (
        <div style={{ marginTop: cssVars.spacing.md }}>
          <button
            onClick={() => setShowAdvancedOptions(!showAdvancedOptions)}
            data-testid="finals-advanced-options-toggle"
            style={{
              width: '100%',
              minHeight: cssVars.touchTargets.minimum,
              padding: '10px 12px',
              background: cssVars.colors.surfaceDarkMedium,
              border: `1px solid ${cssVars.colors.borderControl}`,
              borderRadius: cssVars.borderRadius.sm,
              color: cssVars.colors.textSecondary,
              fontSize: cssVars.fontSizes.sm,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <span>{t('finalsConfig.advancedOptions')}</span>
            <span>{showAdvancedOptions ? '▼' : '▶'}</span>
          </button>

          {showAdvancedOptions && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginTop: '12px' }}>
              {possibleOptions.map(opt => renderOption(opt, false))}
            </div>
          )}
        </div>
      )}

      {/* Warnings */}
      {currentPreset === 'top-8' && numberOfGroups < 4 && (
        <div style={{
          marginTop: cssVars.spacing.md,
          padding: '12px 16px',
          background: cssVars.colors.warningLight,
          borderRadius: cssVars.borderRadius.md,
          border: `1px solid ${cssVars.colors.warningBorder}`
        }}>
          <p
            style={{ fontSize: cssVars.fontSizes.sm, color: cssVars.colors.textPrimary, margin: 0, lineHeight: '1.5' }}
            dangerouslySetInnerHTML={{ __html: t('finalsConfig.warnings.top8TooFewGroups', { count: numberOfGroups }) }}
          />
        </div>
      )}

      {currentPreset === 'all-places' && (
        <div style={{
          marginTop: cssVars.spacing.md,
          padding: '12px 16px',
          background: cssVars.colors.secondaryLight,
          borderRadius: cssVars.borderRadius.md,
          border: `1px solid ${cssVars.colors.secondaryBorderActive}`
        }}>
          <p
            style={{ fontSize: cssVars.fontSizes.sm, color: cssVars.colors.textPrimary, margin: 0, lineHeight: '1.5' }}
            dangerouslySetInnerHTML={{ __html: t('finalsConfig.warnings.allPlacesInfo') }}
          />
          {numberOfGroups === 2 && (
            <p style={{ fontSize: cssVars.fontSizes.sm, color: cssVars.colors.textPrimary, margin: `${cssVars.spacing.xs} 0 0 0`, lineHeight: '1.5' }}>
              {t('finalsConfig.warnings.allPlaces2Groups')}
            </p>
          )}
          {numberOfGroups >= 4 && (
            <p style={{ fontSize: cssVars.fontSizes.sm, color: cssVars.colors.textPrimary, margin: `${cssVars.spacing.xs} 0 0 0`, lineHeight: '1.5' }}>
              {t('finalsConfig.warnings.allPlaces4Groups')}
            </p>
          )}
        </div>
      )}
    </>
  );
};
