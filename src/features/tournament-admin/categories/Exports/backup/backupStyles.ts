/** Stile, die die Exporte-Seite und ihre Sicherungs-Bausteine teilen. */
import type { CSSProperties } from 'react';
import { cssVars } from '../../../../../design-tokens';

const notice: CSSProperties = {
  display: 'flex',
  alignItems: 'flex-start',
  gap: cssVars.spacing.sm,
  padding: cssVars.spacing.md,
  borderRadius: cssVars.borderRadius.md,
  fontSize: cssVars.fontSizes.bodySm,
  marginTop: cssVars.spacing.md,
};

export const backupStyles = {
  label: {
    fontSize: cssVars.fontSizes.labelSm,
    color: cssVars.colors.textSecondary,
    marginBottom: cssVars.spacing.xs,
  } as CSSProperties,
  button: {
    padding: `${cssVars.spacing.sm} ${cssVars.spacing.lg}`,
    background: cssVars.colors.primary,
    border: 'none',
    borderRadius: cssVars.borderRadius.md,
    color: cssVars.colors.onPrimary,
    fontSize: cssVars.fontSizes.bodyMd,
    fontWeight: cssVars.fontWeights.medium,
    cursor: 'pointer',
    transition: 'all 0.15s ease',
    marginTop: cssVars.spacing.md,
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: cssVars.spacing.sm,
  } as CSSProperties,
  buttonDisabled: {
    opacity: 0.6,
    cursor: 'not-allowed',
  } as CSSProperties,
  warning: {
    ...notice,
    background: cssVars.colors.warningSubtle,
    border: `1px solid ${cssVars.colors.warningBorder}`,
    color: cssVars.colors.warning,
  } as CSSProperties,
  success: {
    ...notice,
    background: cssVars.colors.successLight,
    border: `1px solid ${cssVars.colors.success}`,
    color: cssVars.colors.success,
  } as CSSProperties,
} as const;
