/**
 * SortableDesktopCard - Desktop card with DnD support for edit mode
 *
 * Extracted from GroupStageSchedule.tsx for better maintainability.
 * Uses horizontal layout with drag handle, conflict badge, and inline SR/Field controls.
 */

import { type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { cssVars, spacingSemantics } from '../../design-tokens'
import { ScheduledMatch } from '../../core/generators';
import type { ScheduleSource } from './scheduleSource';
import { buildSideContext, matchHeading, sideName, type SideContext } from './matchSides';
import { getGroupShortCode } from '../../utils/displayNames';
import type { MatchCardStatus } from './MatchCard';
import type { ScheduleConflict } from '../../features/schedule-editor/types';
import type { RefereeChoice } from './refereeChoices';
import { SwapWithButton } from './SwapWithButton';
import { Versus, WrapSelect } from '../ui/atoms';
import { SlashBreaks } from '../ui/atoms/TeamName';
import styles from './SortableDesktopCard.module.css';

/** Auswahl-Eintrag (Schiedsrichter aus `refereeChoices`, Feld) */
type SelectOption = RefereeChoice;

export interface SortableDesktopCardProps {
  /** Match data */
  match: ScheduledMatch;
  /** Current match status */
  status: MatchCardStatus;
  /** Displayed referee (from pending or actual) */
  displayedRef: number | null | undefined;
  /** Displayed field (from pending or actual) */
  displayedField: number | undefined;
  /** Whether there are unsaved changes */
  hasUnsavedChanges: boolean;
  /** Whether referee has pending changes */
  hasPendingRef: boolean;
  /** Whether field has pending changes */
  hasPendingField: boolean;
  /** Conflicts for this match */
  conflicts?: ScheduleConflict[];
  /** Whether in edit mode */
  editingSchedule: boolean;
  /** Whether match swapping is enabled */
  canSwap: boolean;
  /** Tournament data for group name resolution */
  tournament?: ScheduleSource;
  /** Kontext der Spielseiten-Anzeige (Teams, Vorgängerspiele); ohne Angabe aus `tournament` gebaut */
  sideContext?: SideContext;
  /** Whether to show group label (hide for single-group tournaments) */
  showGroupLabel?: boolean;
  /** Show referee selector */
  showReferees: boolean;
  /** Referee options for dropdown */
  refereeOptions: SelectOption[];
  /** Show field selector */
  showFields: boolean;
  /** Field options for dropdown */
  fieldOptions: SelectOption[];
  /** Callback when referee changes */
  onRefereeChange?: (matchId: string, refereeNumber: number | null) => void;
  /** Callback when field changes */
  onFieldChange?: (matchId: string, fieldNumber: number) => void;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export const SortableDesktopCard: React.FC<SortableDesktopCardProps> = ({
  match,
  status,
  displayedRef,
  displayedField,
  hasUnsavedChanges,
  hasPendingRef,
  hasPendingField,
  conflicts = [],
  editingSchedule,
  canSwap,
  tournament,
  sideContext,
  showReferees,
  refereeOptions,
  showFields,
  fieldOptions,
  onRefereeChange,
  onFieldChange,
  showGroupLabel = true,
}) => {
  const { t } = useTranslation('tournament');
  const sides = sideContext ?? buildSideContext(tournament, [match]);
  const isLocked = status === 'running' || status === 'finished';
  const canDrag = editingSchedule && canSwap && !isLocked;
  const hasConflicts = conflicts.length > 0;
  const hasErrors = conflicts.some((c) => c.severity === 'error');

  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
    isOver,
  } = useSortable({
    id: match.id,
    disabled: !canDrag,
  });

  // ---------------------------------------------------------------------------
  // Styles
  // ---------------------------------------------------------------------------

  const containerStyle: CSSProperties = {
    marginBottom: cssVars.spacing.sm,
    transform: CSS.Transform.toString(transform),
    transition,
    ...(isDragging ? { opacity: 0.5, zIndex: 0 } : {}),
  };

  const rowWrapperStyle: CSSProperties = {
    display: 'flex',
    alignItems: 'stretch',
    borderRadius: cssVars.borderRadius.md,
    overflow: 'hidden',
    border: `1px solid ${isOver && !isDragging
        ? cssVars.colors.primary
        : hasErrors
          ? cssVars.colors.error
          : hasConflicts
            ? cssVars.colors.warning
            : hasUnsavedChanges
              ? cssVars.colors.editorDirtyBorder
              : cssVars.colors.border
      }`,
    boxShadow: isOver && !isDragging ? `0 0 12px ${cssVars.colors.primaryGlowLight}` : undefined,
  };

  // Drag handle - touch target of 44px for accessibility
  const dragHandleStyle: CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: spacingSemantics.touchTarget, // 44px - accessible touch target
    minWidth: spacingSemantics.touchTarget,
    backgroundColor:
      isOver && !isDragging
        ? cssVars.colors.editorSwapActive
        : hasUnsavedChanges
          ? cssVars.colors.editorDirtyRowBg
          : cssVars.colors.editorEditModeRowBg,
    cursor: canDrag ? (isDragging ? 'grabbing' : 'grab') : 'not-allowed',
    color: isLocked ? cssVars.colors.textDisabled : cssVars.colors.textSecondary,
    fontSize: cssVars.fontSizes.lg,
    touchAction: 'none',
    flexShrink: 0,
  };

  const contentStyle: CSSProperties = {
    flex: 1,
    display: 'grid',
    gridTemplateColumns: showReferees
      ? 'auto fit-content(16%) auto minmax(0,1fr) auto minmax(0,1fr) auto auto auto' // @ZP-118: lange Schiedsrichternamen brechen um, statt die Teamspalten zu verdrängen
      : 'auto auto minmax(0,1fr) auto minmax(0,1fr) auto auto auto',
    alignItems: 'center',
    gap: cssVars.spacing.sm, // @ZP-118: bei 1024 px bleibt den Teamnamen Platz für ganze Wörter
    padding: `${cssVars.spacing.sm} ${cssVars.spacing.md}`,
    backgroundColor:
      isOver && !isDragging
        ? cssVars.colors.editorSwapActive
        : hasUnsavedChanges
          ? cssVars.colors.editorDirtyRowBg
          : status === 'running'
            ? cssVars.colors.statusLiveRowBg
            : cssVars.colors.surface,
  };
  // Conflict indicator - touch target of 44px
  const conflictIndicatorStyle: CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: cssVars.spacing.lg, // 24px visual indicator
    height: cssVars.spacing.lg,
    borderRadius: '50%',
    backgroundColor: hasErrors ? cssVars.colors.error : cssVars.colors.warning,
    color: cssVars.colors.onError,
    fontSize: cssVars.fontSizes.sm,
    fontWeight: cssVars.fontWeights.bold,
    cursor: 'help',
    flexShrink: 0,
  };

  const timeStyle: CSSProperties = {
    fontSize: cssVars.fontSizes.sm,
    fontWeight: cssVars.fontWeights.medium,
    color: status === 'running' ? cssVars.colors.primary : cssVars.colors.textSecondary,
    fontVariantNumeric: 'tabular-nums',
    minWidth: 50,
  };

  const teamNameStyle: CSSProperties = {
    fontSize: cssVars.fontSizes.md,
    fontWeight: cssVars.fontWeights.bold,
    color: cssVars.colors.textPrimary,
    // MOBILE-UX: keine Kürzung; Umbruch an Leerzeichen und nach „/“, nie mitten im Wort (@ZM-207, `TeamName`); nur ein zu langes Einzelwort bricht
    overflowWrap: 'break-word',
  };

  const vsStyle: CSSProperties = {
    fontSize: cssVars.fontSizes.sm,
    color: cssVars.colors.textMuted,
  };

  const groupStyle: CSSProperties = {
    fontSize: cssVars.fontSizes.xs,
    color: cssVars.colors.textSecondary,
    textAlign: 'right',
    minWidth: 45,
  };

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------

  return (
    <div ref={setNodeRef} style={containerStyle} data-match-card data-match-number={match.matchNumber}>
      <div style={rowWrapperStyle}>
        {/* Drag Handle */}
        <div
          style={dragHandleStyle}
          {...(canDrag ? { ...attributes, ...listeners } : {})}
          aria-label={isLocked ? t('matchCard.cannotMove') : t('matchCard.dragToMove')}
        >
          {isLocked ? '🔒' : '⋮⋮'}
        </div>

        {/* Content */}
        <div style={contentStyle}>
          {/* Conflict Indicator */}
          {hasConflicts && (
            <div style={conflictIndicatorStyle} title={conflicts.map((c) => c.message).join('\n')}>
              {conflicts.length}
            </div>
          )}
          {!hasConflicts && <div style={{ width: cssVars.spacing.lg }} />}

          {/* SR Selector */}
          {showReferees && onRefereeChange && (
            <WrapSelect
              ariaLabel={t('sortable.refereeForMatch', { number: match.matchNumber })}
              disabled={isLocked}
              changed={hasPendingRef}
              value={displayedRef ?? ''} missingLabel={t('sortable.refereePlaceholder')}
              options={[{ value: '', label: t('sortable.refereePlaceholder') }, ...refereeOptions]}
              onChange={(value) => onRefereeChange(match.id, value ? parseInt(value) : null)}
            />
          )}

          {/* Time */}
          <div className={styles.time} style={timeStyle}>{isDragging ? '↕️' : match.time}</div>

          {/* Home Team */}
          <div style={{ ...teamNameStyle, textAlign: 'right' }} data-teamname><SlashBreaks text={sideName(match, 'A', sides)} /></div>

          {/* VS */}
          <div className={styles.versus} style={vsStyle}><Versus /></div>

          {/* Away Team */}
          <div style={teamNameStyle} data-teamname><SlashBreaks text={sideName(match, 'B', sides)} /></div>

          {/* Field Selector */}
          {showFields && onFieldChange && (
            <WrapSelect
              ariaLabel={t('sortable.fieldForMatch', { number: match.matchNumber })}
              disabled={isLocked}
              changed={hasPendingField}
              value={displayedField ?? 1}
              options={fieldOptions.map((opt) => ({ value: opt.value, label: `F${opt.label}` }))}
              onChange={(value) => onFieldChange(match.id, parseInt(value))}
            />
          )}

          {/* Group */}
          <div style={groupStyle}>
            {showGroupLabel && ((match.label === undefined || match.label === '' ? '' : (matchHeading(match, sides) ?? '')) || (match.group && match.group !== 'all' ? t('matchCard.groupShort', { group: getGroupShortCode(match.group, tournament) }) : ''))}
          </div>
          {/* @ZP-100: Tauschen ohne Ziehen */}
          <SwapWithButton matchId={match.id} locked={isLocked} />
        </div>
      </div>
    </div>
  );
};

export default SortableDesktopCard;
