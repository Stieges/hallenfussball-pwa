/**
 * US-SCHEDULE-EDITOR: ScheduleEditor Component
 *
 * Main container component for the interactive schedule editor.
 * Integrates:
 * - Drag & drop match reordering
 * - Inline SR/field editing
 * - Conflict detection & display
 * - Skip/unskip matches
 * - Auto-reassignment
 */

import React, { useState, useCallback, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { DndContext, closestCenter, DragOverlay, Announcements } from '@dnd-kit/core';
import { buildSideContext, sideName } from '../../components/schedule/matchSides';
import { Tournament, Match } from '../../types/tournament';
import type { MatchUpdate } from '../../core/models/types';

// ============================================================================
// History Types for Undo/Redo
// ============================================================================

interface HistoryState {
  matches: Match[];
  timestamp: number;
}
import { TimeSlot as TimeSlotType } from './types';
import { cssVars } from '../../design-tokens'
import { Button } from '../../components/ui';

// Hooks
import { getMatchStartState } from '../../utils/matchStartState';
import { keepStartedPlaces } from './utils/startedGuard';
import { useScheduleEditor } from './hooks/useScheduleEditor';
import { useMatchConflicts } from './hooks/useMatchConflicts';
import { useDragDrop, createSlotId } from './hooks/useDragDrop';

// Components
import { EditorToolbar } from './components/EditorToolbar';
import { DraggableMatch } from './components/DraggableMatch';
import { TimeSlot } from './components/TimeSlot';
import { ConflictDialog } from './components/ConflictDialog';

// Utils
import { autoReassignReferees, balanceRefereeWorkloads, getRefereeStats } from './utils/autoReassign';

// ============================================================================
// Types
// ============================================================================

interface ScheduleEditorProps {
  /** Tournament data */
  tournament: Tournament;
  /** Callback when tournament is updated */
  onTournamentUpdate: (tournament: Tournament) => void;
  /** A-08f3e4: ungenutzt (Absetzen läuft über den Server, `useMatchSkip`); Weiterleitung entfällt mit dem Aufräumen. */
  onLocalTournamentUpdate?: (tournament: Tournament) => void;
  onMatchesUpdate?: (updates: MatchUpdate[]) => void;
  /** Whether editing is allowed */
  readOnly?: boolean;
  /** Show only specific match phase */
  phase?: 'group' | 'finals' | 'all';
  /** Compact mode for mobile */
  compact?: boolean;

  // === EXTERNAL CONTROL MODE (optional) ===
  // When these are provided, ScheduleEditor uses external state management

  /** External edit mode (if managed by parent) */
  externalEditMode?: boolean;
  /** Called when a change is made (for external undo/redo tracking) */
  onBeforeChange?: () => void;
  /** Hide internal toolbar (when parent shows unified toolbar) */
  hideToolbar?: boolean;
  /** @ZP-093: Rückmeldung, wenn ein Ablegen wegen eines angepfiffenen Spiels abgelehnt wurde */
  onRejectStarted?: () => void;
}

// ============================================================================
// Styles
// ============================================================================

const containerStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: cssVars.spacing.lg,
  width: '100%',
};

const gridContainerStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: cssVars.spacing.md,
  backgroundColor: cssVars.colors.surface,
  borderRadius: cssVars.borderRadius.lg,
  padding: cssVars.spacing.lg,
  border: `1px solid ${cssVars.colors.border}`,
};

const timeRowStyle: React.CSSProperties = {
  display: 'flex',
  gap: cssVars.spacing.md,
  alignItems: 'stretch',
  minHeight: '120px', // Ensure consistent row height
};

const timeHeaderStyle: React.CSSProperties = {
  minWidth: '70px',
  maxWidth: '70px',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  fontSize: cssVars.fontSizes.md,
  fontWeight: cssVars.fontWeights.bold,
  color: cssVars.colors.primary,
  backgroundColor: cssVars.colors.background,
  borderRadius: cssVars.borderRadius.md,
  padding: cssVars.spacing.md,
  border: `1px solid ${cssVars.colors.border}`,
};

const fieldsRowStyle: React.CSSProperties = {
  display: 'flex',
  gap: cssVars.spacing.md,
  flex: 1,
  minWidth: 0, // Allow flex items to shrink
};

