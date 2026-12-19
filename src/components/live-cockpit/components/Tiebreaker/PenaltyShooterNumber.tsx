/** Optionale Schützennummer vor dem Schuss (@SL-103: „Treffer“ mit der Nummer 7; ohne Nummer bleibt der Schuss gültig). */
import type { CSSProperties, ReactElement, Ref } from 'react';
import { useTranslation } from 'react-i18next';
import { cssVars } from '../../../../design-tokens';
import { PenaltyKeyChip } from './PenaltyKeyChip';

const zeileStil: CSSProperties = { display: 'flex', alignItems: 'center', gap: cssVars.spacing.md, width: '100%', justifyContent: 'space-between', fontSize: cssVars.fontSizes.md, color: cssVars.colors.textSecondary };
const inputStil: CSSProperties = {
  width: `calc(${cssVars.touchTargets.primary} * 2)`, minHeight: cssVars.touchTargets.minimum, fontSize: cssVars.fontSizes.lg, flex: 'none', textAlign: 'center',
  color: cssVars.colors.textPrimary, background: cssVars.colors.surfaceLight, border: `${cssVars.borderWidth.thin} solid ${cssVars.colors.borderControl}`, borderRadius: cssVars.borderRadius.md,
};

const inputMitChipsStil: CSSProperties = { ...inputStil, width: `calc(${cssVars.touchTargets.primary} * 3.5)`, paddingRight: `calc(${cssVars.touchTargets.primary} * 1.6)` };
const feldStil: CSSProperties = { position: 'relative', display: 'flex', flex: 'none' };
const chipsStil: CSSProperties = { position: 'absolute', top: '50%', right: cssVars.spacing.sm, transform: 'translateY(-50%)', display: 'flex', gap: cssVars.spacing.xs, color: cssVars.colors.textPrimary, pointerEvents: 'none' };

interface PenaltyShooterNumberProps {
  value: string;
  onChange: (wert: string) => void;
  inputRef?: Ref<HTMLInputElement>;
  /** Tasten-Chips „Enter“ und „Esc“ im Feld (nur solange eine Nummer wartet, feiner Zeiger, Tasten an; @SL-282, @SL-287). */
  chips?: boolean;
}

export function PenaltyShooterNumber({ value, onChange, inputRef, chips = false }: PenaltyShooterNumberProps): ReactElement {
  const { t } = useTranslation('cockpit');
  return (
    <label style={zeileStil}>
      <span>{t('strafstoss.nummer')}</span>
      <span style={feldStil} title={chips ? t('strafstoss.tasten.chipTitel') : undefined}>
      <input
        ref={inputRef} type="text" inputMode="numeric" maxLength={3} value={value} style={chips ? inputMitChipsStil : inputStil}
        placeholder={t('strafstoss.nummerOptional')} data-testid="penalty-shooter-number"
        onChange={(e) => { onChange(e.target.value.replace(/\D/g, '')); }}
      />
      {chips && (
        <span style={chipsStil}>
          <PenaltyKeyChip taste="Enter" testId="penalty-taste-enter" inline />
          <PenaltyKeyChip taste="Esc" testId="penalty-taste-esc" inline />
        </span>
      )}
      </span>
    </label>
  );
}
