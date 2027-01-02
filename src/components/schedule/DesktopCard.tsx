/**
 * DesktopCard - Desktop card for normal view (no DnD)
 *
 * Extracted from GroupStageSchedule.tsx for better maintainability.
 * Wraps MatchCardDesktop with expand functionality.
 */

import { type CSSProperties } from 'react';
import { cssVars } from '../../design-tokens'
import { ScheduledMatch } from '../../core/generators';
import type { SpectatorClock } from '../../core/view';
import type { ScheduleSource } from './scheduleSource';
import { refereeProps } from '../../core/models/refereeDisplay';
import type { RefereeConfig } from '../../types/tournament';
import { isSingleGroupId } from '../../core/models/standingsGroups';
import { getGroupShortCode } from '../../utils/displayNames';
import { buildSideContext, matchHeading, matchViewOf, sideDisplay, type SideContext } from './matchSides';
import { resultFigures } from './matchResult';
import { MatchCardDesktop, type MatchCardStatus } from './MatchCard';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface DesktopCardProps {
  /** Match data */
  match: ScheduledMatch;
  /** Current match status */
  status: MatchCardStatus;
  /** Whether card is expanded */
  isExpanded: boolean;
  /** Tournament data for group name resolution */
  tournament?: ScheduleSource;
  /** Schiedsrichter-Einstellung: „Teams pfeifen“ zeigt den Teamnamen (@W3-055) */
  refereeConfig?: RefereeConfig;
  /** Kontext der Spielseiten-Anzeige (Teams, Vorgängerspiele); ohne Angabe aus `tournament` gebaut */
  sideContext?: SideContext;
  /** Whether to show group label (hide for single-group tournaments) */
  showGroupLabel?: boolean;
  /** Feld in der Karte nennen (@ZP-116): false bei einem Feld */
  showFieldLabel?: boolean;
  /** Callback when card body is clicked */
  onCardClick: (matchId: string) => void;
  /** Callback when score circle is clicked */
  onCircleClick: (matchId: string) => void;
  /** Render function for expand content */
  renderExpandContent: (match: ScheduledMatch) => React.ReactNode;
  /** Whether the match has events (goals, cards, etc.) - shows chevron indicator */
  hasEvents?: boolean;
  /** Zuschauer-Seite: symmetrische Zeile (@ZM-218) */
  symmetric?: boolean;
  /** Restzeit eines laufenden Spiels beim Stand (@ZM-162) */
  clock?: SpectatorClock | null;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export const DesktopCard: React.FC<DesktopCardProps> = ({
  match,
  status,
  isExpanded,
  tournament,
  refereeConfig,
  sideContext,
  showGroupLabel = true,
  showFieldLabel = true,
  onCardClick,
  onCircleClick,
  renderExpandContent,
  hasEvents = false,
  symmetric = false,
  clock,
}) => {
  const sides = sideContext ?? buildSideContext(tournament, [match]);
  const matchView = matchViewOf(sides, match.id);

  // ---------------------------------------------------------------------------
  // Styles
  // ---------------------------------------------------------------------------

  const containerStyle: CSSProperties = {
    marginBottom: cssVars.spacing.sm,
  };

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------

  return (
    <div style={containerStyle} data-match-card>
      <MatchCardDesktop
        matchId={match.id}
        matchNumber={match.matchNumber}
        scheduledTime={match.time}
        field={showFieldLabel ? match.field : undefined}
        {...refereeProps(refereeConfig, tournament?.teams, match.referee)}
        group={matchHeading(match, sides) ?? (match.group && !isSingleGroupId(match.group) ? getGroupShortCode(match.group, tournament) : undefined)}
        showGroupLabel={showGroupLabel}
        homeTeam={sideDisplay(match, 'A', sides)}
        awayTeam={sideDisplay(match, 'B', sides)}
        result={resultFigures(matchView?.score, status)}
        status={status}
        clock={clock}
        viewStatus={matchView?.status}
        badge={matchView?.badge}
        onRowClick={() => onCardClick(match.id)}
        onCircleClick={() => onCircleClick(match.id)}
        isExpanded={isExpanded}
        expandContent={renderExpandContent(match)}
        hasEvents={hasEvents}
        symmetric={symmetric}
      />
    </div>
  );
};

export default DesktopCard;
