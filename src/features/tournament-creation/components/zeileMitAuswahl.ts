import { CSSProperties } from 'react';
import { cssVars } from '../../../design-tokens';

/** @OB-022: Zeile mit Auswahlknopf oder Häkchen – die ganze Zeile (Beschriftung) ist die Tippfläche, mindestens 44 hoch */
export const zeileMitAuswahl: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: cssVars.spacing.md,
  minHeight: cssVars.touchTargets.minimum,
  cursor: 'pointer',
};
