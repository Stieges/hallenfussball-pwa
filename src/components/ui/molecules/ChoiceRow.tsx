/**
 * Wählbare Zeile einer Auswahlliste (hf-9ld9): ganze Breite, Kreis mit Häkchen, Text mit Zusatz; der Text bricht um, statt
 * überzulaufen. Fachfrei. Die Wahl steht nie nur in der Farbe (Häkchen, Rahmen), mindestens `touchTargets.minimum` hoch.
 */
import type { CSSProperties } from 'react';
import { cssVars, iconSizeValues } from '../../../design-tokens';
import { Icons } from '../Icons';

export interface ChoiceRowProps {
  label: string;
  /** Zweite Angabe rechts, etwa eine Spielminute. */
  detail?: string;
  /** Voller Name für Vorlesegeräte, wenn die sichtbare Beschriftung gekürzt ist; `detail` wird angehängt. */
  accessibleName?: string;
  selected: boolean;
  onToggle: () => void;
  'data-testid'?: string;
}

const textStyle: CSSProperties = { flex: '1 1 auto', minWidth: 0, overflowWrap: 'anywhere', textAlign: 'left' };
const detailStyle: CSSProperties = { flex: '0 0 auto', whiteSpace: 'nowrap', color: cssVars.colors.textPrimary, fontVariantNumeric: 'tabular-nums' };

export function ChoiceRow({ label, detail, accessibleName, selected, onToggle, 'data-testid': testId }: ChoiceRowProps) {
  const row: CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    gap: cssVars.spacing.sm,
    width: '100%',
    minHeight: cssVars.touchTargets.minimum,
    padding: `${cssVars.spacing.sm} ${cssVars.spacing.md}`,
    border: `${selected ? cssVars.borderWidth.medium : cssVars.borderWidth.thin} solid ${selected ? cssVars.colors.primary : cssVars.colors.borderControl}`,
    borderRadius: cssVars.borderRadius.md,
    background: selected ? cssVars.colors.primaryLight : cssVars.colors.background,
    color: cssVars.colors.textPrimary,
    fontFamily: 'inherit',
    fontSize: cssVars.fontSizes.md,
    fontWeight: selected ? cssVars.fontWeights.bold : cssVars.fontWeights.medium,
    cursor: 'pointer',
  };
  const mark: CSSProperties = {
    flex: '0 0 auto',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: cssVars.spacing.lg,
    height: cssVars.spacing.lg,
    borderRadius: cssVars.borderRadius.full,
    border: `${cssVars.borderWidth.thin} solid ${selected ? cssVars.colors.primary : cssVars.colors.borderControl}`,
    background: selected ? cssVars.colors.primary : 'transparent',
    color: cssVars.colors.onPrimary,
  };
  return (
    <button type="button" aria-label={accessibleName === undefined ? undefined : [accessibleName, detail].filter(Boolean).join(', ')} aria-pressed={selected} data-testid={testId} style={row} onClick={onToggle}>
      <span style={mark} aria-hidden="true">{selected ? <Icons.Check size={iconSizeValues.xs} /> : null}</span>
      <span style={textStyle}>{label}</span>
      {detail !== undefined && <span style={detailStyle}>{detail}</span>}
    </button>
  );
}
