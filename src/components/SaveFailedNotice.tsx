/**
 * @TM-252: stehender Hinweis, solange eine Änderung nicht auf dem Gerät gespeichert ist; der Inhalt darunter bleibt bedienbar.
 * Bleibt beim Rollen oben stehen: ein Ergebnis wird oft weit unten im Spielplan eingetragen.
 */
import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { cssVars } from '../design-tokens';
import { useSaveFailed } from '../hooks/saveFailure';
import { InlineNotice } from './ui/molecules/InlineNotice';

const wrapperStyle: CSSProperties = {
  position: 'sticky',
  zIndex: cssVars.zIndex.raised,
  background: cssVars.colors.background,
  padding: `${cssVars.spacing.sm} ${cssVars.spacing.md}`,
};

export function SaveFailedNotice({ tournamentId, top = 0 }: { tournamentId: string; /** Höhe eines fest stehenden Kopfs darüber. */ top?: number | string }) {
  const { t } = useTranslation('common');
  if (!useSaveFailed(tournamentId)) {
    return null;
  }
  return (
    <div style={{ ...wrapperStyle, top }}>
      <InlineNotice tone="error" data-testid="save-failed-notice">{t('save.failed')}</InlineNotice>
    </div>
  );
}
