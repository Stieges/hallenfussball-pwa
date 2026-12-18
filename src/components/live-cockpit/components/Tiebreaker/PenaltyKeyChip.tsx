/** Tasten-Hinweis oben rechts im Knopf (wie die Kürzel-Chips der Teamspalten, @SL-188, @SL-286); nur Bildschirmleser lesen `aria-keyshortcuts` am Knopf. */
import type { CSSProperties, ReactElement } from 'react';
import { cssVars } from '../../../../design-tokens';

const chipStil: CSSProperties = {
  position: 'absolute', top: cssVars.spacing.xs, right: cssVars.spacing.xs, minWidth: cssVars.spacing.lg, boxSizing: 'border-box', textAlign: 'center',
  padding: `0 ${cssVars.spacing.xs}`, border: `${cssVars.borderWidth.thin} solid currentColor`,
  borderRadius: cssVars.borderRadius.sm, fontFamily: 'inherit', fontSize: cssVars.fontSizes.labelMd, fontWeight: cssVars.fontWeights.bold, lineHeight: 'normal',
  color: 'inherit', // Schriftfarbe aus dem Knopf: auf hellem wie dunklem Sekundärknopf lesbar (Kontrast wie die Knopfbeschriftung)
};

export function PenaltyKeyChip({ taste, testId }: { taste: string; testId: string }): ReactElement {
  return <kbd aria-hidden="true" data-testid={testId} style={chipStil}>{taste}</kbd>;
}
