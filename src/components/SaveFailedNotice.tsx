/**
 * @TM-252: stehender Hinweis, solange eine Änderung nicht auf dem Gerät gespeichert ist; der Inhalt darunter bleibt bedienbar.
 * Bleibt beim Rollen oben stehen: ein Ergebnis wird oft weit unten im Spielplan eingetragen.
 */
import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { cssVars } from '../design-tokens';
import { useSaveFailure } from '../hooks/saveFailure';
import { InlineNotice } from './ui/molecules/InlineNotice';

const wrapperStyle: CSSProperties = {
  position: 'sticky',
  zIndex: cssVars.zIndex.raised,
  background: cssVars.colors.background,
  padding: `${cssVars.spacing.sm} ${cssVars.spacing.md}`,
};

// Die erste Textzeile ist so hoch wie das Warnzeichen, beide stehen damit auf einer Höhe.
const textStyle: CSSProperties = { lineHeight: cssVars.iconSizes.sm };

export interface SaveFailedNoticeProps {
  tournamentId: string;
  /** Höhe eines fest stehenden Kopfs darüber. */
  top?: number | string;
  /** Breite der Spalte darunter (samt ihrem Seitenrand); ohne Angabe volle Breite. */
  columnWidth?: number;
}

export function SaveFailedNotice({ tournamentId, top = 0, columnWidth }: SaveFailedNoticeProps) {
  const { t } = useTranslation('common');
  const failure = useSaveFailure(tournamentId);
  if (failure === 'none') {
    return null;
  }
  const column: CSSProperties = columnWidth === undefined
    ? {}
    : { width: '100%', maxWidth: columnWidth, margin: '0 auto', paddingLeft: cssVars.spacing.lg, paddingRight: cssVars.spacing.lg };
  return (
    <div style={{ ...wrapperStyle, ...column, top }}>
      <InlineNotice tone="error" data-testid="save-failed-notice">
        <span style={textStyle}>{t(failure === 'full' ? 'save.failedFull' : 'save.failed')}</span>
      </InlineNotice>
    </div>
  );
}
