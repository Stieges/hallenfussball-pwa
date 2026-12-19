/**
 * EventEditDialog - Edit or Complete an Event
 *
 * Allows tournament directors to add missing details to events
 * that were created with "Ohne Details" (incomplete).
 *
 * Features:
 * - Shows event type icon and description
 * - Allows editing player number
 * - "Löschen" button to delete the event (Undo)
 * - "Speichern" button to save changes
 *
 * Konzept-Referenz: docs/concepts/LIVE-COCKPIT-KONZEPT.md §4.3
 */

import { useState, useEffect, useCallback, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { MatchIcons } from '../../../ui/IconsMatch';
import { cssVars, dialogWidths, iconSizeValues } from '../../../../design-tokens';
import { DialogSurface } from '../../../ui/molecules/DialogSurface';
import { cardKindOf } from '../../../../utils/cardKind';
import { FOUL_SYMBOL } from '../../../../utils/eventSymbols';
import { KartenSymbol } from '../../../ui/atoms/KartenSymbol';
import type { EditableMatchEvent } from '../../../../types/tournament';
import type { EventFieldChanges } from '../../../../hooks/engineEventEditingSupport';
import { parseJerseyNumberInput } from '../../../../core/match/jerseyNumber';
import { EventNumberField } from './EventNumberField';
import moduleStyles from '../../LiveCockpit.module.css';
import sportGlossary from '../../../../i18n/glossary.json';

interface Team {
  id: string;
  name: string;
}

interface EventEditDialogProps {
  isOpen: boolean;
  onClose: () => void;
  event: EditableMatchEvent | null;
  homeTeam: Team;
  awayTeam: Team;
  /**
   * Callback when event is updated
   * @param eventId - The event ID being updated
   * @param changes - Nur die GEAENDERTE Angabe (C3b-1, G10): neue Nummer ODER Nummer leeren; nie `incomplete`
   */
  onUpdate: (eventId: string, changes: EventFieldChanges) => void;
  /**
   * Callback when event is deleted
   * @param eventId - The event ID to delete
   */
  onDelete: (eventId: string) => void;
  /** C3b-1 (G3): Gesetzt = Löschen gesperrt; der Text nennt den Grund. */
  deleteBlocked?: string;
  /** C3b-1 (G5): Gesetzt = Nummer gesperrt (Helfer nach Abpfiff); der Text nennt den Grund. */
  amendLocked?: string;
}

export function EventEditDialog({
  isOpen,
  onClose,
  event,
  homeTeam,
  awayTeam,
  onUpdate,
  onDelete,
  deleteBlocked,
  amendLocked,
}: EventEditDialogProps) {
  const { t } = useTranslation('cockpit');
  const [playerNumber, setPlayerNumber] = useState<string>('');
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  // @SL-244: Zurücksetzen nur beim Öffnen, bei einem anderen Ereignis oder wenn sich die GESPEICHERTE Nummer ändert
  // (z. B. von einem anderen Gerät). Ein neues, inhaltsgleiches `event`-Objekt (jede Neuberechnung des Spiels) lässt die
  // angefangene Eingabe stehen. Beide Formate (direkt und payload) werden unterstützt.
  const eventId = event?.id;
  const savedNumber = event ? (event.playerNumber ?? event.payload?.playerNumber)?.toString() ?? '' : null;
  useEffect(() => {
    if (isOpen && savedNumber !== null) {
      setPlayerNumber(savedNumber);
      setShowDeleteConfirm(false);
    }
  }, [isOpen, eventId, savedNumber]);

  // Helper to get teamId from either format
  const getEventTeamId = (e: EditableMatchEvent): string | undefined => {
    return e.teamId ?? e.payload?.teamId;
  };

  // Helper to get time in seconds from either format
  const getEventTimeSeconds = (e: EditableMatchEvent): number | undefined => {
    if (e.timestampSeconds !== undefined) {return e.timestampSeconds;}
    if (e.matchMinute !== undefined) {return e.matchMinute * 60;}
    return undefined;
  };

  const getTeamName = useCallback((teamId?: string) => {
    if (teamId === homeTeam.id) {return homeTeam.name;}
    if (teamId === awayTeam.id) {return awayTeam.name;}
    return 'Team';
  }, [homeTeam, awayTeam]);

  // F3b2 (Ruling PC30, Fixrunde Aufgabe 9): Gelb-Rot (RED_CARD + payload.cardType) NUR ueber cardKindOf.
  const getEventIcon = (e: EditableMatchEvent): ReactNode => {
    switch (e.type) {
      case 'GOAL': return <MatchIcons.Ball size={iconSizeValues.lg} />;
      case 'YELLOW_CARD': return <KartenSymbol art="YELLOW" />;
      case 'RED_CARD': return <KartenSymbol art={cardKindOf(e) === 'YELLOW_RED' ? 'YELLOW_RED' : 'RED'} />;
      case 'TIME_PENALTY': return '⏱️';
      case 'SUBSTITUTION': return '🔄';
      case 'FOUL': return FOUL_SYMBOL;
      default: return '📝';
    }
  };

  const getEventTypeLabel = (e: EditableMatchEvent): string => {
    switch (e.type) {
      case 'GOAL': return 'Tor';
      case 'YELLOW_CARD': return t('cardDialog.yellowCard');
      case 'RED_CARD':
        return cardKindOf(e) === 'YELLOW_RED' ? t('cardDialog.yellowRedCard') : t('cardDialog.redCard');
      case 'TIME_PENALTY': return sportGlossary.terms.timePenalty.de;
      case 'SUBSTITUTION': return 'Auswechslung';
      case 'FOUL': return 'Foul';
      default: return 'Ereignis';
    }
  };

  const formatTime = (seconds?: number) => {
    if (seconds === undefined) {return '--:--';}
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const handleSave = useCallback(() => {
    if (!event) {return;}

    // G10: nur senden, was sich geaendert hat; keine Aenderung -> nichts senden.
    const original = event.playerNumber ?? event.payload?.playerNumber;
    const parsed = parseJerseyNumberInput(playerNumber);
    if (parsed === 'ungueltig') { // @SL-172: außerhalb 1–99 nie senden; eine unveränderte Altdaten-Nummer lässt der Dialog stehen
      if (playerNumber === original?.toString()) {onClose();}
      return;
    }
    const next = parsed ?? undefined;
    if (next !== original) {
      onUpdate(event.id, next === undefined ? { clearPlayerNumber: true } : { playerNumber: next });
    }
    onClose();
  }, [event, playerNumber, onUpdate, onClose]);
  // Eine unveränderte Altdaten-Nummer außerhalb 1–99 ist kein Tippfehler dieser Eingabe: kein Hinweis, Speichern bleibt möglich.
  const originalNumber = event ? (event.playerNumber ?? event.payload?.playerNumber) : undefined;
  const numberInvalid = parseJerseyNumberInput(playerNumber) === 'ungueltig' && playerNumber !== originalNumber?.toString();

  const handleDelete = useCallback(() => {
    if (!event) {return;}
    onDelete(event.id);
    onClose();
  }, [event, onDelete, onClose]);

  if (!isOpen || !event) {
    return null;
  }

  return (
    <DialogSurface
      isOpen={isOpen}
      onClose={onClose}
      maxWidth={dialogWidths.sm}
      labelledBy="event-edit-dialog-title"
      panelClassName={moduleStyles.dialogOverlay}
    >
      <div style={styles.dialog}>
        {/* Header */}
        <div style={styles.header}>
          <span style={styles.eventIcon}>{getEventIcon(event)}</span>
          <div>
            <h2 id="event-edit-dialog-title" style={styles.title}>
              {t('eventEditDialog.title', { label: getEventTypeLabel(event) })}
            </h2>
            <p style={styles.subtitle}>
              {getTeamName(getEventTeamId(event))} · {formatTime(getEventTimeSeconds(event))}
            </p>
          </div>
        </div>

        {/* Incomplete Warning */}
        {event.incomplete && (
          <div style={styles.warningBanner}>
            <span style={styles.warningIcon}>⚠️</span>
            <span>Spielernummer fehlt noch</span>
          </div>
        )}

        {/* Player Number Input (G5: gesperrt mit Grund, wenn amendLocked) */}
        <EventNumberField
          value={playerNumber}
          onChange={setPlayerNumber}
          lockedReason={amendLocked}
          invalidHint={numberInvalid ? t('eventEditDialog.numberInvalid') : undefined}
        />

        {/* Actions */}
        {showDeleteConfirm ? (
          <div style={styles.deleteConfirmSection}>
            <p style={styles.deleteConfirmText}>Ereignis wirklich löschen?</p>
            <div style={styles.actions}>
              <button
                style={styles.cancelButton}
                onClick={() => setShowDeleteConfirm(false)}
              >
                Abbrechen
              </button>
              <button
                style={styles.deleteConfirmButton}
                onClick={handleDelete}
              >
                Ja, löschen
              </button>
            </div>
          </div>
        ) : (
          <div style={styles.actions}>
            <button
              style={{ ...styles.deleteButton, ...(deleteBlocked ? styles.blocked : {}) }}
              onClick={() => setShowDeleteConfirm(true)}
              disabled={deleteBlocked !== undefined}
              data-testid="event-edit-delete"
            >
              Löschen
            </button>
            <button
              style={{ ...styles.saveButton, ...(amendLocked ? styles.blocked : {}) }}
              onClick={handleSave}
              disabled={amendLocked !== undefined || numberInvalid}
              data-testid="event-edit-save"
            >
              Speichern
            </button>
          </div>
        )}
        {deleteBlocked && !showDeleteConfirm && (
          <p style={styles.blockedHint} data-testid="event-edit-delete-hint" role="status">{deleteBlocked}</p>
        )}
      </div>
    </DialogSurface>
  );
}

const styles: Record<string, React.CSSProperties> = {
  dialog: {
    padding: cssVars.spacing.xl,
    display: 'flex',
    flexDirection: 'column',
    gap: cssVars.spacing.lg,
  },
  header: {
    display: 'flex',
    alignItems: 'center',
    gap: cssVars.spacing.md,
  },
  eventIcon: {
    fontSize: '32px',
  },
  title: {
    fontSize: cssVars.fontSizes.lg,
    fontWeight: 600,
    color: cssVars.colors.textPrimary,
    margin: 0,
  },
  subtitle: {
    fontSize: cssVars.fontSizes.sm,
    color: cssVars.colors.textSecondary,
    margin: 0,
  },
  warningBanner: {
    display: 'flex',
    alignItems: 'center',
    gap: cssVars.spacing.sm,
    padding: cssVars.spacing.md,
    backgroundColor: cssVars.colors.warningBannerBg,
    borderRadius: cssVars.borderRadius.md,
    color: cssVars.colors.warningSolid,
    fontSize: cssVars.fontSizes.sm,
    fontWeight: 500,
  },
  warningIcon: {
    fontSize: cssVars.fontSizes.md,
  },
  actions: {
    display: 'flex',
    gap: cssVars.spacing.md,
    marginTop: cssVars.spacing.sm,
  },
  deleteButton: {
    flex: 1,
    padding: cssVars.spacing.md,
    fontSize: cssVars.fontSizes.md,
    fontWeight: 500,
    backgroundColor: 'transparent',
    color: cssVars.colors.error,
    border: `1px solid ${cssVars.colors.error}`,
    borderRadius: cssVars.borderRadius.lg,
    cursor: 'pointer',
    minHeight: 48,
  },
  saveButton: {
    flex: 1,
    padding: cssVars.spacing.md,
    fontSize: cssVars.fontSizes.md,
    fontWeight: 600,
    backgroundColor: cssVars.colors.primary,
    color: cssVars.colors.onPrimary,
    border: 'none',
    borderRadius: cssVars.borderRadius.lg,
    cursor: 'pointer',
    minHeight: 48,
  },
  deleteConfirmSection: {
    display: 'flex',
    flexDirection: 'column',
    gap: cssVars.spacing.md,
    padding: cssVars.spacing.md,
    backgroundColor: cssVars.colors.dangerActionBg,
    borderRadius: cssVars.borderRadius.lg,
  },
  deleteConfirmText: {
    fontSize: cssVars.fontSizes.md,
    color: cssVars.colors.error,
    margin: 0,
    textAlign: 'center',
    fontWeight: 500,
  },
  blocked: {
    opacity: 0.5,
    cursor: 'not-allowed',
  },
  blockedHint: {
    margin: 0,
    textAlign: 'center',
    fontSize: cssVars.fontSizes.sm,
    color: cssVars.colors.textSecondary,
  },
  cancelButton: {
    flex: 1,
    padding: cssVars.spacing.md,
    fontSize: cssVars.fontSizes.md,
    fontWeight: 500,
    backgroundColor: 'transparent',
    color: cssVars.colors.textSecondary,
    border: `1px solid ${cssVars.colors.borderDefault}`,
    borderRadius: cssVars.borderRadius.lg,
    cursor: 'pointer',
    minHeight: 48,
  },
  deleteConfirmButton: {
    flex: 1,
    padding: cssVars.spacing.md,
    fontSize: cssVars.fontSizes.md,
    fontWeight: 600,
    backgroundColor: cssVars.colors.error,
    color: cssVars.colors.onError,
    border: 'none',
    borderRadius: cssVars.borderRadius.lg,
    cursor: 'pointer',
    minHeight: 48,
  },
};

export default EventEditDialog;
