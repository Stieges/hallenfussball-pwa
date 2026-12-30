/**
 * Sprungzeile „2 klären · 1 Folge“ am Handy (@TM-110): zwei Tasten in einer Zeile unter dem Sperr-Hinweis, jede führt direkt zu ihrem Abschnitt
 * der Ansicht (die Ansicht ist am Handy lang; ohne die Zeile müsste die Leitung bis zu den Folgen rollen). Die Zeile ist eine Navigation,
 * kein Umschalter: beide Abschnitte bleiben untereinander stehen. Gibt es Klärungen (@LZ-102), steht dazwischen ihre Zahl.
 */
import type { CSSProperties, ReactElement } from 'react';
import { cssVars } from '../../design-tokens';
import { useLooseT } from '../klaerungsliste/useLooseT';
import type { Abschnitt } from './offenePunkteRoute';

export interface OffenePunkteSprungzeileProps {
  klaeren: number;
  folgen: number;
  konflikte?: number;
  onSpringe: (abschnitt: Exclude<Abschnitt, 'festlegen'>) => void;
}

const zeile: CSSProperties = { display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: cssVars.spacing.xs, padding: `0 ${cssVars.spacing.md}` };
const taste: CSSProperties = {
  minHeight: cssVars.touchTargets.minimum, minWidth: cssVars.touchTargets.minimum, padding: `0 ${cssVars.spacing.sm}`, background: 'transparent',
  border: 'none', color: cssVars.colors.textPrimary, fontFamily: 'inherit', fontSize: cssVars.fontSizes.md, fontWeight: cssVars.fontWeights.semibold,
  textDecoration: 'underline', textUnderlineOffset: cssVars.spacing.xs, cursor: 'pointer',
};

const ohneZiel: CSSProperties = { ...taste, display: 'inline-flex', alignItems: 'center', textDecoration: 'none', color: cssVars.colors.textSecondary };

/** Ein Teil der Zeile: Taste, solange etwas offen ist; mit 0 nur Text (die Taste führte in einen leeren Abschnitt, N7). */
function Teil({ anzahl, text, onSpringe, testId }: { anzahl: number; text: string; onSpringe: () => void; testId: string }): ReactElement {
  return anzahl > 0
    ? <button type="button" style={taste} onClick={onSpringe} data-testid={testId}>{text}</button>
    : <span style={ohneZiel} data-testid={`${testId}-leer`}>{text}</span>;
}

export function OffenePunkteSprungzeile({ klaeren, folgen, konflikte = 0, onSpringe }: OffenePunkteSprungzeileProps): ReactElement {
  const t = useLooseT();
  return (
    <nav style={zeile} aria-label={t('tournament:offenePunkte.sprung.aria')} data-testid="offene-punkte-sprungzeile">
      <Teil anzahl={klaeren} text={t('tournament:offenePunkte.sprung.klaeren', { count: klaeren })} onSpringe={() => onSpringe('klaeren')} testId="offene-punkte-sprung-klaeren" />
      {' '}
      <span aria-hidden="true">·</span>
      {' '}
      {konflikte > 0 && (
        <>
          <Teil anzahl={konflikte} text={t('tournament:offenePunkte.sprung.konflikte', { count: konflikte })} onSpringe={() => onSpringe('konflikte')} testId="offene-punkte-sprung-konflikte" />
          {' '}
          <span aria-hidden="true">·</span>
          {' '}
        </>
      )}
      <Teil anzahl={folgen} text={t('tournament:offenePunkte.sprung.folgen', { count: folgen })} onSpringe={() => onSpringe('folgen')} testId="offene-punkte-sprung-folgen" />
    </nav>
  );
}
