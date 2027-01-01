/**
 * Vorschau: Kasten „Finalrunden-Einstellungen“. Bekommt die GESPEICHERTE Einstellung und gibt sie nur mit dem
 * geänderten Haken zurück; die abgeleitete Wahl rechnet allein der Spielplan (`withEffectiveFinals`), sie wird nie
 * gespeichert. Ob es Viertelfinals gibt, sagt der angezeigte Plan (@W4-046).
 */
import { useTranslation } from 'react-i18next';
import { cssVars } from '../../../design-tokens';
import type { FinalsConfig, FinalsPreset } from '../../../types/tournament';

interface PreviewFinalsBoxProps {
  config: FinalsConfig;
  /** Die abgeleitete Wahl, so wie sie gespielt wird (@TM-229). */
  shownPreset?: FinalsPreset;
  numberOfFields: number;
  hasQuarterfinals: boolean;
  onChange: (config: FinalsConfig) => void;
}

const gap = `calc(${cssVars.spacing.sm} + ${cssVars.spacing.xs})`;

interface ParallelCheckboxProps {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

const ParallelCheckbox: React.FC<ParallelCheckboxProps> = ({ label, checked, onChange }) => (
  <label style={{ display: 'flex', alignItems: 'center', gap, cursor: 'pointer' }}>
    <input
      type="checkbox"
      checked={checked}
      onChange={(e) => onChange(e.target.checked)}
      style={{ width: cssVars.iconSizes.sm, height: cssVars.iconSizes.sm, cursor: 'pointer', accentColor: cssVars.colors.accent }}
    />
    <span style={{ color: cssVars.colors.textPrimary, fontSize: cssVars.fontSizes.sm }}>{label}</span>
  </label>
);

export const PreviewFinalsBox: React.FC<PreviewFinalsBoxProps> = ({
  config, shownPreset = config.preset, numberOfFields, hasQuarterfinals, onChange,
}) => {
  const { t } = useTranslation('wizard');
  return (
  <div className="finals-config-box" style={{ marginBottom: cssVars.spacing.lg, padding: cssVars.spacing.md, background: cssVars.colors.accentBadge, borderRadius: cssVars.borderRadius.md, border: `${cssVars.borderWidth.thin} solid ${cssVars.colors.accentLight}` }}>
    <h3 style={{ color: cssVars.colors.accent, fontSize: cssVars.fontSizes.md, margin: `0 0 ${gap} 0`, fontWeight: cssVars.fontWeights.semibold }}>
      Finalrunden-Einstellungen
    </h3>
    <p style={{ fontSize: cssVars.fontSizes.sm, color: cssVars.colors.textSecondary, margin: `0 0 ${gap} 0` }}>
      <strong>{t(`finalsQuestion.choice.${shownPreset}`)}</strong>
    </p>

    {['top-4', 'top-8', 'top-16', 'all-places'].includes(shownPreset) && numberOfFields > 1 && (
      <div style={{ display: 'flex', flexDirection: 'column', gap: cssVars.spacing.sm }}>
        <ParallelCheckbox
          label="Halbfinale gleichzeitig austragen"
          checked={config.parallelSemifinals ?? true}
          onChange={(checked) => onChange({ ...config, parallelSemifinals: checked })}
        />
        {hasQuarterfinals && (
          <ParallelCheckbox
            label="Viertelfinale gleichzeitig austragen"
            checked={config.parallelQuarterfinals ?? true}
            onChange={(checked) => onChange({ ...config, parallelQuarterfinals: checked })}
          />
        )}
        {shownPreset === 'top-16' && (
          <ParallelCheckbox
            label={t('finalsConfig.parallelization.roundOf16')}
            checked={config.parallelRoundOf16 ?? true}
            onChange={(checked) => onChange({ ...config, parallelRoundOf16: checked })}
          />
        )}
      </div>
    )}
  </div>
  );
};
