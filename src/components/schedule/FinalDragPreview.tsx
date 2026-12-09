/**
 * FinalDragPreview - die schwebende Zeile, die beim Tauschen eines Finalspiels unter dem Finger/Zeiger hängt (@ZP-100).
 */
import { useTranslation } from 'react-i18next';
import { cssVars, shadowSemantics } from '../../design-tokens';
import type { ScheduledMatch } from '../../core/generators';
import { Versus } from '../ui/atoms';
import { sideName, type SideContext } from './matchSides';
import { finalMatchLabel } from './finalMatchLabel';

export const FinalDragPreview: React.FC<{ match: ScheduledMatch; sides: SideContext }> = ({ match: activeMatch, sides }) => {
  const { t } = useTranslation('tournament');
  return (
    <div style={{
      backgroundColor: cssVars.colors.surface,
      boxShadow: shadowSemantics.dialog,
      borderRadius: cssVars.borderRadius.md,
      border: `3px solid ${cssVars.colors.accent}`,
      padding: `${cssVars.spacing.sm} ${cssVars.spacing.md}`,
      display: 'flex',
      alignItems: 'center',
      gap: cssVars.spacing.md,
      minWidth: '400px',
      cursor: 'grabbing',
    }}>
      <span style={{ color: cssVars.colors.accent, fontSize: cssVars.fontSizes.xl }}>⋮⋮</span>
      <span style={{ fontWeight: cssVars.fontWeights.bold, color: cssVars.colors.accent }}>
        #{activeMatch.matchNumber}
      </span>
      <span style={{
        backgroundColor: cssVars.colors.accent,
        color: cssVars.colors.background,
        padding: `2px ${cssVars.spacing.sm}`,
        borderRadius: cssVars.borderRadius.sm,
        fontSize: cssVars.fontSizes.xs,
        fontWeight: cssVars.fontWeights.semibold,
      }}>
        {finalMatchLabel(activeMatch, sides, t)}
      </span>
      <span style={{ color: cssVars.colors.textSecondary }}>{activeMatch.time}</span>
      <span style={{ fontWeight: cssVars.fontWeights.semibold, flex: 1 }}>
        {sideName(activeMatch, 'A', sides)} <span style={{ color: cssVars.colors.textMuted }}><Versus /></span> {sideName(activeMatch, 'B', sides)}
      </span>
    </div>
  );
};
