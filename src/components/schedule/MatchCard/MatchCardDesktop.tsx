/**
 * MatchCardDesktop - Horizontal row layout for desktop schedule view
 *
 * Row-based layout for desktop:
 * ┌──────────────────────────────────────────────────────────────────────┐
 * │ 09:00 │ Feld 1 │ [AVA] Team A      ┌────┐      Team B [AVA] │ Gr. A │
 * └──────────────────────────────────────────────────────────────────────┘
 *
 * Features:
 * - Hover states for row and result
 * - Click on row → Expand for editing
 * - Click on result → Status-specific action
 * - Ergebnis waagerecht: "2:2 (4:3 i. E.)", "3:2 n. V." (@OB-064), Sieger fett
 */

import { type CSSProperties, useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { cssVars } from '../../../design-tokens'
import type { MatchCardStatus } from './MatchCardScore';
import { MatchCardSides } from './MatchCardSides';
import { MatchCardSidesSymmetric } from './MatchCardSidesSymmetric';
import { formatTime } from './utils';
import { MatchStatusBadge } from '../../ui/molecules/MatchStatusBadge';
import { RefereeTeam } from '../../ui/atoms/RefereeTeam';
import type { MatchBadgeModel, SpectatorClock, ViewMatchStatus } from '../../../core/view';
import type { ResultFigures } from '../matchResult';
import type { TeamLogo, TeamColors } from '../../../types/tournament';
import { MatchMenuSlot, OriginalTimeNote } from '../MatchTimeShiftSlots';
import { useBreakpoint } from '../../../hooks/useBreakpoint';
import { useMatchMenuColumn } from '../matchTimeShiftContext';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface Team {
  id: string;
  name: string;
  logo?: TeamLogo;
  colors?: TeamColors;
}

export interface MatchCardDesktopProps {
  /** Unique match ID */
  matchId: string;
  /** Match number (for display) */
  matchNumber?: number;
  /** Scheduled time (ISO string or formatted) */
  scheduledTime?: string;
  /** Field number */
  field?: number;
  /** Group label */
  group?: string;
  /** Referee name */
  referee?: string;
  /** „Teams pfeifen“ (@W3-055): Teamname statt Nummer; leer = niemand, die Spalte bleibt gleich breit */
  refereeTeam?: string;
  /** Whether to show group label (hide for single-group tournaments) */
  showGroupLabel?: boolean;
  /** Home team */
  homeTeam: Team;
  /** Away team */
  awayTeam: Team;
  /** Tore, Strafstoß und Sieger (`resultFigures`); `null` für ein geplantes Spiel */
  result?: ResultFigures | null;
  /** Match status */
  status: MatchCardStatus;
  clock?: SpectatorClock | null; // Restzeit beim Stand (@ZM-162)
  viewStatus?: ViewMatchStatus; // Fachlicher Status der Ansicht (ausgefallen, gewertet), @ZM-104
  badge?: MatchBadgeModel; // Abzeichen der Ansicht (@OB-065)
  /** Callback when row is clicked */
  onRowClick?: () => void;
  /** Callback when score circle is clicked */
  onCircleClick?: () => void;
  /** Whether row is in expanded state */
  isExpanded?: boolean;
  /** Expand content (rendered below row) */
  expandContent?: React.ReactNode;
  /** Disable interactions */
  disabled?: boolean;
  /** Whether the match has events (goals, cards, etc.) - shows chevron indicator */
  hasEvents?: boolean;
  /** Zuschauer-Seite (@ZM-218): zwei gleich breite Hälften um den Stand, Pfeil am Zeilenende; die Turnierleitung behält ihre Zeile */
  symmetric?: boolean;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export const MatchCardDesktop: React.FC<MatchCardDesktopProps> = ({
  matchId,
  matchNumber,
  scheduledTime,
  field,
  group,
  referee,
  refereeTeam,
  showGroupLabel = true,
  homeTeam,
  awayTeam,
  result = null,
  status,
  clock,
  viewStatus,
  badge,
  onRowClick,
  onCircleClick,
  isExpanded = false,
  expandContent,
  disabled = false,
  hasEvents = false,
  symmetric = false,
}) => {
  const { t } = useTranslation('tournament');
  const [isHovered, setIsHovered] = useState(false);
  const menuSpalte = useMatchMenuColumn();
  const { width } = useBreakpoint();

  const isLive = status === 'running';

  // ---------------------------------------------------------------------------
  // Event Handlers
  // ---------------------------------------------------------------------------

  const handleRowClick = useCallback(
    (e: React.MouseEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest('[data-score-circle]') || target.closest('[data-expand-content]')) {
        return;
      }

      if (!disabled && onRowClick) {
        onRowClick();
      }
    },
    [disabled, onRowClick]
  );

  const handleCircleClick = useCallback(() => {
    if (!disabled && onCircleClick) {
      onCircleClick();
    }
  }, [disabled, onCircleClick]);

  // ---------------------------------------------------------------------------
  // Styles
  // ---------------------------------------------------------------------------

  const containerStyle: CSSProperties = {
    borderRadius: cssVars.borderRadius.md,
    overflow: 'hidden',
    border: `${cssVars.borderWidth.thin} solid ${isLive ? cssVars.colors.borderActive : cssVars.colors.border}`,
  };

  // Platz für Teamnamen: die Zeile der Leitung hält ihn auch leer (Spalten bündig); die Zuschauer-Hälften brauchen das nicht
  const teamSpalte = refereeTeam !== undefined && !(symmetric && refereeTeam === '');
  // Hälften mit Teamnamen am Tablet und kleinen Laptop: Feld und Schiedsrichter stehen unter Uhrzeit bzw. Abzeichen, nebeneinander
  // überdecken sie den Heimnamen (@W3-055). Die eine Spalte: ab 1024 px so breit wie sonst die Uhrzeit, darunter schmaler.
  const gestapelt = symmetric && teamSpalte && width >= 768 && width < 1280;
  const schmal = gestapelt && width < 1024; // dann gehört der Platz neben dem Gast dem Namen: „Gr. A“ steht links unter dem Feld
  const hasFieldColumn = field !== undefined || Boolean(matchNumber && matchNumber > 0 && (Boolean(referee) || teamSpalte));
  const rowStyle: CSSProperties = {
    display: 'grid',
    // Spalten wie Zellen: ohne Feld-Spalte (ein Feld, @ZP-116) eine weniger, mit Menü ⋮ eine mehr (@ZP-122); sonst bricht die Zeile um
    gridTemplateColumns: symmetric
      ? 'minmax(0, 1fr) auto minmax(0, 1fr)'
      : ['auto', hasFieldColumn && 'auto', '1fr auto 1fr auto', menuSpalte && 'auto'].filter(Boolean).join(' '),
    alignItems: 'center',
    gap: schmal ? cssVars.spacing.sm : cssVars.spacing.md,
    padding: `${cssVars.spacing.sm} ${cssVars.spacing.md}`,
    // Nur `background` (nie zusammen mit `backgroundColor`): sonst warnt React beim Wechsel des Zustands (Hover, laufend)
    background: isLive
      ? `linear-gradient(135deg, ${cssVars.colors.primaryMedium}, ${cssVars.colors.surface})`
      : isHovered && !disabled
        ? cssVars.colors.surfaceHover
        : cssVars.colors.surface,
    cursor: disabled ? 'default' : 'pointer',
    transition: 'background-color 0.15s ease',
  };

  // Zuschauer-Seite: die Zellen in den Hälften schrumpfen nie; die Turnierleitung behält ihre Zeile unverändert
  const schrumpfNie: CSSProperties = symmetric ? { flexShrink: 0 } : {};

  const timeStyle: CSSProperties = {
    fontSize: cssVars.fontSizes.sm,
    fontWeight: cssVars.fontWeights.medium,
    color: isLive ? cssVars.colors.primary : cssVars.colors.textSecondary,
    fontVariantNumeric: 'tabular-nums',
    ...schrumpfNie,
    // fest: Uhrzeit und Abzeichen teilen die Spalte, die Feld-Spalte steht in jeder Zeile gleich (@OB-065). In den Hälften der
    // Vorschau mit Teamnamen ohne Abzeichen nur so breit wie die Uhrzeit, sonst bleibt dem Heim-Team zu wenig Platz (@W3-055)
    width: gestapelt ? undefined : symmetric && teamSpalte && badge?.kind !== 'badge' ? '5em' : '11em',
  };

  const fieldStyle: CSSProperties = {
    fontSize: cssVars.fontSizes.sm,
    color: cssVars.colors.textSecondary,
    ...schrumpfNie,
    minWidth: cssVars.touchTargets.primary,
    // Teamnamen: feste Breite je Fensterbreite, sonst rücken die Teamspalten von Zeile zu Zeile (@W3-055); schmal bei 768 px,
    // 15em bei 1024 px (langer Name in zwei Zeilen), 16em darüber
    ...(teamSpalte && !gestapelt ? { width: 'clamp(7em, calc(37.5vw - 17em), 16em)' } : {}),
  };

  const groupStyle: CSSProperties = {
    fontSize: cssVars.fontSizes.xs,
    color: cssVars.colors.textSecondary,
    ...schrumpfNie,
    ...(schmal ? {} : { textAlign: 'right', minWidth: cssVars.touchTargets.minimum }),
  };

  const expandStyle: CSSProperties = {
    borderTop: `${cssVars.borderWidth.thin} solid ${cssVars.colors.border}`,
    backgroundColor: cssVars.colors.surfaceVariant,
    padding: cssVars.spacing.md,
  };

  const timeCell = (
    <div style={timeStyle} data-testid={`match-row-time-${matchId}`}>
      {badge?.kind === 'badge'
        ? <MatchStatusBadge model={badge} size="row" testId={isLive ? `match-row-live-${matchId}` : undefined} />
        : formatTime(scheduledTime)}
      <OriginalTimeNote matchId={matchId} />
    </div>
  );

  // Field – bei einem Feld (ohne Feldangabe) steht keine Spalte, nur der Schiedsrichter behält seinen Platz (@ZP-116)
  const fieldCell = hasFieldColumn && (
    <div style={fieldStyle}>
      {field !== undefined ? t('matchCard.field', { field }) : ''}
      {matchNumber && matchNumber > 0 && referee && (
        <div style={{ fontSize: cssVars.fontSizes.xs, color: cssVars.colors.textMuted }}>{t('matchCard.refereeSR', { referee })}</div>
      )}
      {refereeTeam && (
        <div style={{ fontSize: cssVars.fontSizes.xs, color: cssVars.colors.textMuted }}><RefereeTeam team={refereeTeam} matchId={matchId} /></div>
      )}
    </div>
  );

  const groupCell = (
    <div style={groupStyle}>
      {showGroupLabel && group && group !== 'all' ? t('matchCard.groupShort', { group }) : ''}
    </div>
  );
  // Die Zeile der Turnierleitung hält die Menü-Spalte auch dann, wenn ein Spiel kein Menü hat (gleiche Spalten je Zeile)
  const menuCell = menuSpalte && !symmetric ? <div><MatchMenuSlot matchId={matchId} /></div> : <MatchMenuSlot matchId={matchId} />;

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------

  return (
    <div style={containerStyle}>
      <div
        style={rowStyle}
        onClick={handleRowClick}
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
        // Artikel wie die Karte auf dem Handy: `role="row"` verlangt Tabellenzellen und eine Tabelle darüber (axe aria-required-children, Durchsicht Z16)
        role="article"
        // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing -- Empty matchNumber should display as empty
        aria-label={t('matchCard.ariaLabel', { matchNumber: matchNumber || '', homeTeam: homeTeam.name, awayTeam: awayTeam.name })}
      >
        {symmetric ? (
          <MatchCardSidesSymmetric
            matchId={matchId} homeTeam={homeTeam} awayTeam={awayTeam} result={result} status={status} clock={clock}
            viewStatus={viewStatus} onCircleClick={handleCircleClick} disabled={disabled} hasEvents={hasEvents} isExpanded={isExpanded}
            leading={gestapelt
              ? <div style={{ flexShrink: 0, width: schmal ? '7em' : '11em', display: 'flex', flexDirection: 'column', gap: cssVars.spacing.xs, fontSize: cssVars.fontSizes.sm }}>{timeCell}{fieldCell}{schmal && groupCell}</div>
              : <>{timeCell}{fieldCell}</>}
            trailing={<>{!schmal && groupCell}{menuCell}</>} schmal={schmal}
          />
        ) : (
          <>
            {timeCell}
            {fieldCell}
            <MatchCardSides
              matchId={matchId} homeTeam={homeTeam} awayTeam={awayTeam} result={result} status={status} clock={clock}
              viewStatus={viewStatus} onCircleClick={handleCircleClick} disabled={disabled} hasEvents={hasEvents} isExpanded={isExpanded}
            />
            {groupCell}
            {menuCell}
          </>
        )}
      </div>

      {/* Expand Content */}
      {isExpanded && expandContent && (
        <div style={expandStyle} data-expand-content>
          {expandContent}
        </div>
      )}

    </div>
  );
};

export default MatchCardDesktop;
