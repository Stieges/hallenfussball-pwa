/**
 * NeuBesetztMarke – kleine Marke „neu besetzt“ an einem Spiel der Finalrunde (@TM-070, @TM-071, @TM-165).
 *
 * Reine Anzeige ohne Bedienung; der Aufrufer entscheidet über Sichtbarkeit (`istNeuBesetztMarkiert`, nur Turnierleitung und Helfer, nie Zuschauer-Seite
 * oder Monitor) und liefert das Wort. Der Zustand steht nie nur in der Farbe: das Wort trägt die Bedeutung, ein Pfeil-Symbol (dekorativ) steht davor.
 * Töne wie die Info-Pille (`infoStrong` am Rand, `infoLight` als Tönung), Text in `textPrimary` für den Kontrast in beiden Themen. Bricht nie.
 */
import type { CSSProperties, ReactElement, ReactNode } from 'react';
import { cssVars } from '../../../design-tokens';

export interface NeuBesetztMarkeProps {
  children: ReactNode;
  testId?: string;
}

const markeStil: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  alignSelf: 'flex-start',
  gap: cssVars.spacing.xs,
  padding: `${cssVars.spacing.xs} ${cssVars.spacing.sm}`,
  border: `${cssVars.borderWidth.thin} solid ${cssVars.colors.infoStrong}`,
  borderRadius: cssVars.borderRadius.sm,
  background: cssVars.colors.infoLight,
  color: cssVars.colors.textPrimary,
  fontSize: cssVars.fontSizes.sm,
  fontWeight: cssVars.fontWeights.semibold,
  lineHeight: cssVars.lineHeights.bodySm,
  whiteSpace: 'nowrap',
};

export function NeuBesetztMarke({ children, testId }: NeuBesetztMarkeProps): ReactElement {
  return (
    <span style={markeStil} data-testid={testId} data-neu-besetzt="true">
      <span aria-hidden="true" style={{ color: cssVars.colors.infoStrong }}>↻</span>
      {children}
    </span>
  );
}
