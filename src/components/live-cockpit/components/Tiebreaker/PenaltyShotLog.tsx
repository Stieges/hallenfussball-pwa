/** Eintragsliste des Strafstoßschießens („Treffer FC Nord, #7“, „Fehlschuss SC Ost“), neueste unten (@SL-103). */
import type { CSSProperties, ReactElement } from 'react';
import { cssVars } from '../../../../design-tokens';

const listeStil: CSSProperties = {
  width: '100%', margin: 0, padding: cssVars.spacing.md, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: cssVars.spacing.xs,
  background: cssVars.colors.surfaceDark, borderRadius: cssVars.borderRadius.md, fontSize: cssVars.fontSizes.sm, color: cssVars.colors.textPrimary,
};

export function PenaltyShotLog({ eintraege, testId }: { eintraege: string[]; testId: string }): ReactElement {
  return (
    <ul style={listeStil} data-testid={testId}>
      {eintraege.map((text, i) => <li key={i} data-testid={`${testId}-eintrag`}>{text}</li>)}
    </ul>
  );
}
