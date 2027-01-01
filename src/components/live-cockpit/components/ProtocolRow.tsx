/**
 * ProtocolRow (M3): gemeinsame Protokoll-Zeile fuer Sidebar (Desktop) und EventLogBottomSheet
 * (Mobil) -- Icon, Beschreibung, Zeit, ⚠-Hinweis, Kennwort „zurueckgenommen“, Bearbeiten-Knopf.
 * Zurueckgenommene Eintraege sind durchgestrichen und nicht bearbeitbar (G6).
 */
import { type CSSProperties, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { cssVars, iconSizeValues, touchTargets } from '../../../design-tokens';
import type { RuntimeMatchEvent } from '../../../types/tournament';
import type { MinutenRegeln } from '../../../core/match/spielminute';
import { bindTrailingNumber, splitProtocolText } from './protocolText';
import { protokollZeit } from './protokollZeit';
import { retractedMarkStyle, retractedRowStyle, formatTime, type ProtocolEntry } from './protocolEntries';
import { cardKindOf } from '../../../utils/cardKind';
import { FOUL_SYMBOL } from '../../../utils/eventSymbols';
import { KartenSymbol } from '../../ui/atoms/KartenSymbol';
import { MatchIcons } from '../../ui/IconsMatch';

export interface ProtocolRowProps {
  entry: ProtocolEntry;
  description: string;
  variant: 'sidebar' | 'sheet';
  /** Sidebar: letzte Zeile ohne Trennlinie. */
  isLast?: boolean;
  /** BottomSheet: STATUS_CHANGE ist nicht bearbeitbar (BUG-002). */
  editable?: boolean;
  onEventEdit?: (event: RuntimeMatchEvent) => void;
  /** Abschnitte und reguläre Spielzeit: Spielminute am Abschnittsende; Ereignisse der Verlängerung behalten bis PR-25 mm:ss. */
  minutenRegeln?: MinutenRegeln;
}

const getEventIcon = (event: ProtocolEntry['event']): ReactNode => {
  switch (event.type) {
    case 'GOAL': return <MatchIcons.Ball size={iconSizeValues.xs} />;
    case 'YELLOW_CARD': return <KartenSymbol art="YELLOW" />;
    // F3b2 (Ruling PC30): Gelb-Rot NUR ueber cardKindOf unterscheiden.
    case 'RED_CARD': return <KartenSymbol art={cardKindOf(event) === 'YELLOW_RED' ? 'YELLOW_RED' : 'RED'} />;
    case 'TIME_PENALTY': return '⏱';
    case 'SUBSTITUTION': return '🔄';
    case 'FOUL': return FOUL_SYMBOL;
    case 'STATUS_CHANGE': return '▶️';
    default: return '•';
  }
};

export function ProtocolRow({
  entry,
  description,
  variant,
  isLast = false,
  editable = true,
  onEventEdit,
  minutenRegeln,
}: ProtocolRowProps) {
  const { t, i18n } = useTranslation('cockpit');
  const { event, retracted } = entry;
  // @EK-011: durch eine Korrektur entfallen – wie zurückgenommen dargestellt, aber eigens benannt.
  const removed = retracted && event.removedByCorrection === true;
  const icon = getEventIcon(event);
  const time = protokollZeit(event, minutenRegeln);
  const isIncomplete = !retracted && event.incomplete === true;
  const canEdit = !!onEventEdit && !retracted && editable;

  const sidebarRowStyle: CSSProperties = {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: `${cssVars.spacing.sm} 0`,
    borderBottom: `1px solid ${cssVars.colors.borderSolid}`,
    fontSize: cssVars.fontSizes.sm,
  };

  const sheetRowStyle: CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: cssVars.spacing.md,
    backgroundColor: cssVars.colors.surfaceElevated,
    border: `1px solid ${cssVars.colors.border}`,
    borderRadius: cssVars.borderRadius.md,
    minHeight: 56,
    gap: cssVars.spacing.sm,
  };

  const rowStyle: CSSProperties = variant === 'sidebar'
    ? {
        ...sidebarRowStyle,
        borderBottom: isLast ? 'none' : sidebarRowStyle.borderBottom,
        ...(retracted ? retractedRowStyle : {}),
      }
    : { ...sheetRowStyle, ...(retracted ? retractedRowStyle : {}) };

  const incompleteStyle: CSSProperties = {
    color: cssVars.colors.warning,
    marginLeft: cssVars.spacing.xs,
  };

  const logEntryRightStyle: CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    gap: cssVars.spacing.xs,
  };

  const logTimeStyle: CSSProperties = {
    color: cssVars.colors.textMuted,
    fontVariantNumeric: 'tabular-nums',
  };

  const sidebarEditButtonStyle: CSSProperties = {
    background: 'transparent',
    border: 'none',
    padding: cssVars.spacing.xs,
    cursor: 'pointer',
    fontSize: cssVars.fontSizes.sm,
    color: cssVars.colors.textMuted,
    borderRadius: cssVars.borderRadius.sm,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    transition: 'color 0.15s ease',
    minWidth: touchTargets.minimum,
    minHeight: touchTargets.minimum,
  };

  const eventInfoStyle: CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    gap: cssVars.spacing.sm,
    flex: 1,
    minWidth: 0,
  };

  /** Feste Breite: Uhrzeit und Text beginnen in jeder Zeilenart an derselben Stelle (Symbole sind verschieden breit). */
  const iconStyle: CSSProperties = {
    fontSize: cssVars.fontSizes.lg,
    flexShrink: 0,
    width: cssVars.spacing.lg,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  };

  const timeStyle: CSSProperties = {
    fontSize: cssVars.fontSizes.sm,
    fontWeight: cssVars.fontWeights.semibold,
    fontVariantNumeric: 'tabular-nums',
    color: cssVars.colors.textSecondary,
  };

  /** Handy-Blatt: die Beschreibung bricht an Leerzeichen um, nie mitten im Wort und nie mit „…“ (@OB-021, @OB-025). */
  const descStyle: CSSProperties = {
    fontSize: cssVars.fontSizes.sm,
    color: cssVars.colors.textPrimary,
    whiteSpace: 'normal',
    overflowWrap: 'normal',
    wordBreak: 'normal',
    hyphens: 'manual',
  };
  const sheetTextStyle: CSSProperties = { display: 'flex', flexDirection: 'column', minWidth: 0, flex: 1 };

  const sheetEditButtonStyle: CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: cssVars.spacing.sm,
    backgroundColor: cssVars.colors.primary,
    color: cssVars.colors.onPrimary,
    border: 'none',
    borderRadius: cssVars.borderRadius.sm,
    fontSize: cssVars.fontSizes.sm,
    fontWeight: cssVars.fontWeights.medium,
    cursor: 'pointer',
    minWidth: 80,
    minHeight: 44,
  };

  // @SL-242: Zeitstrafe, die ein gültiges Gegentor beendet hat -- abgeleitet, nur im Cockpit-Protokoll; zurückgenommene Zeilen tragen nichts.
  const endedBySeconds = event.type === 'TIME_PENALTY' && !retracted ? event.endedByGoalSeconds : undefined;
  const endedNote = endedBySeconds === undefined ? null : t('sidebar.penaltyEndedByGoal', { time: formatTime(endedBySeconds) });
  const spokenDescription = endedNote === null ? description : `${description}, ${endedNote}`;
  const endedNoteStyle: CSSProperties = {
    display: 'block',
    fontSize: cssVars.fontSizes.xs,
    color: cssVars.colors.textSecondary,
    whiteSpace: 'normal',
    overflowWrap: 'normal',
  };
  const endedNoteElement = endedNote === null ? null : (
    <span style={endedNoteStyle} data-testid="event-penalty-ended-by-goal">{endedNote}</span>
  );

  const warning = isIncomplete ? <span style={incompleteStyle}>⚠️</span> : null;
  const discarded = entry.discarded;
  const discardedText = discarded
    ? t('sidebar.discardedMark', {
        by: discarded.by ?? t('sidebar.discardedByLead'),
        time: new Date(discarded.at).toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' }),
      })
    : null;
  const mark = discardedText !== null ? (
    <span style={retractedMarkStyle} data-testid="event-discarded-mark">{discardedText}</span>
  ) : removed ? (
    // Eigene Zeile auf der Textkante; `inline-block`, damit der Durchstrich der Zeile nicht auf die Markierung übergeht.
    <span style={{ ...retractedMarkStyle, width: '100%', marginLeft: 0 }} data-testid="event-removed-mark">
      {t('sidebar.removedMark')}
    </span>
  ) : retracted ? (
    <span style={retractedMarkStyle} data-testid="event-retracted-mark">
      {t('sidebar.retractedMark')}
    </span>
  ) : null;

  const handleEditClick = (e: { stopPropagation: () => void }) => {
    e.stopPropagation();
    onEventEdit?.(event);
  };

  return (
    <div
      style={rowStyle}
      data-event-type={event.type}
      data-testid={discardedText !== null ? 'event-row-discarded' : removed ? 'event-row-removed' : retracted ? 'event-row-retracted' : undefined}
      aria-label={discardedText !== null ? `${description} – ${discardedText}` : removed ? t('sidebar.removedAria', { description }) : retracted ? t('sidebar.retractedAria', { description }) : undefined}
    >
      {variant === 'sidebar' ? (
        <>
          <span style={{ minWidth: 0 }}>
            {icon} {description}
            {warning}
            {mark}
            {endedNoteElement}
          </span>
          <div style={logEntryRightStyle}>
            <span style={logTimeStyle}>{time}</span>
            {canEdit && (
              <button
                style={sidebarEditButtonStyle}
                onClick={handleEditClick}
                aria-label={t('sidebar.editAria', { description: spokenDescription })}
                title={t('sidebar.edit')}
              >
                ✏️
              </button>
            )}
            {removed && onEventEdit && editable && <span style={{ minWidth: touchTargets.minimum }} data-testid="event-edit-placeholder" aria-hidden="true" />}
          </div>
        </>
      ) : (
        <>
          <div style={eventInfoStyle}>
            <span style={iconStyle}>{icon}</span>
            <div style={sheetTextStyle}>
              <span style={timeStyle}>{time}</span>
              <span style={descStyle}>
                {splitProtocolText(bindTrailingNumber(description)).map((part, index) => (
                  part.keepTogether ? <span key={index} style={{ whiteSpace: 'nowrap' }}>{part.text}</span> : part.text
                ))}
                {warning}
                {mark}
              </span>
              {endedNoteElement}
            </div>
          </div>
          {canEdit && (
            <button style={sheetEditButtonStyle} onClick={handleEditClick} aria-label={`${spokenDescription} bearbeiten`}>
              ✏️ Bearbeiten
            </button>
          )}
        </>
      )}
    </div>
  );
}

export default ProtocolRow;