const fieldHeaderContainerStyle: React.CSSProperties = {
  display: 'flex',
  gap: cssVars.spacing.md,
  marginBottom: cssVars.spacing.md,
  paddingLeft: '86px', // Offset for time header (70px + gap)
};

const fieldHeaderStyle: React.CSSProperties = {
  flex: 1,
  textAlign: 'center',
  fontSize: cssVars.fontSizes.md,
  fontWeight: cssVars.fontWeights.bold,
  color: cssVars.colors.background,
  padding: cssVars.spacing.md,
  backgroundColor: cssVars.colors.primary,
  borderRadius: cssVars.borderRadius.md,
  minWidth: 0,
};

const statsContainerStyle: React.CSSProperties = {
  display: 'flex',
  gap: cssVars.spacing.md,
  flexWrap: 'wrap',
  padding: cssVars.spacing.md,
  backgroundColor: cssVars.colors.surface,
  borderRadius: cssVars.borderRadius.md,
  marginTop: cssVars.spacing.md,
};

const statItemStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: cssVars.spacing.xs,
  fontSize: cssVars.fontSizes.sm,
  color: cssVars.colors.textSecondary,
};

// ============================================================================
// Helper Functions
// ============================================================================

function formatTime(date: Date | string | undefined): string {
  if (!date) { return '--:--'; }
  const d = date instanceof Date ? date : new Date(date);
  return d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
}

function groupMatchesByTimeSlot(
  matches: Match[],
  numberOfFields: number
): Map<string, Map<number, Match | null>> {
  const grid = new Map<string, Map<number, Match | null>>();

  // Get all unique times with their actual timestamps
  // This handles overnight tournaments correctly (23:50 before 00:02)
  const timeMap = new Map<string, number>(); // time string -> earliest timestamp
  for (const match of matches) {
    if (match.scheduledTime) {
      const timeStr = formatTime(match.scheduledTime);
      const timestamp = new Date(match.scheduledTime).getTime();
      // Keep the earliest timestamp for each time string
      const existing = timeMap.get(timeStr);
      if (existing === undefined || timestamp < existing) {
        timeMap.set(timeStr, timestamp);
      }
    }
  }

  // Sort by actual timestamp, not alphabetically
  const sortedTimes = Array.from(timeMap.entries())
    .sort((a, b) => a[1] - b[1])
    .map(entry => entry[0]);

  // Build grid
  for (const time of sortedTimes) {
    const fieldsMap = new Map<number, Match | null>();
    for (let f = 1; f <= numberOfFields; f++) {
      fieldsMap.set(f, null);
    }

    // Find matches for this time
    for (const match of matches) {
      if (formatTime(match.scheduledTime) === time) {
        const fieldId = match.field;
        fieldsMap.set(fieldId, match);
      }
    }

    grid.set(time, fieldsMap);
  }

  return grid;
}

// ============================================================================
// Component
// ============================================================================

