/**
 * Vorschau: Kasten „Finalrunden-Einstellungen“. Bekommt die GESPEICHERTE Einstellung und gibt sie nur mit dem
 * geänderten Haken zurück; die abgeleitete Wahl rechnet allein der Spielplan (`withEffectiveFinals`), sie wird nie
 * gespeichert. Ob es Viertelfinals gibt, sagt der angezeigte Plan (@W4-046).
 */
import { CSSProperties } from 'react';
import { cssVars } from '../../../design-tokens';
import type { FinalsConfig, FinalsPreset } from '../../../types/tournament';

interface PreviewFinalsBoxProps {
  config: FinalsConfig;
  numberOfGroups: number;
  numberOfFields: number;
  hasQuarterfinals: boolean;
  onChange: (config: FinalsConfig) => void;
}

const PRESET_LABELS: Partial<Record<FinalsPreset, string>> = {
  'final-only': 'Nur Finale',
  'top-4': 'Top 4 (Halbfinale + Finale)',
  'top-8': 'Top 8 (mit Viertelfinale)',
  'all-places': 'Alle Plätze',
};

const gap = `calc(${cssVars.spacing.sm} + ${cssVars.spacing.xs})`;

const noteStyle = (background: string, border: string): CSSProperties => ({
  marginTop: gap,
  padding: `${cssVars.spacing.sm} ${gap}`,
  background,
  borderRadius: cssVars.borderRadius.sm,
  border: `${cssVars.borderWidth.thin} solid ${border}`,
});

const noteTextStyle: CSSProperties = {
  fontSize: cssVars.fontSizes.xs, color: cssVars.colors.textPrimary, margin: 0, lineHeight: cssVars.lineHeights.bodySm,
};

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
  config, numberOfGroups, numberOfFields, hasQuarterfinals, onChange,
}) => (
  <div className="finals-config-box" style={{ marginBottom: cssVars.spacing.lg, padding: cssVars.spacing.md, background: cssVars.colors.accentBadge, borderRadius: cssVars.borderRadius.md, border: `${cssVars.borderWidth.thin} solid ${cssVars.colors.accentLight}` }}>
    <h3 style={{ color: cssVars.colors.accent, fontSize: cssVars.fontSizes.md, margin: `0 0 ${gap} 0`, fontWeight: cssVars.fontWeights.semibold }}>
      Finalrunden-Einstellungen
    </h3>
    <p style={{ fontSize: cssVars.fontSizes.sm, color: cssVars.colors.textSecondary, margin: `0 0 ${gap} 0` }}>
      Preset: <strong>{PRESET_LABELS[config.preset] ?? config.preset}</strong>
    </p>

    {/* Warnung: Top-8 benötigt mindestens 4 Gruppen */}
    {config.preset === 'top-8' && numberOfGroups < 4 && (
      <div style={noteStyle(cssVars.colors.correctionBg, cssVars.colors.warningBorder)}>
        <p style={noteTextStyle}>
          ⚠️ <strong>Hinweis:</strong> Top-8 mit Viertelfinale benötigt mindestens 4 Gruppen (8 Teams).
          Mit {numberOfGroups} Gruppen wird automatisch Top-4 (Halbfinale) verwendet.
        </p>
      </div>
    )}

    {/* Info: Alle Plätze */}
    {config.preset === 'all-places' && (
      <div style={noteStyle(cssVars.colors.secondaryMedium, cssVars.colors.secondaryBorderActive)}>
        <p style={noteTextStyle}>
          ℹ️ <strong>Info:</strong> Es werden alle möglichen Platzierungen ausgespielt.
          {numberOfGroups === 2 && ' Bei 2 Gruppen: Halbfinale + Plätze 3, 5 und 7.'}
          {numberOfGroups >= 4 && ' Bei 4+ Gruppen: Viertelfinale + alle Platzierungen.'}
        </p>
      </div>
    )}

    {['top-4', 'top-8', 'all-places'].includes(config.preset) && numberOfFields > 1 && (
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
      </div>
    )}
  </div>
);
