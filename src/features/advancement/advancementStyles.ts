/** Stile des Dialogs „Weiterkommen festlegen“ (nur Tokens). */
import type { CSSProperties } from 'react';
import { cssVars } from '../../design-tokens';

export const title: CSSProperties = { margin: 0, padding: `${cssVars.spacing.lg} ${cssVars.spacing.lg} ${cssVars.spacing.sm}`, fontSize: cssVars.fontSizes.xl, fontWeight: cssVars.fontWeights.bold, color: cssVars.colors.textPrimary, overflowWrap: 'break-word' };
export const body: CSSProperties = { padding: `${cssVars.spacing.sm} ${cssVars.spacing.lg} ${cssVars.spacing.lg}`, display: 'flex', flexDirection: 'column', gap: cssVars.spacing.md };
export const column: CSSProperties = { display: 'flex', flexDirection: 'column', gap: cssVars.spacing.sm };
export const question: CSSProperties = { margin: 0, fontSize: cssVars.fontSizes.lg, fontWeight: cssVars.fontWeights.semibold, color: cssVars.colors.textPrimary };
export const text: CSSProperties = { margin: 0, fontSize: cssVars.fontSizes.md, color: cssVars.colors.textPrimary, overflowWrap: 'break-word' };
export const muted: CSSProperties = { ...text, color: cssVars.colors.textSecondary };
export const hint: CSSProperties = { ...muted, fontSize: cssVars.fontSizes.sm };
export const fieldLabel: CSSProperties = { ...text, fontWeight: cssVars.fontWeights.semibold };
export const field: CSSProperties = { width: '100%', boxSizing: 'border-box', minHeight: cssVars.touchTargets.primary, padding: cssVars.spacing.md, border: `${cssVars.borderWidth.thin} solid ${cssVars.colors.borderControl}`, borderRadius: cssVars.borderRadius.md, fontSize: cssVars.fontSizes.lg, fontFamily: 'inherit', background: cssVars.colors.background, color: cssVars.colors.textPrimary, resize: 'vertical' };
export const primaryHeight: CSSProperties = { minHeight: cssVars.touchTargets.primary };
export const choice: CSSProperties = { minHeight: cssVars.touchTargets.primary, whiteSpace: 'normal', padding: `${cssVars.spacing.sm} ${cssVars.spacing.md}`, textWrap: 'balance' };
export const choiceActive: CSSProperties = { ...choice, borderColor: cssVars.colors.primary, borderWidth: cssVars.borderWidth.medium, borderStyle: 'solid', background: cssVars.colors.primarySubtle };
export const choiceLabel: CSSProperties = { overflowWrap: 'break-word', minWidth: 0 };
export const link: CSSProperties = { display: 'inline-flex', alignItems: 'center', alignSelf: 'flex-start', minHeight: cssVars.touchTargets.minimum, color: cssVars.colors.textPrimary, fontWeight: cssVars.fontWeights.semibold };
