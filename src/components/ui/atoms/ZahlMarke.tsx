/**
 * Runde Zahl (zuerst für die „Offenen Punkte“: Knopf und Abschnittsköpfe): im Warnton, bei 0 im Ton „erledigt“ (Haken-Grün). Reine Anzeige;
 * die Zahl trägt allein das Wort daneben bzw. der Lesetext des Aufrufers, die Farbe ist nur Beigabe (VISUAL-DESIGN § 7).
 */
import type { CSSProperties, ReactElement } from 'react';
import { cssVars } from '../../../design-tokens';

export interface ZahlMarkeProps {
  zahl: number;
  /** Dünner Rand (Cockpit-Kopf, @FU-132: unauffällig). */
  dezent?: boolean;
  /** Von Vorlesehilfen übergehen, wenn der Aufrufer die Zahl schon im Namen nennt. */
  versteckt?: boolean;
  'data-testid'?: string;
}

export function ZahlMarke({ zahl, dezent = false, versteckt = false, 'data-testid': testId }: ZahlMarkeProps): ReactElement {
  const erledigt = zahl === 0;
  const stil: CSSProperties = {
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center', boxSizing: 'border-box', flex: 'none',
    minWidth: cssVars.spacing.lg, height: cssVars.spacing.lg, padding: `0 ${cssVars.spacing.xs}`, borderRadius: cssVars.borderRadius.full,
    border: `${dezent ? cssVars.borderWidth.thin : cssVars.borderWidth.medium} solid ${erledigt ? cssVars.colors.primary : cssVars.colors.warningBorder}`,
    background: erledigt ? cssVars.colors.primaryLight : cssVars.colors.warningLight, color: cssVars.colors.textPrimary,
    fontSize: cssVars.fontSizes.md, fontWeight: cssVars.fontWeights.extrabold, fontVariantNumeric: 'tabular-nums',
  };
  return <span style={stil} data-testid={testId} {...(versteckt ? { 'aria-hidden': true } : {})}>{zahl}</span>;
}
