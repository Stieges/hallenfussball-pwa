/** Optionale Schützennummer vor dem Schuss (@SL-103: „Treffer“ mit der Nummer 7; ohne Nummer bleibt der Schuss gültig). */
import type { CSSProperties, ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { cssVars } from '../../../../design-tokens';

const zeileStil: CSSProperties = { display: 'flex', alignItems: 'center', gap: cssVars.spacing.md, width: '100%', justifyContent: 'space-between', fontSize: cssVars.fontSizes.md, color: cssVars.colors.textSecondary };
const inputStil: CSSProperties = {
  width: `calc(${cssVars.touchTargets.primary} * 2)`, minHeight: cssVars.touchTargets.minimum, fontSize: cssVars.fontSizes.lg, flex: 'none', textAlign: 'center',
  color: cssVars.colors.textPrimary, background: cssVars.colors.surfaceLight, border: `${cssVars.borderWidth.thin} solid ${cssVars.colors.borderControl}`, borderRadius: cssVars.borderRadius.md,
};

export function PenaltyShooterNumber({ value, onChange }: { value: string; onChange: (wert: string) => void }): ReactElement {
  const { t } = useTranslation('cockpit');
  return (
    <label style={zeileStil}>
      <span>{t('strafstoss.nummer')}</span>
      <input
        type="text" inputMode="numeric" maxLength={3} value={value} style={inputStil}
        placeholder={t('strafstoss.nummerOptional')} data-testid="penalty-shooter-number"
        onChange={(e) => { onChange(e.target.value.replace(/\D/g, '')); }}
      />
    </label>
  );
}
