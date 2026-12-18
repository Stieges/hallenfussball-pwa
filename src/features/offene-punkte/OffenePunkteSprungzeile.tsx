/**
 * Sprungzeile „2 klären · 1 Folge“ am Handy (@TM-110): zwei Tasten in einer Zeile unter dem Sperr-Hinweis, jede führt direkt zu ihrem Abschnitt
 * der Ansicht (die Ansicht ist am Handy lang; ohne die Zeile müsste die Leitung bis zu den Folgen rollen). Die Zeile ist eine Navigation,
 * kein Umschalter: beide Abschnitte bleiben untereinander stehen.
 */
import type { CSSProperties, ReactElement } from 'react';
import { cssVars } from '../../design-tokens';
import { useLooseT } from '../klaerungsliste/useLooseT';
import type { Abschnitt } from './offenePunkteRoute';

export interface OffenePunkteSprungzeileProps {
  klaeren: number;
  folgen: number;
  onSpringe: (abschnitt: Abschnitt) => void;
}

const zeile: CSSProperties = { display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: cssVars.spacing.xs, padding: `0 ${cssVars.spacing.md}` };
const taste: CSSProperties = {
  minHeight: cssVars.touchTargets.minimum, minWidth: cssVars.touchTargets.minimum, padding: `0 ${cssVars.spacing.sm}`, background: 'transparent',
  border: 'none', color: cssVars.colors.textPrimary, fontFamily: 'inherit', fontSize: cssVars.fontSizes.md, fontWeight: cssVars.fontWeights.semibold,
  textDecoration: 'underline', textUnderlineOffset: cssVars.spacing.xs, cursor: 'pointer',
};

export function OffenePunkteSprungzeile({ klaeren, folgen, onSpringe }: OffenePunkteSprungzeileProps): ReactElement {
  const t = useLooseT();
  return (
    <nav style={zeile} aria-label={t('tournament:offenePunkte.sprung.aria')} data-testid="offene-punkte-sprungzeile">
      <button type="button" style={taste} onClick={() => onSpringe('klaeren')} data-testid="offene-punkte-sprung-klaeren">
        {t('tournament:offenePunkte.sprung.klaeren', { count: klaeren })}
      </button>
      {' '}
      <span aria-hidden="true">·</span>
      {' '}
      <button type="button" style={taste} onClick={() => onSpringe('folgen')} data-testid="offene-punkte-sprung-folgen">
        {t('tournament:offenePunkte.sprung.folgen', { count: folgen })}
      </button>
    </nav>
  );
}
