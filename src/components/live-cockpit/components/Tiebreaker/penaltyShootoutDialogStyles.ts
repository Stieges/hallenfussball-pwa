/** Stile des Strafstoß-Dialogs (nur Tokens; die Maße hängen an `isMobile`). Mechanisch aus `PenaltyShootoutDialog.tsx` herausgelöst. */
import type { CSSProperties } from 'react';
import { cssVars } from '../../../../design-tokens';

export function dialogStile(isMobile: boolean) {
  const headerStyle: CSSProperties = {
    flexShrink: 0,
    padding: isMobile ? cssVars.spacing.md : cssVars.spacing.lg,
    borderBottom: `1px solid ${cssVars.colors.border}`,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
  };

  const titleStyle: CSSProperties = {
    fontSize: isMobile ? cssVars.fontSizes.lg : cssVars.fontSizes.xl,
    fontWeight: cssVars.fontWeights.bold,
    color: cssVars.colors.textPrimary,
    display: 'flex',
    alignItems: 'center',
    gap: cssVars.spacing.sm,
  };

  const contentStyle: CSSProperties = {
    flex: 1,
    minHeight: 0,
    overflowY: 'auto',
    padding: isMobile ? cssVars.spacing.md : cssVars.spacing.xl,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: isMobile ? cssVars.spacing.md : cssVars.spacing.xl,
    width: '100%',
  };

  const teamsRowStyle: CSSProperties = {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    width: '100%',
    gap: cssVars.spacing.lg,
  };

  const teamNameStyle: CSSProperties = {
    fontSize: cssVars.fontSizes.md,
    fontWeight: cssVars.fontWeights.semibold,
    color: cssVars.colors.textPrimary,
    flex: 1,
    textAlign: 'center',
  };

  const scoreDisplayStyle: CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: cssVars.spacing.lg,
    padding: cssVars.spacing.lg,
    background: cssVars.colors.surfaceDark,
    borderRadius: cssVars.borderRadius.lg,
    width: '100%',
  };

  const scoreStyle: CSSProperties = {
    fontSize: isMobile ? '48px' : '64px',
    fontWeight: cssVars.fontWeights.bold,
    color: cssVars.colors.textPrimary,
    fontVariantNumeric: 'tabular-nums',
  };

  const separatorStyle: CSSProperties = {
    fontSize: isMobile ? '32px' : '40px',
    color: cssVars.colors.textSecondary,
  };

  const roundsContainerStyle: CSSProperties = {
    width: '100%',
    display: 'flex',
    flexDirection: 'column',
    gap: cssVars.spacing.sm,
  };

  const roundRowStyle: CSSProperties = {
    display: 'grid',
    gridTemplateColumns: '60px 1fr 1fr',
    gap: cssVars.spacing.md,
    padding: cssVars.spacing.sm,
    borderRadius: cssVars.borderRadius.md,
    background: cssVars.colors.surfaceDark,
  };

  const roundLabelStyle: CSSProperties = {
    fontSize: cssVars.fontSizes.sm,
    color: cssVars.colors.textPrimary,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  };

  const shotResultStyle = (scored: boolean | null): CSSProperties => ({
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: cssVars.fontSizes.lg,
    color: scored === null
      ? cssVars.colors.textMuted
      : scored
        ? cssVars.colors.primary
        : cssVars.colors.error,
  });

  const promptStyle: CSSProperties = {
    fontSize: cssVars.fontSizes.md,
    color: cssVars.colors.textPrimary,
    textAlign: 'center',
    padding: cssVars.spacing.md,
    background: cssVars.colors.surfaceLight,
    borderRadius: cssVars.borderRadius.md,
    width: '100%',
  };

  const actionsStyle: CSSProperties = {
    display: 'flex',
    gap: cssVars.spacing.md,
    width: '100%',
  };

  const actionButtonStyle = (variant: 'goal' | 'miss'): CSSProperties => ({
    flex: 1,
    minHeight: cssVars.touchTargets.primary,
    padding: cssVars.spacing.md,
    fontSize: isMobile ? cssVars.fontSizes.lg : cssVars.fontSizes.md,
    fontWeight: cssVars.fontWeights.semibold,
    color: variant === 'goal' ? cssVars.colors.onPrimary : cssVars.colors.textPrimary,
    background: variant === 'goal'
      ? `linear-gradient(135deg, ${cssVars.colors.primary}, ${cssVars.colors.primaryHover})`
      : cssVars.colors.surfaceLight,
    border: variant === 'miss' ? `1px solid ${cssVars.colors.border}` : 'none',
    borderRadius: cssVars.borderRadius.lg,
    cursor: 'pointer',
    transition: 'all 0.15s ease',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: cssVars.spacing.sm,
  });

  const footerStyle: CSSProperties = {
    flexShrink: 0,
    position: 'sticky',
    bottom: 0,
    background: cssVars.colors.surfaceElevated,
    padding: isMobile ? cssVars.spacing.md : cssVars.spacing.lg,
    borderTop: `1px solid ${cssVars.colors.border}`,
    display: 'flex',
    gap: cssVars.spacing.md,
    justifyContent: 'center',
  };

  const footerButtonStyle = (variant: 'primary' | 'secondary' | 'ghost'): CSSProperties => ({
    padding: `${cssVars.spacing.sm} ${cssVars.spacing.lg}`,
    minHeight: variant === 'primary' ? cssVars.touchTargets.primary : cssVars.touchTargets.minimum,
    fontSize: cssVars.fontSizes.sm,
    fontWeight: cssVars.fontWeights.medium,
    color: variant === 'primary' ? cssVars.colors.onPrimary : cssVars.colors.textSecondary,
    background: variant === 'primary' ? cssVars.colors.primary : 'transparent',
    border: variant === 'ghost' ? `1px solid ${cssVars.colors.border}` : 'none',
    borderRadius: cssVars.borderRadius.md,
    cursor: 'pointer',
    transition: 'all 0.15s ease',
  });

  return { headerStyle, titleStyle, contentStyle, teamsRowStyle, teamNameStyle, scoreDisplayStyle, scoreStyle, separatorStyle, roundsContainerStyle, roundRowStyle, roundLabelStyle, shotResultStyle, promptStyle, actionsStyle, actionButtonStyle, footerStyle, footerButtonStyle };
}
