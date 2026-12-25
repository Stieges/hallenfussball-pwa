/**
 * ShootoutProtocolRows (@SL-280): die Schüsse des Strafstoßschießens in der Ereignisliste (Sidebar und Handy-Blatt) – unter der Zeile
 * „Strafstoßschießen“, nach den Einträgen der Spielzeit, in Reihenfolge der Erfassung. Jeder Schuss nennt Ergebnis, Team und Nummer in
 * Worten („Treffer FC Nord, #7“); das Zeichen (Haken/Kreuz) steht nur dazu, Farbe allein trägt nichts. Reine Anzeige: kein Bearbeiten.
 * Schüsse eines durch Korrektur abgelösten Schießens stehen als „zurückgenommen“ (@EK-053).
 */
import type { CSSProperties, ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { cssVars } from '../../../design-tokens';
import type { ShootoutKickEntry } from '../../../core/models/LiveMatch';
import { useSportTerms } from '../../../hooks/useSportTerms';
import { PenaltyMark } from './Tiebreaker/PenaltyMark';
import { bindTrailingNumber } from './protocolText';
import { retractedMarkStyle, retractedRowStyle } from './protocolEntries';

export interface ShootoutProtocolRowsProps {
  kicks: readonly ShootoutKickEntry[];
  homeTeamId: string;
  homeTeamName: string;
  awayTeamName: string;
  variant: 'sidebar' | 'sheet';
}

const kopfStil: CSSProperties = {
  fontSize: cssVars.fontSizes.sm,
  fontWeight: cssVars.fontWeights.semibold,
  color: cssVars.colors.textSecondary,
  paddingTop: cssVars.spacing.sm,
};

export function ShootoutProtocolRows({ kicks, homeTeamId, homeTeamName, awayTeamName, variant }: ShootoutProtocolRowsProps): ReactElement | null {
  const { t } = useTranslation('cockpit');
  const { term } = useSportTerms(undefined);
  if (kicks.length === 0) {
    return null;
  }
  const zeileStil: CSSProperties = variant === 'sheet'
    ? {
        display: 'flex', alignItems: 'center', gap: cssVars.spacing.sm, padding: cssVars.spacing.md, minHeight: cssVars.touchTargets.primary,
        backgroundColor: cssVars.colors.surfaceElevated, border: `1px solid ${cssVars.colors.border}`, borderRadius: cssVars.borderRadius.md,
      }
    : { display: 'flex', alignItems: 'center', gap: cssVars.spacing.sm, padding: `${cssVars.spacing.sm} 0`, fontSize: cssVars.fontSizes.sm };
  const textStil: CSSProperties = { fontSize: cssVars.fontSizes.sm, color: cssVars.colors.textPrimary, minWidth: 0 };

  return (
    <div data-testid="event-shootout" style={{ display: 'flex', flexDirection: 'column', gap: variant === 'sheet' ? cssVars.spacing.xs : 0 }}>
      <div style={kopfStil} data-testid="event-shootout-heading">{term('events.penaltyShootout')}</div>
      {kicks.map((kick) => {
        const team = kick.teamId === homeTeamId ? homeTeamName : awayTeamName;
        const mitNummer = kick.shooterNumber !== undefined;
        const key = kick.scored ? (mitNummer ? 'trefferNr' : 'treffer') : (mitNummer ? 'fehlschussNr' : 'fehlschuss');
        const text = bindTrailingNumber(t(`strafstoss.eintrag.${key}`, { team, nummer: kick.shooterNumber }));
        return (
          <div
            key={kick.id} style={{ ...zeileStil, ...(kick.retracted ? { ...retractedRowStyle, textDecoration: 'none' } : {}) }} data-testid="event-shootout-kick" data-scored={kick.scored}
            aria-label={kick.retracted ? t('sidebar.retractedAria', { description: text }) : undefined}
          >
            <span aria-hidden="true" style={{ display: 'inline-flex' }}><PenaltyMark state={kick.scored ? 'scored' : 'missed'} label="" size={cssVars.iconSizes.md} /></span>
            {/* durchgestrichen ist nur der Schuss: die Zeile ist eine Flex-Zeile, ihr Strich liefe auch durch das Wort „zurückgenommen“ */}
            <span style={kick.retracted ? { ...textStil, textDecoration: retractedRowStyle.textDecoration } : textStil}>{text}</span>
            {kick.retracted && <span style={{ ...retractedMarkStyle, fontSize: textStil.fontSize }} data-testid="event-retracted-mark">{t('sidebar.retractedMark')}</span>}
          </div>
        );
      })}
    </div>
  );
}
