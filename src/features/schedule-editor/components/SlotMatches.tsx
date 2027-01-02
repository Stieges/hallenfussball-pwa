/**
 * Inhalt eines Rasterplatzes: ein Spiel wie bisher; mehrere Spiele untereinander mit einer Marke in Wort und Zeichen,
 * damit keines verdeckt ist (@ZP-124).
 */
import type { CSSProperties, ReactElement, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { StatusPille } from '../../../components/ui/atoms/StatusPille';
import { Icons } from '../../../components/ui/Icons';
import { cssVars } from '../../../design-tokens';
import type { Match } from '../../../types/tournament';

const stackStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: cssVars.spacing.sm,
  width: '100%',
  minWidth: 0,
  boxSizing: 'border-box',
  padding: cssVars.spacing.sm,
  border: `${cssVars.borderWidth.medium} solid ${cssVars.colors.warningSolid}`,
  borderRadius: cssVars.borderRadius.md,
};

interface SlotMatchesProps {
  matches: readonly Match[];
  renderMatch: (match: Match) => ReactNode;
}

export function SlotMatches({ matches, renderMatch }: SlotMatchesProps): ReactElement {
  const { t } = useTranslation('tournament');
  if (matches.length === 1) { return <>{renderMatch(matches[0])}</>; }
  return (
    <div style={stackStyle}>
      <div>
        <StatusPille ton="warn" symbol={<Icons.AlertTriangle size={16} />} data-testid="raster-doppelt">
          {matches.length === 2
            ? t('scheduleEditor.slot.doubleBooked')
            : t('scheduleEditor.slot.multiBooked', { count: matches.length })}
        </StatusPille>
      </div>
      {matches.map((match) => <div key={match.id}>{renderMatch(match)}</div>)}
    </div>
  );
}
