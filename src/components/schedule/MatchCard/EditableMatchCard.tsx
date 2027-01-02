/**
 * EditableMatchCard - Wrapper for MatchCard in edit mode
 *
 * Enhances the standard MatchCard with editing capabilities:
 * - Drag handle for reordering (left side)
 * - SR badge with quick-edit popover
 * - Conflict indicator overlay
 * - Visual feedback for drag states
 *
 * Used in GroupStageSchedule when isEditing=true.
 */

import { type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import type { DraggableAttributes } from '@dnd-kit/core';
import type { SyntheticListenerMap } from '@dnd-kit/core/dist/hooks/utilities';
import { cssVars } from '../../../design-tokens'
import { MatchCard, type MatchCardProps } from './MatchCard';
import { ConflictBadge } from './ConflictBadge';
import type { RefereeOption } from './SRQuickEditPopover';
import { RefereeQuickEdit } from './RefereeQuickEdit';
import type { ScheduleConflict } from '../../../features/schedule-editor/types';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface EditableMatchCardProps extends Omit<MatchCardProps, 'disabled' | 'referee'> {
  // ---------------------------------------------------------------------------
  // Drag & Drop
  // ---------------------------------------------------------------------------
  /** Whether this card can be dragged */
  canDrag?: boolean;
  /** Whether this card is currently being dragged */
  isDragging?: boolean;
  /** Whether another card is being dragged over this one */
  isDropTarget?: boolean;
  /** Drag handle attributes from @dnd-kit */
  dragHandleAttributes?: DraggableAttributes;
  /** Drag handle listeners from @dnd-kit */
  dragHandleListeners?: SyntheticListenerMap;

  // ---------------------------------------------------------------------------
  // Referee
  // ---------------------------------------------------------------------------
  /** Current referee assignment (number for organizer mode, string for teams mode) */
  referee?: number | string;
  /** Available referee options */
  refereeOptions?: RefereeOption[];
  /** Called when referee is changed */
  onRefereeChange?: (matchId: string, referee: number | string | null) => void;
  /** Referee display name (for custom names) */
  refereeName?: string;
  /** „Teams pfeifen“: Name des pfeifenden Teams, leer = niemand (@W3-055) */
  refereeTeam?: string;

  // ---------------------------------------------------------------------------
  // Conflicts
  // ---------------------------------------------------------------------------
  /** Conflicts affecting this match */
  conflicts?: ScheduleConflict[];

  // ---------------------------------------------------------------------------
  // Edit State
  // ---------------------------------------------------------------------------
  /** Whether this card has unsaved changes */
  hasUnsavedChanges?: boolean;
  /** Whether the match is locked (running/finished) */
  isLocked?: boolean;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export const EditableMatchCard: React.FC<EditableMatchCardProps> = ({
  // Drag & Drop
  canDrag = true,
  isDragging = false,
  isDropTarget = false,
  dragHandleAttributes,
  dragHandleListeners,

  // Referee
  referee,
  refereeOptions = [],
  onRefereeChange,
  refereeName,
  refereeTeam,

  // Conflicts
  conflicts = [],

  // Edit State
  hasUnsavedChanges = false,
  isLocked = false,

  // Match card props
  matchId,
  ...matchCardProps
}) => {
  const { t } = useTranslation('tournament');

  const hasConflicts = conflicts.length > 0;

  // ---------------------------------------------------------------------------
  // Styles
  // ---------------------------------------------------------------------------

  const containerStyle: CSSProperties = {
    position: 'relative',
    display: 'flex',
    alignItems: 'stretch',
    gap: 0,
    opacity: isDragging ? 0.5 : 1,
    transition: 'opacity 0.15s ease, transform 0.15s ease',
    transform: isDragging ? 'scale(1.02)' : 'scale(1)',
  };

  const dragHandleStyle: CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: 40,
    backgroundColor: isDropTarget
      ? cssVars.colors.editorSwapActive
      : hasUnsavedChanges
        ? cssVars.colors.editorDirtyRowBg
        : cssVars.colors.editorEditModeRowBg,
    borderRadius: `${cssVars.borderRadius.md} 0 0 ${cssVars.borderRadius.md}`,
    border: `1px solid ${
      isDropTarget
        ? cssVars.colors.primary
        : hasUnsavedChanges
          ? cssVars.colors.editorDirtyBorder
          : cssVars.colors.editorEditModeBorder
    }`,
    borderRight: 'none',
    cursor: canDrag && !isLocked ? 'grab' : 'not-allowed',
    touchAction: 'none', // @ZP-100: sonst übernimmt der Browser die Geste zum Scrollen (pointercancel)
    color: isLocked ? cssVars.colors.textDisabled : cssVars.colors.textSecondary,
    fontSize: cssVars.fontSizes.lg,
    transition: 'background-color 0.15s ease, border-color 0.15s ease',
  };

  const cardWrapperStyle: CSSProperties = {
    flex: 1,
    position: 'relative',
    borderRadius: canDrag ? `0 ${cssVars.borderRadius.md} ${cssVars.borderRadius.md} 0` : cssVars.borderRadius.md,
    overflow: 'hidden',
    border: isDropTarget
      ? `2px solid ${cssVars.colors.primary}`
      : hasUnsavedChanges
        ? `1px solid ${cssVars.colors.editorDirtyBorder}`
        : undefined,
    boxShadow: isDropTarget
      ? `0 0 12px ${cssVars.colors.primaryGlowLight}`
      : undefined,
  };

  const lockedBadgeStyle: CSSProperties = {
    position: 'absolute',
    top: '50%',
    left: '50%',
    transform: 'translate(-50%, -50%)',
    backgroundColor: cssVars.colors.overlayStrong,
    color: cssVars.colors.textMuted,
    padding: `${cssVars.spacing.xs} ${cssVars.spacing.sm}`,
    borderRadius: cssVars.borderRadius.sm,
    fontSize: cssVars.fontSizes.xs,
    fontWeight: cssVars.fontWeights.medium,
    zIndex: 10,
    pointerEvents: 'none',
  };

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------

  return (
    <div style={containerStyle}>
      {/* Drag Handle */}
      {canDrag && (
        <div
          style={dragHandleStyle}
          {...(isLocked ? {} : dragHandleAttributes)}
          {...(isLocked ? {} : dragHandleListeners)}
          aria-label={isLocked ? t('matchCard.cannotMove') : t('matchCard.dragToMove')}
        >
          {isLocked ? '🔒' : '⋮⋮'}
        </div>
      )}

      {/* Card Wrapper */}
      <div style={cardWrapperStyle}>
        {/* Match Card */}
        <MatchCard
          matchId={matchId}
          {...matchCardProps}
          disabled={true} // Disable normal interactions in edit mode
        />

        <RefereeQuickEdit
          matchId={matchId} referee={referee} options={refereeOptions} onRefereeChange={onRefereeChange}
          refereeName={refereeName} refereeTeam={refereeTeam} isLocked={isLocked}
        />

        {/* Conflict Badge */}
        {hasConflicts && (
          <ConflictBadge
            conflicts={conflicts}
            position="top-left"
            size="md"
          />
        )}

        {/* Locked Overlay */}
        {isLocked && (
          <div style={lockedBadgeStyle}>
            {t('matchCard.locked')}
          </div>
        )}
      </div>

    </div>
  );
};

export default EditableMatchCard;