export const ScheduleEditor: React.FC<ScheduleEditorProps> = ({
  tournament,
  onTournamentUpdate,
  readOnly = false,
  phase = 'all',
  compact = false,
  // External control props
  externalEditMode,
  onBeforeChange,
  hideToolbar = false,
  onRejectStarted,
}) => {
  const { t } = useTranslation('tournament');
  const [isConflictDialogOpen, setIsConflictDialogOpen] = useState(false);

  // =========================================================================
  // LOCAL UNDO/REDO HISTORY
  // Using refs to avoid re-renders on history changes
  // =========================================================================
  const undoStackRef = useRef<HistoryState[]>([]);
  const redoStackRef = useRef<HistoryState[]>([]);
  const [historyVersion, setHistoryVersion] = useState(0); // Force re-render for button states

  // Save current state to undo stack before making changes
  const saveToHistory = useCallback(() => {
    // If parent manages history, notify it instead of using local history
    if (onBeforeChange) {
      onBeforeChange();
      return;
    }

    undoStackRef.current.push({
      matches: tournament.matches.map(m => ({ ...m })), // Deep copy
      timestamp: Date.now(),
    });
    // Clear redo stack when new change is made
    redoStackRef.current = [];
    setHistoryVersion(v => v + 1);
  }, [tournament.matches, onBeforeChange]);

  // Undo: Restore previous state
  const handleUndo = useCallback(() => {
    if (undoStackRef.current.length === 0) { return; }

    // Save current state to redo stack
    redoStackRef.current.push({
      matches: tournament.matches.map(m => ({ ...m })),
      timestamp: Date.now(),
    });

    // Pop and apply previous state
    const previousState = undoStackRef.current.pop();
    if (!previousState) { return; } // Should never happen due to length check
    onTournamentUpdate({
      ...tournament,
      matches: keepStartedPlaces(previousState.matches, tournament.matches),
      updatedAt: new Date().toISOString(),
    });
    setHistoryVersion(v => v + 1);
  }, [tournament, onTournamentUpdate]);

  // Redo: Restore next state
  const handleRedo = useCallback(() => {
    if (redoStackRef.current.length === 0) { return; }

    // Save current state to undo stack
    undoStackRef.current.push({
      matches: tournament.matches.map(m => ({ ...m })),
      timestamp: Date.now(),
    });

    // Pop and apply next state
    const nextState = redoStackRef.current.pop();
    if (!nextState) { return; } // Should never happen due to length check
    onTournamentUpdate({
      ...tournament,
      matches: keepStartedPlaces(nextState.matches, tournament.matches),
      updatedAt: new Date().toISOString(),
    });
    setHistoryVersion(v => v + 1);
  }, [tournament, onTournamentUpdate]);

  // Clear history when exiting edit mode
  const clearHistory = useCallback(() => {
    undoStackRef.current = [];
    redoStackRef.current = [];
    setHistoryVersion(v => v + 1);
  }, []);

  // Filter matches by phase
  const filteredMatches = useMemo(() => {
    if (phase === 'all') { return tournament.matches; }
    return tournament.matches.filter(m => {
      if (phase === 'group') { return !m.isFinal; }
      // phase === 'finals' is the only remaining option
      return Boolean(m.isFinal);
    });
  }, [tournament.matches, phase]);

  // Schedule editor state
  const {
    state,
    enterEditMode,
    exitEditMode,
    selectMatch,
    // Note: updateMatchTime, updateMatchField, undo, redo are NOT used here
    // because handleMoveMatch does atomic batch updates with local history
    updateMatchReferee,
    unskipMatch,
    saveChanges,
    discardChanges,
  } = useScheduleEditor({
    tournament,
    onTournamentUpdate,
  });

  // Determine if we're in edit mode (external takes precedence)
  const isEditing = externalEditMode ?? (state.mode === 'edit');

  // Conflict detection
  const conflictResult = useMatchConflicts({
    matches: tournament.matches,
    teams: tournament.teams,
    matchDurationMinutes: tournament.groupPhaseGameDuration,
    minBreakMinutes: tournament.groupPhaseBreakDuration ?? 2,
    checkRefereeConflicts: tournament.refereeConfig?.mode !== 'none',
    checkFieldConflicts: true,
    enabled: isEditing,
  });

  // @ZP-093: Ein Ablegen berührt ein angepfiffenes Spiel, wenn die Quelle oder das Spiel auf dem Zielplatz angepfiffen ist.
  const startedInDrop = useCallback(
    (matchId: string, targetSlot: TimeSlotType): boolean => {
      const isStarted = (m: Match | undefined): boolean => m !== undefined && getMatchStartState([m]) === 'started';
      const source = tournament.matches.find(m => m.id === matchId);
      const occupant = tournament.matches.find(
        m =>
          formatTime(m.scheduledTime) === targetSlot.startTime &&
          m.field === targetSlot.fieldId &&
          m.id !== matchId
      );
      return isStarted(source) || isStarted(occupant);
    },
    [tournament.matches]
  );

  // Drag and drop - now supports SWAPPING when dropping on occupied slot
  // Uses ATOMIC UPDATE to avoid race conditions
  const handleMoveMatch = useCallback(
    (matchId: string, targetSlot: TimeSlotType) => {
      // @ZP-093: angepfiffene Spiele (läuft, Halbzeit, beendet) bleiben stehen, auch als Tauschziel
      if (startedInDrop(matchId, targetSlot)) { return; }

      // SAVE TO HISTORY BEFORE MAKING CHANGES (for undo)
      saveToHistory();

      // Find the source match to get its original position
      const sourceMatch = tournament.matches.find(m => m.id === matchId);
      if (!sourceMatch) { return; }

      const sourceTime = sourceMatch.scheduledTime;
      const sourceField = sourceMatch.field;

      // Check if target slot already has a match (for swapping)
      const targetMatch = tournament.matches.find(
        m =>
          formatTime(m.scheduledTime) === targetSlot.startTime &&
          m.field === targetSlot.fieldId &&
          m.id !== matchId
      );

      // Parse target time - need to create a proper Date from the time string
      // The targetSlot.startTime is a formatted string like "14:00"
      // We need to combine it with the source match's date
      const targetTimeDate = (() => {
        if (!sourceMatch.scheduledTime) {
          // Fallback to current date if no scheduled time
          const now = new Date();
          const [hours, minutes] = targetSlot.startTime.split(':').map(Number);
          now.setHours(hours, minutes, 0, 0);
          return now;
        }
        const sourceDate = sourceMatch.scheduledTime instanceof Date
          ? sourceMatch.scheduledTime
          : new Date(sourceMatch.scheduledTime);
        const [hours, minutes] = targetSlot.startTime.split(':').map(Number);
        const newDate = new Date(sourceDate);
        newDate.setHours(hours, minutes, 0, 0);
        return newDate;
      })();

      // ATOMIC UPDATE: Update all matches in a single operation to avoid race conditions
      const updatedMatches = tournament.matches.map(m => {
        if (m.id === matchId) {
          // Source match moves to target position
          return {
            ...m,
            scheduledTime: targetTimeDate,
            field: targetSlot.fieldId,
          };
        }
        if (m.id === targetMatch?.id) {
          // Target match moves to source position (swap)
          return {
            ...m,
            scheduledTime: sourceTime,
            field: sourceField,
          };
        }
        return m;
      });

      // Single update call - no race condition!
      onTournamentUpdate({
        ...tournament,
        matches: updatedMatches,
        updatedAt: new Date().toISOString(),
      });
    },
    [tournament, onTournamentUpdate, saveToHistory, startedInDrop]
  );

  // Swapping is handled in handleMoveMatch; angepfiffene Spiele sind weder Quelle noch Tauschziel (@ZP-093)
  const validateDrop = useCallback(
    (matchId: string, targetSlot: TimeSlotType): boolean => {
      if (startedInDrop(matchId, targetSlot)) {
        onRejectStarted?.();
        return false;
      }
      return true;
    },
    [startedInDrop, onRejectStarted]
  );

  const {
    sensors,
    activeId,
    handleDragStart,
    handleDragEnd,
    handleDragCancel,
  } = useDragDrop({
    enabled: isEditing,
    onMoveMatch: handleMoveMatch,
    validateDrop,
  });

  // DnD Accessibility Announcements for screenreaders
  const announcements: Announcements = useMemo(() => {
    const getMatchLabel = (matchId: string | number): string => {
      const match = tournament.matches.find(m => m.id === String(matchId));
      if (!match) {
        return `Spiel ${matchId}`;
      }
      const sideContext = buildSideContext(tournament, [match]);
      const homeTeam = sideName(match, 'A', sideContext);
      const awayTeam = sideName(match, 'B', sideContext);
      return `Spiel ${match.matchNumber ?? match.round}: ${homeTeam} gegen ${awayTeam}`;
    };

    const getSlotLabel = (slotId: string | number): string => {
      const slotMatch = String(slotId).match(/^slot-(.+)-(\d+)$/);
      if (!slotMatch) {
        return `Zeitslot ${slotId}`;
      }
      return `${slotMatch[1]} Uhr, Feld ${slotMatch[2]}`;
    };

    return {
      onDragStart({ active }) {
        return `${getMatchLabel(active.id)} wird gezogen. Nutze Pfeiltasten zum Verschieben.`;
      },
      onDragOver({ active, over }) {
        if (over) {
          return `${getMatchLabel(active.id)} über ${getSlotLabel(over.id)}`;
        }
        return undefined;
      },
      onDragEnd({ active, over }) {
        if (over) {
          return `${getMatchLabel(active.id)} wurde auf ${getSlotLabel(over.id)} verschoben.`;
        }
        return `Verschieben von ${getMatchLabel(active.id)} abgebrochen.`;
      },
      onDragCancel({ active }) {
        return `Verschieben von ${getMatchLabel(active.id)} abgebrochen.`;
      },
    };
  }, [tournament]);

  // Build schedule grid
  const scheduleGrid = useMemo(
    () => groupMatchesByTimeSlot(filteredMatches, tournament.numberOfFields),
    [filteredMatches, tournament.numberOfFields]
  );

  // Handle save
  const handleSave = useCallback(async () => {
    if (conflictResult.hasErrors) {
      setIsConflictDialogOpen(true);
      return;
    }
    await saveChanges();
  }, [conflictResult.hasErrors, saveChanges]);

  // Handle save anyway (for warnings only)
  const handleSaveAnyway = useCallback(async () => {
    await saveChanges();
    setIsConflictDialogOpen(false);
  }, [saveChanges]);

  // Automatik vorab rein berechnen: die Taste steht nur da, wenn sie etwas ändert (@W3-051)
  const autoResolveChanges = useMemo(
    () => autoReassignReferees(tournament.matches, tournament.refereeConfig, {
      target: 'referee',
      optimizeForFairness: true,
      timing: tournament,
      excludeMatchIds: tournament.matches.filter(m => getMatchStartState([m]) === 'started').map(m => m.id),
    }).changes,
    [tournament]
  );
  const handleAutoReassign = useCallback(() => {
    for (const change of autoResolveChanges) {
      updateMatchReferee(change.matchId, change.newValue as number);
    }
  }, [autoResolveChanges, updateMatchReferee]);

  // Handle balance workloads
  const handleBalanceWorkloads = useCallback(() => {
    const result = balanceRefereeWorkloads(
      tournament.matches,
      tournament.refereeConfig
    );

    for (const change of result.changes) {
      updateMatchReferee(change.matchId, change.newValue as number);
    }
  }, [tournament.matches, tournament.refereeConfig, updateMatchReferee]);

  // Handle unskip match
  const handleUnskip = useCallback(
    (matchId: string) => unskipMatch(matchId), // A-08f3e4: Hinweistext (@FU-071) zeigt die Karte
    [unskipMatch]
  );

  // Get referee stats
  const refereeStats = useMemo(
    () => getRefereeStats(tournament.matches, tournament.refereeConfig),
    [tournament.matches, tournament.refereeConfig]
  );

  // Check if there are unsaved changes (using local history)
  // Note: historyVersion is read to ensure re-render when history changes
  const canUndoLocal = historyVersion >= 0 && undoStackRef.current.length > 0;
  const canRedoLocal = historyVersion >= 0 && redoStackRef.current.length > 0;
  const hasUnsavedChanges = canUndoLocal;

  // Toggle mode (only used when NOT in external control mode)
  const handleToggleMode = useCallback(() => {
    // Don't toggle if parent controls the mode
    if (externalEditMode !== undefined) { return; }

    if (state.mode === 'edit') {
      // Clear local history when exiting edit mode
      clearHistory();
      if (hasUnsavedChanges) {
        discardChanges();
      }
      exitEditMode();
    } else {
      // Clear history when entering edit mode (fresh start)
      clearHistory();
      enterEditMode();
    }
  }, [state.mode, hasUnsavedChanges, enterEditMode, exitEditMode, discardChanges, clearHistory, externalEditMode]);

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={handleDragCancel}
      accessibility={{
        announcements,
        screenReaderInstructions: {
          draggable: 'Drücke Leertaste um das Spiel zu greifen. Nutze Pfeiltasten zum Verschieben, Leertaste zum Ablegen, Escape zum Abbrechen.',
        },
      }}
    >
      <div style={containerStyle}>
        {/* Toolbar - hidden when parent provides unified toolbar */}
        {!hideToolbar && (
          <EditorToolbar
            mode={state.mode}
            onToggleMode={handleToggleMode}
            onSave={() => void handleSave()}
            onDiscard={discardChanges}
            onUndo={handleUndo}
            onRedo={handleRedo}
            canUndo={canUndoLocal}
            canRedo={canRedoLocal}
            isDirty={hasUnsavedChanges}
            conflicts={conflictResult.conflicts}
            readOnly={readOnly}
          />
        )}

        {/* Auto-reassign buttons (edit mode only); im Spielplan-Reiter verteilt die gemeinsame Werkzeugleiste (Entwurf, @ZP-101) */}
        {isEditing && ((!hideToolbar && tournament.refereeConfig?.mode === 'organizer') || conflictResult.conflicts.length > 0) && (
          <div style={{ display: 'flex', gap: cssVars.spacing.sm, flexWrap: 'wrap' }}>
            {!hideToolbar && tournament.refereeConfig?.mode === 'organizer' && (<>
              <Button variant="ghost" size="sm" onClick={handleAutoReassign}>{t('scheduleEditor.autoAssignReferees')}</Button>
              <Button variant="ghost" size="sm" onClick={handleBalanceWorkloads}>{t('scheduleEditor.balanceReferees')}</Button>
            </>)}
            {conflictResult.conflicts.length > 0 && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setIsConflictDialogOpen(true)}
              >
                {conflictResult.errorCount} Fehler / {conflictResult.warningCount} Warnungen
              </Button>
            )}
          </div>
        )}

        {/* Field Headers */}
        <div style={fieldHeaderContainerStyle}>
          {Array.from({ length: tournament.numberOfFields }, (_, i) => (
            <div key={i + 1} style={fieldHeaderStyle}>
              Feld {i + 1}
            </div>
          ))}
        </div>

        {/* Schedule Grid */}
        <div style={gridContainerStyle}>
          {Array.from(scheduleGrid.entries()).map(([time, fieldsMap]) => (
            <div key={time} style={timeRowStyle}>
              {/* Time header */}
              <div style={timeHeaderStyle}>{time}</div>

              {/* Fields */}
              <div style={fieldsRowStyle}>
                {Array.from({ length: tournament.numberOfFields }, (_, i) => {
                  const fieldId = i + 1;
                  const match = fieldsMap.get(fieldId);

                  return (
                    <TimeSlot
                      key={createSlotId(time, fieldId)}
                      time={time}
                      fieldId={fieldId}
                      hasMatch={!!match}
                      isDragActive={!!activeId}
                      isValidDropTarget={isEditing}
                    >
                      {match && (
                        <DraggableMatch
                          match={match}
                          teams={tournament.teams}
                          tournament={tournament}
                          isEditing={isEditing}
                          isSelected={state.selectedMatchId === match.id}
                          conflicts={conflictResult.getMatchConflicts(match.id)}
                          onSelect={() => selectMatch(match.id)}
                          onUnskip={() => handleUnskip(match.id)}
                          draggable={isEditing}
                          compact={compact}
                        />
                      )}
                    </TimeSlot>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        {/* Referee Stats (edit mode only) */}
        {isEditing && refereeStats.length > 0 && (
          <div style={statsContainerStyle}>
            <span style={{ ...statItemStyle, fontWeight: cssVars.fontWeights.semibold }}>
              {t('scheduleEditor.refereeWorkload')}
            </span>
            {refereeStats.map(stat => (
              <div key={stat.refereeId} style={statItemStyle}>
                <span>{stat.name}:</span>
                <span style={{ fontWeight: cssVars.fontWeights.medium }}>
                  {stat.count} Spiele ({stat.percentage}%)
                </span>
              </div>
            ))}
          </div>
        )}

        {/* Drag Overlay for smooth dragging without layout shifts */}
        <DragOverlay>
          {(() => {
            const activeMatch = activeId ? tournament.matches.find(m => m.id === activeId) : null;
            return activeMatch ? (
              <div style={{
                // BUG-FIX: Do not use height: '100%' here as it expands to viewport height in portal
                // height: '100%',
                // BUG-FIX: Removed scale(1.02) to prevent visual "jumping" when drag starts
                opacity: 0.9,
              }}>
                <DraggableMatch
                  match={activeMatch}
                  teams={tournament.teams}
                  tournament={tournament}
                  isEditing={true}
                  isSelected={true}
                  compact={compact}
                  // Disable listeners on overlay (it's just visual)
                  draggable={false}
                />
              </div>
            ) : null;
          })()}
        </DragOverlay>

        {/* Conflict Dialog */}
        <ConflictDialog
          isOpen={isConflictDialogOpen}
          onClose={() => setIsConflictDialogOpen(false)}
          conflicts={conflictResult.conflicts}
          matches={tournament.matches}
          onSaveAnyway={!conflictResult.hasErrors ? handleSaveAnyway : undefined}
          onAutoResolve={handleAutoReassign}
          canAutoResolve={tournament.refereeConfig?.mode === 'organizer' && autoResolveChanges.length > 0}
        />
      </div>
    </DndContext>
  );
};

export default ScheduleEditor;
