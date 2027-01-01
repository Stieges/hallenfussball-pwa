/** Maße und Farben des Konfliktfensters der Rasteransicht (`ConflictDialog.tsx`). */
import type { CSSProperties } from 'react';
import { cssVars, touchTargets } from '../../../design-tokens';

export const headerStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  padding: cssVars.spacing.xl,
  borderBottom: `${cssVars.borderWidth.thin} solid ${cssVars.colors.border}`,
};

export const titleStyle: CSSProperties = {
  fontSize: cssVars.fontSizes.lg,
  fontWeight: cssVars.fontWeights.semibold,
  color: cssVars.colors.textPrimary,
  display: 'flex',
  alignItems: 'center',
  gap: cssVars.spacing.sm,
  margin: 0,
};

export const closeButtonStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  flexShrink: 0,
  width: touchTargets.minimum,
  height: touchTargets.minimum,
  background: 'none',
  border: 'none',
  color: cssVars.colors.textSecondary,
  cursor: 'pointer',
  padding: 0,
  borderRadius: cssVars.borderRadius.sm,
};

// Der Inhalt scrollt im festen Rahmen des Bausteins (DialogSurface-Inhalt), nicht selbst (DA-2a, @OB-062)
export const contentStyle: CSSProperties = { padding: cssVars.spacing.xl };

export const summaryStyle: CSSProperties = {
  display: 'flex',
  gap: cssVars.spacing.md,
  marginBottom: cssVars.spacing.lg,
};

export const summaryItemStyle = (isError: boolean): CSSProperties => ({
  display: 'flex',
  alignItems: 'center',
  gap: cssVars.spacing.xs,
  fontSize: cssVars.fontSizes.sm,
  color: isError ? cssVars.colors.error : cssVars.colors.warningSolid,
  fontWeight: cssVars.fontWeights.medium,
});

export const groupStyle: CSSProperties = { marginBottom: cssVars.spacing.lg };

export const groupHeaderStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: cssVars.spacing.sm,
  marginBottom: cssVars.spacing.sm,
  fontSize: cssVars.fontSizes.md,
  fontWeight: cssVars.fontWeights.semibold,
  color: cssVars.colors.textPrimary,
};

export const groupCountStyle: CSSProperties = {
  fontSize: cssVars.fontSizes.sm,
  color: cssVars.colors.textSecondary,
  fontWeight: cssVars.fontWeights.normal,
};

export const conflictListStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: cssVars.spacing.sm,
};

export const conflictItemStyle = (severity: 'error' | 'warning'): CSSProperties => ({
  display: 'flex',
  flexDirection: 'column',
  gap: cssVars.spacing.xs,
  padding: cssVars.spacing.md,
  backgroundColor: severity === 'error' ? cssVars.colors.editorErrorRowBg : cssVars.colors.editorDirtyRowBg,
  border: `${cssVars.borderWidth.thin} solid ${severity === 'error' ? cssVars.colors.error : cssVars.colors.warning}`,
  borderRadius: cssVars.borderRadius.md,
});

export const conflictMessageStyle: CSSProperties = {
  fontSize: cssVars.fontSizes.md,
  color: cssVars.colors.textPrimary,
};

export const conflictSuggestionStyle: CSSProperties = {
  fontSize: cssVars.fontSizes.sm,
  color: cssVars.colors.textPrimary,
  fontStyle: 'italic',
};

export const conflictMatchesStyle: CSSProperties = {
  display: 'flex',
  gap: cssVars.spacing.xs,
  flexWrap: 'wrap',
  marginTop: cssVars.spacing.xs,
};

export const matchBadgeStyle: CSSProperties = {
  maxWidth: '100%',
  overflowWrap: 'anywhere',
  fontSize: cssVars.fontSizes.sm,
  color: cssVars.colors.textSecondary,
  backgroundColor: cssVars.colors.surface,
  padding: `${cssVars.spacing.xs} ${cssVars.spacing.sm}`,
  borderRadius: cssVars.borderRadius.sm,
  border: `${cssVars.borderWidth.thin} solid ${cssVars.colors.border}`,
};

export const emptyStateStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  padding: cssVars.spacing.xl,
  textAlign: 'center',
  color: cssVars.colors.textSecondary,
  fontSize: cssVars.fontSizes.md,
};
