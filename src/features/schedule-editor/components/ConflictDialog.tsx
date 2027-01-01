/**
 * US-SCHEDULE-EDITOR: ConflictDialog Component
 *
 * Konfliktfenster der Rasteransicht (@ZP-121): erklärt die Konflikte und bietet nur das Schließen an.
 * Gespeichert wird im Spielplan-Reiter oben, dort fragt die App selbst nach (`ScheduleConflictDialog`).
 */

import React, { useId, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { ScheduleConflict } from '../types';
import { Match } from '../../../types/tournament';
import { cssVars, dialogWidths, mediaQueries, iconSizeValues } from '../../../design-tokens';
import { Icons } from '../../../components/ui/Icons';
import { DialogSurface } from '../../../components/ui/molecules/DialogSurface';
import { DialogActions } from '../../../components/ui/molecules/DialogActions';
import { getConflictTypeLabel, groupConflictsByType } from '../utils/scheduleConflicts';
import { matchNamesOf } from '../utils/matchNames';
import * as styles from './conflictDialogStyles';

// ============================================================================
// Types
// ============================================================================

interface ConflictDialogProps {
  /** Whether the dialog is open */
  isOpen: boolean;
  /** Callback to close the dialog */
  onClose: () => void;
  /** All detected conflicts */
  conflicts: ScheduleConflict[];
  /** All matches (for context) */
  matches: Match[];
}

function formatTime(date: Date | string | undefined, language: string): string {
  if (!date) {return '--:--';}
  const d = date instanceof Date ? date : new Date(date);
  return d.toLocaleTimeString(language.startsWith('de') ? 'de-DE' : 'en-GB', { hour: '2-digit', minute: '2-digit' });
}

// ============================================================================
// Component
// ============================================================================

export const ConflictDialog: React.FC<ConflictDialogProps> = ({ isOpen, onClose, conflicts, matches }) => {
  const { t, i18n } = useTranslation('tournament');
  // Group conflicts by type
  const groupedConflicts = useMemo(() => groupConflictsByType(conflicts), [conflicts]);

  const errorCount = conflicts.filter((c) => c.severity === 'error').length;
  const warningCount = conflicts.length - errorCount;
  const accent = errorCount > 0 ? cssVars.colors.error : cssVars.colors.warning;
  const titleId = useId();
  const closeLabel = t('scheduleEditor.conflictDialog.close');
  const nameOf = matchNamesOf(matches);

  const header = (
    <div style={styles.headerStyle} className="conflict-dialog-header">
      <h2 id={titleId} style={styles.titleStyle}>
        <span style={{ display: 'flex', flexShrink: 0, color: accent }} aria-hidden="true">
          <Icons.AlertTriangle size={iconSizeValues.md} />
        </span>
        <span>{t('scheduleEditor.conflictDialog.title')}</span>
      </h2>
      <button type="button" style={styles.closeButtonStyle} onClick={onClose} aria-label={closeLabel}>
        <Icons.X size={iconSizeValues.sm} />
      </button>
    </div>
  );

  // Taste im festen Fuß (DA-2a, @OB-061/@OB-062): nur Schließen (@ZP-121)
  const footer = (
    <DialogActions primary={{ label: closeLabel, onClick: onClose, 'data-testid': 'conflict-close' }} data-testid="conflict-dialog-actions" />
  );

  return (
    <DialogSurface
      isOpen={isOpen}
      onClose={onClose}
      maxWidth={dialogWidths.lg}
      labelledBy={titleId}
      testId="conflict-dialog"
      header={header}
      footer={footer}
    >
      <div style={styles.contentStyle} className="conflict-dialog-content">
        {conflicts.length === 0 ? (
          <p style={styles.emptyStateStyle}>{t('scheduleEditor.conflictDialog.none')}</p>
        ) : (
          <>
            {/* Summary */}
            <div style={styles.summaryStyle}>
              {errorCount > 0 && (
                <span style={styles.summaryItemStyle(true)}>{t('scheduleEditor.conflictDialog.errors', { count: errorCount })}</span>
              )}
              {warningCount > 0 && (
                <span style={styles.summaryItemStyle(false)}>{t('scheduleEditor.conflictDialog.warnings', { count: warningCount })}</span>
              )}
            </div>

            {/* Grouped Conflicts */}
            {Array.from(groupedConflicts.entries()).map(([type, typeConflicts]) => (
              <div key={type} style={styles.groupStyle}>
                <div style={styles.groupHeaderStyle}>
                  <span>{getConflictTypeLabel(type)}</span>
                  <span style={styles.groupCountStyle}>({typeConflicts.length})</span>
                </div>

                <div style={styles.conflictListStyle}>
                  {typeConflicts.map((conflict) => (
                    <div key={conflict.id} style={styles.conflictItemStyle(conflict.severity)}>
                      <div style={styles.conflictMessageStyle} data-testid="conflict-message">{conflict.message}</div>

                      {conflict.suggestion && <div style={styles.conflictSuggestionStyle}>{conflict.suggestion}</div>}

                      {/* Affected matches */}
                      <div style={styles.conflictMatchesStyle}>
                        {conflict.matchIds.map((matchId) => {
                          const match = matches.find((m) => m.id === matchId);
                          if (!match) {return null;}
                          return (
                            <span key={matchId} style={styles.matchBadgeStyle} data-testid="conflict-match">
                              {t('scheduleEditor.conflictDialog.matchBadge', {
                                name: nameOf(match), time: formatTime(match.scheduledTime, i18n.language), field: match.field,
                              })}
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </>
        )}
      </div>

      {/* Kopf und Inhalt fluchten mit dem Fuß des Bausteins: xl, am Handy md (wie DialogSurface-Fuß) */}
      <style>{`
        ${mediaQueries.tabletDown} {
          .conflict-dialog-header,
          .conflict-dialog-content {
            padding-left: ${cssVars.spacing.md} !important;
            padding-right: ${cssVars.spacing.md} !important;
          }
        }
      `}</style>
    </DialogSurface>
  );
};

export default ConflictDialog;
