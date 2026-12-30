/**
 * Ergebnis der Rasterkarte (@OB-097): Endstand samt Verlängerung aus `matchFinalScore`, darunter klein derselbe Zusatz wie in
 * der Liste („n. V.“, Strafstoßschießen in Klammern). Die Zeilen sind eng gesetzt, damit die Karte nicht höher wird.
 */
import React from 'react';
import { useTranslation } from 'react-i18next';
import { resultFigures, tableResultExtra, tableResultExtraTerms } from '../../../components/schedule/matchResult';
import { Versus } from '../../../components/ui/atoms';
import { isMatchInProgress, matchFinalScore } from '../../../core/view';
import { cssVars } from '../../../design-tokens';
import type { Match } from '../../../types/tournament';

const boxStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  padding: `0 ${cssVars.spacing.md}`,
  backgroundColor: cssVars.colors.background,
  borderRadius: cssVars.borderRadius.sm,
  border: `1px solid ${cssVars.colors.border}`,
  flexShrink: 0,
};

/** Ohne Zusatz etwas Luft um die Zahlen; mit Zusatz enge Zeilen mit Luft über den Ziffern, die ins Polster der Namenszeile ragen – die Karte wird nicht höher. */
const plainBoxStyle: React.CSSProperties = { ...boxStyle, padding: `${cssVars.spacing.xs} ${cssVars.spacing.md}` };
const extraBoxStyle: React.CSSProperties = {
  ...boxStyle,
  paddingTop: cssVars.spacing.xs,
  margin: `calc(-1 * ${cssVars.spacing.sm}) 0 calc(-1 * ${cssVars.spacing.xs})`,
};
const tightLineStyle: React.CSSProperties = { lineHeight: cssVars.lineHeights.bodySm };

const scoreStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'baseline',
  gap: cssVars.spacing.xs,
  fontSize: cssVars.fontSizes.lg,
  fontWeight: cssVars.fontWeights.bold,
  color: cssVars.colors.textPrimary,
  fontVariantNumeric: 'tabular-nums',
};

const separatorStyle: React.CSSProperties = {
  fontSize: cssVars.fontSizes.md,
  color: cssVars.colors.textMuted,
  fontWeight: cssVars.fontWeights.medium,
};

const extraStyle: React.CSSProperties = {
  fontSize: cssVars.fontSizes.xs,
  color: cssVars.colors.textSecondary,
  whiteSpace: 'nowrap',
  lineHeight: cssVars.lineHeights.bodySm,
};

const versusStyle: React.CSSProperties = {
  fontSize: cssVars.fontSizes.sm,
  fontWeight: cssVars.fontWeights.medium,
  color: cssVars.colors.textMuted,
  padding: `0 ${cssVars.spacing.sm}`,
  flexShrink: 0,
};

export const DraggableMatchScore: React.FC<{ match: Match }> = ({ match }) => {
  const { t } = useTranslation(['tournament', 'sport']);
  const status = match.matchStatus === 'skipped' ? 'skipped' : isMatchInProgress(match.matchStatus) ? 'running' : 'finished';
  const figures = resultFigures(matchFinalScore(match) ?? undefined, status);
  if (figures === null) {
    return <span style={versusStyle}><Versus /></span>;
  }
  const extra = tableResultExtra(figures, t);
  const terms = tableResultExtraTerms(figures, t);
  return (
    <div style={extra === undefined ? plainBoxStyle : extraBoxStyle} data-testid={`raster-result-${match.id}`}>
      <span style={extra === undefined ? scoreStyle : { ...scoreStyle, ...tightLineStyle }}>
        <span>{figures.goalsA}</span>
        <span style={separatorStyle}>:</span>
        <span>{figures.goalsB}</span>
      </span>
      {extra !== undefined && (
        <span style={extraStyle} role="note" title={terms?.long} aria-label={terms?.spoken}>{extra}</span>
      )}
    </div>
  );
};
