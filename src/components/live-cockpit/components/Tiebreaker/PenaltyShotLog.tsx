/** Eintragsliste des Strafstoßschießens („Treffer FC Nord, #7“, „Fehlschuss SC Ost“), neueste unten; begrenzte Höhe, scrollt zum neuesten Eintrag (@SL-103). */
import { useEffect, useRef, type CSSProperties, type ReactElement } from 'react';
import { cssVars } from '../../../../design-tokens';

const listeStil: CSSProperties = {
  width: '100%', margin: 0, padding: cssVars.spacing.md, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: cssVars.spacing.xs,
  background: cssVars.colors.surfaceDark, borderRadius: cssVars.borderRadius.md, fontSize: cssVars.fontSizes.sm, color: cssVars.colors.textPrimary,
  maxHeight: `calc(${cssVars.touchTargets.minimum} * 2)`, overflowY: 'auto', flexShrink: 0,
};

export function PenaltyShotLog({ eintraege, testId }: { eintraege: string[]; testId: string }): ReactElement {
  const ref = useRef<HTMLUListElement>(null);
  useEffect(() => { if (ref.current) { ref.current.scrollTop = ref.current.scrollHeight; } }, [eintraege.length]);
  return (
    <ul ref={ref} style={listeStil} data-testid={testId}>
      {eintraege.map((text, i) => <li key={i} data-testid={`${testId}-eintrag`}>{text}</li>)}
    </ul>
  );
}
