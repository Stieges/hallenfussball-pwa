/**
 * Marke eines Schusses in der Punktreihe des Strafstoß-Dialogs. Farbe nie allein: Treffer = Haken auf Füllung, Daneben = Kreuz mit
 * roter Umrandung, offen = gestrichelter Kreis, am Schuss = Ball mit Ring. Nur SVG-Symbole aus den UI-Bausteinen.
 */
import type { CSSProperties, ReactElement } from 'react';
import { cssVars } from '../../../../design-tokens';
import { Icons } from '../../../ui/Icons';
import { MatchIcons } from '../../../ui/IconsMatch';

export type PenaltyMarkState = 'scored' | 'missed' | 'open' | 'current';

const ICON_GROESSE = '68%';

function stilFuer(state: PenaltyMarkState): CSSProperties {
  const rand = cssVars.borderWidth.medium;
  switch (state) {
    case 'scored': return { background: cssVars.colors.primary, border: `${rand} solid ${cssVars.colors.primary}`, color: cssVars.colors.onPrimary };
    case 'missed': return { background: cssVars.colors.errorLight, border: `${rand} solid ${cssVars.colors.error}`, color: cssVars.colors.error };
    case 'current': return {
      border: `${rand} solid ${cssVars.colors.primary}`, color: cssVars.colors.primary,
      boxShadow: `0 0 0 ${rand} ${cssVars.colors.surfaceLight}, 0 0 0 calc(${rand} * 2) ${cssVars.colors.primary}`,
    };
    default: return { border: `${rand} dashed ${cssVars.colors.borderControl}`, color: cssVars.colors.textSecondary };
  }
}

interface PenaltyMarkProps {
  state: PenaltyMarkState;
  /** Beschriftung für Hilfstechnik (Team, Ergebnis, Nummer). */
  label: string;
  testId?: string;
  /** Kantenlänge (CSS-Länge); Vorgabe: die Größe der Punktreihe (`--penalty-mark`). */
  size?: string;
}

export function PenaltyMark({ state, label, testId, size = 'var(--penalty-mark)' }: PenaltyMarkProps): ReactElement {
  const stil: CSSProperties = {
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flex: 'none', boxSizing: 'border-box',
    width: size, height: size, borderRadius: cssVars.borderRadius.full, ...stilFuer(state),
  };
  return (
    <span role="img" aria-label={label} data-state={state} data-testid={testId} style={stil} aria-current={state === 'current' ? 'step' : undefined}>
      {state === 'scored' && <MatchIcons.Check size={ICON_GROESSE} />}
      {state === 'missed' && <Icons.X size={ICON_GROESSE} />}
      {state === 'current' && <MatchIcons.Ball size={ICON_GROESSE} />}
    </span>
  );
}
