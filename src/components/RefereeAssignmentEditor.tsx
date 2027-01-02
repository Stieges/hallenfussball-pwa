/**
 * RefereeAssignmentEditor - UI für manuelle SR-Zuweisung mit Drag & Drop
 *
 * Features:
 * - Dropdown/Select für jedes Match zur SR-Änderung
 * - Drag & Drop Interface für komfortable Bedienung
 * - Anzeige der aktuellen Verteilung & Workload
 * - Reset auf automatische Zuweisung, nach Rückfrage, nur für offene Spiele (@W3-034)
 * - Angepfiffene Spiele (läuft, Halbzeit, beendet) sind gesperrt (@ZP-093); Auswahl aus `refereeChoices` (@W3-011)
 */

import { CSSProperties, useState } from 'react';
import { ScheduledMatch } from '../core/generators';
import { RefereeConfig, Team } from '../types/tournament';
import { cssVars, iconSizeValues } from '../design-tokens'
import { useTranslation } from 'react-i18next';
import { Button } from './ui';
import { WrapSelect } from './ui/atoms/WrapSelect';
import { Icons } from './ui/Icons';
import { useBreakpoint } from '../hooks/useBreakpoint';
import { ConfirmDialog, useConfirmDialog } from './ui/ConfirmDialog';
import { useRefereeChoices } from './schedule/refereeChoices';

/**
 * Check if a referee is already assigned to an overlapping match
 * Returns the conflicting match if there's a conflict, otherwise null
 */
function findOverlappingConflict(
  matches: ScheduledMatch[],
  targetMatchId: string,
  refereeNumber: number
): ScheduledMatch | null {
  const targetMatch = matches.find(m => m.id === targetMatchId);
  if (!targetMatch) {return null;}

  // Find all matches where this referee is assigned
  const refereeMatches = matches.filter(m => m.referee === refereeNumber && m.id !== targetMatchId);

  // Check for time overlaps
  for (const match of refereeMatches) {
    // Check if times overlap
    const targetStart = targetMatch.startTime.getTime();
    const targetEnd = targetMatch.endTime.getTime();
    const matchStart = match.startTime.getTime();
    const matchEnd = match.endTime.getTime();

    // Overlap occurs if: (start1 < end2) AND (start2 < end1)
    if (targetStart < matchEnd && matchStart < targetEnd) {
      return match;
    }
  }

  return null;
}

/** Zeichen vor dem Titel; um dieselbe Breite rückt der Hinweis darunter ein. */
const TOGGLE_ICON = iconSizeValues.sm;

interface RefereeAssignmentEditorProps {
  matches: ScheduledMatch[];
  refereeConfig: RefereeConfig;
  onAssignmentChange: (matchId: string, refereeNumber: number | null) => void;
  /** wird erst nach der Rückfrage aufgerufen */
  onResetAssignments: () => void;
  /** Teams des Turniers (Modus „Teams pfeifen“: Auswahl mit Teamnamen) */
  teams?: readonly Team[];
  /** Angepfiffene Spiele: Auswahl gesperrt (@ZP-093) */
  lockedMatchIds?: ReadonlySet<string>;
}

export const RefereeAssignmentEditor: React.FC<RefereeAssignmentEditorProps> = ({
  matches,
  refereeConfig,
  onAssignmentChange,
  onResetAssignments,
  teams,
  lockedMatchIds,
}) => {
  const { t } = useTranslation('wizard');
  const { t: tt } = useTranslation('tournament');
  // Handy: ohne eigenen Kasten, damit die Breite reicht. Bis Tablet: Auswahl unter der Spielangabe, sonst wird eines gequetscht
  const { isMobile, isMobileOrTablet: isStacked } = useBreakpoint();
  const choices = useRefereeChoices(refereeConfig, teams);
  const resetDialog = useConfirmDialog({ title: t('refereeEditor.resetTitle'), message: t('refereeEditor.resetMessage'), variant: 'warning', confirmText: t('refereeEditor.resetConfirm') });
  // @OB-017: Zeitkonflikt-Rückfrage im Dialog der App, nie als Fenster des Browsers
  const conflictDialog = useConfirmDialog({
    title: t('refereeConflict.title'),
    message: '',
    variant: 'warning',
    confirmText: t('refereeConflict.confirm'),
  });
  const [draggedReferee, setDraggedReferee] = useState<number | null>(null);
  const [dragOverMatch, setDragOverMatch] = useState<string | null>(null);
  const [isCollapsed, setIsCollapsed] = useState(true); // Collapsed by default

   
  if (!refereeConfig || refereeConfig.mode === 'none') {
    return null;
  }

  const numberOfReferees = refereeConfig.numberOfReferees ?? 2;
  const nameOf = (n: number): string => choices.find((c) => c.value === n)?.label ?? String(n);

  // Calculate referee workload
  const refereeWorkload: Record<number, number> = {};
  matches.forEach(match => {
    if (match.referee) {
      refereeWorkload[match.referee] = (refereeWorkload[match.referee] ?? 0) + 1;
    }
  });

  // Eine Quelle der Auswahl (refereeChoices), hier mit der Zahl der Spiele je Schiedsrichter
  const refereeOptions = [
    { value: '', label: t('refereeEditor.noReferee') },
    ...choices.map((c) => ({ value: String(c.value), label: t('refereeEditor.optionCount', { label: c.label, count: refereeWorkload[c.value] ?? 0 }) })),
  ];

  // Fragt nach, wenn sich die Einteilung zeitlich mit einem anderen Spiel überschneidet; true = zuweisen
  const confirmConflict = async (matchId: string, refereeNumber: number): Promise<boolean> => {
    const conflict = findOverlappingConflict(matches, matchId, refereeNumber);
    if (!conflict) { return true; }
    const refName = nameOf(refereeNumber);
    return conflictDialog.confirm({
      message: t('refereeConflict.message', { refName, matchNumber: conflict.matchNumber, time: conflict.time }),
    });
  };

  // Drag & Drop Handlers
  const handleDragStart = (refereeNumber: number) => {
    setDraggedReferee(refereeNumber);
  };

  const handleDragEnd = () => {
    setDraggedReferee(null);
    setDragOverMatch(null);
  };

  const handleDragOver = (e: React.DragEvent, matchId: string) => {
    e.preventDefault();
    setDragOverMatch(matchId);
  };

  const handleDragLeave = () => {
    setDragOverMatch(null);
  };

  const handleDrop = async (e: React.DragEvent, matchId: string) => {
    e.preventDefault();
    const refereeNumber = draggedReferee;
    if (refereeNumber !== null && !lockedMatchIds?.has(matchId) && await confirmConflict(matchId, refereeNumber)) {
      onAssignmentChange(matchId, refereeNumber);
    }
    setDraggedReferee(null);
    setDragOverMatch(null);
  };

  // auch „Kein Schiedsrichter“ ist eine Wahl, die sich zurücksetzen lässt (@W3-048)
  const hasManualAssignments = Object.keys(refereeConfig.manualAssignments ?? {}).length + (refereeConfig.handAssignments?.length ?? 0) > 0;

  // Styles
  const containerStyle: CSSProperties = {
    marginTop: '24px',
    // Am Handy nur eine Linie nach oben: ein Kasten nähme der Auswahl Breite weg
    ...(isMobile
      ? { paddingTop: cssVars.spacing.sm, borderTop: `1px solid ${cssVars.colors.accentLight}` }
      : {
          padding: '20px',
          background: cssVars.colors.accentSubtle,
          borderRadius: cssVars.borderRadius.md,
          border: `1px solid ${cssVars.colors.accentLight}`,
        }),
  };

  const headerStyle: CSSProperties = {
    display: 'flex',
    justifyContent: 'space-between', flexWrap: 'wrap', gap: cssVars.spacing.sm, // Taste bricht am Handy um
    alignItems: 'center',
    marginBottom: isCollapsed ? '0' : '20px',
    cursor: 'pointer',
    userSelect: 'none',
  };

  const titleStyle: CSSProperties = {
    fontSize: cssVars.fontSizes.lg,
    fontWeight: cssVars.fontWeights.semibold,
    color: cssVars.colors.accent,
    margin: 0,
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
  };

  const toggleStyle: CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    gap: cssVars.spacing.sm,
    minHeight: cssVars.touchTargets.minimum,
    padding: 0,
    background: 'none',
    border: 'none',
    color: 'inherit',
    font: 'inherit',
    textAlign: 'left',
    cursor: 'pointer',
  };

  const toggleIconStyle: CSSProperties = {
    display: 'flex',
    flexShrink: 0,
    transition: 'transform 0.2s ease',
    transform: isCollapsed ? 'rotate(-90deg)' : 'rotate(0deg)',
  };

  const refereeGridStyle: CSSProperties = {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))',
    gap: '12px',
    marginBottom: '24px',
  };

  const refereeCardStyle = (): CSSProperties => ({
    padding: '12px',
    background: cssVars.colors.background,
    border: `2px solid ${cssVars.colors.accent}`,
    borderRadius: cssVars.borderRadius.md,
    textAlign: 'center',
    cursor: 'grab',
    transition: 'opacity 0.2s ease',
    userSelect: 'none',
  });

  const refereeCardDraggingStyle: CSSProperties = {
    opacity: 0.5,
    cursor: 'grabbing',
  };

  const matchesListStyle: CSSProperties = {
    display: 'flex',
    flexDirection: 'column',
    gap: isMobile ? 0 : '8px',
    maxHeight: '500px',
    overflowY: 'auto',
    padding: isMobile ? 0 : '4px',
  };

  const matchRowStyle = (matchId: string): CSSProperties => {
    // feste Nummernspalte, damit die Teamnamen untereinander stehen
    const columns = `${cssVars.spacing.xxl} 1fr`;
    const dragged = dragOverMatch === matchId;
    return {
      display: 'grid',
      gridTemplateColumns: isStacked ? columns : '60px 1fr fit-content(50%)',
      gap: '12px',
      alignItems: 'center',
      // nur der Grund beim Ziehen: Rahmen mitzublenden ließe sie beim Drehen dunkel aufblitzen
      transition: 'background-color 0.2s ease',
      // Am Handy nur Trennlinien, kein weißer Kasten
      ...(isMobile
        ? {
            padding: `${cssVars.spacing.md} 0`,
            background: dragged ? cssVars.colors.accentLight : 'transparent',
            borderBottom: `1px solid ${cssVars.colors.border}`,
          }
        : {
            padding: '12px',
            background: dragged ? cssVars.colors.accentLight : cssVars.colors.background,
            border: `1px solid ${dragged ? cssVars.colors.accent : cssVars.colors.border}`,
            borderRadius: cssVars.borderRadius.sm,
          }),
    };
  };

  const matchNumberStyle: CSSProperties = {
    fontSize: cssVars.fontSizes.md,
    fontWeight: cssVars.fontWeights.bold,
    color: cssVars.colors.primary,
  };

  const matchInfoStyle: CSSProperties = {
    fontSize: cssVars.fontSizes.sm,
    color: cssVars.colors.textPrimary,
  };

  return (
    <div style={containerStyle} className="referee-assignment-editor">
      <div style={headerStyle} onClick={() => setIsCollapsed(!isCollapsed)}>
        <div>
          <h3 style={titleStyle}>
            {/* Klick und Tastatur laufen zum Kopf hoch, der auf- und zuklappt */}
            <button type="button" aria-expanded={!isCollapsed} style={toggleStyle}>
              <span style={toggleIconStyle}><Icons.ChevronDown size={TOGGLE_ICON} /></span>
              {t('refereeEditor.title')}
            </button>
          </h3>
          {isCollapsed && (
            <p style={{ fontSize: cssVars.fontSizes.sm, color: cssVars.colors.textSecondary, margin: '4px 0 0', paddingLeft: `calc(${String(TOGGLE_ICON)}px + ${cssVars.spacing.sm})` }}>
              {t('refereeEditor.expandHint')}
            </p>
          )}
        </div>
        {!isCollapsed && hasManualAssignments && (
          <div onClick={(e) => e.stopPropagation()}>
            <Button
              variant="secondary"
              onClick={() => { void resetDialog.confirm().then((ok) => { if (ok) { onResetAssignments(); } }); }}
              style={{ fontSize: cssVars.fontSizes.sm, padding: '8px 16px' }}
              data-testid="referee-reset"
            >
              {t('refereeEditor.reset')}
            </Button>
          </div>
        )}
      </div>

      {/* Collapsible Content */}
      {!isCollapsed && (
        <>
      {/* Referee Drag Source */}
      {refereeConfig.mode === 'organizer' && (
        <>
          <p style={{ fontSize: cssVars.fontSizes.sm, fontWeight: cssVars.fontWeights.semibold, color: cssVars.colors.textPrimary, marginBottom: '12px' }}>
            {t('refereeEditor.available')}
          </p>
          <div style={refereeGridStyle}>
            {Array.from({ length: numberOfReferees }, (_, i) => i + 1).map(refNum => (
              <div
                key={refNum}
                draggable
                onDragStart={() => handleDragStart(refNum)}
                onDragEnd={handleDragEnd}
                style={{
                  ...refereeCardStyle(),
                  ...(draggedReferee === refNum ? refereeCardDraggingStyle : {}),
                }}
              >
                <div style={{ fontSize: cssVars.fontSizes.md, fontWeight: cssVars.fontWeights.bold, marginBottom: '4px' }}>
                  {nameOf(refNum)}
                </div>
                <div style={{ fontSize: cssVars.fontSizes.xs, color: cssVars.colors.textSecondary }}>
                  {t('refereeEditor.workload', { count: refereeWorkload[refNum] ?? 0 })}
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {/* Matches List with Dropzones */}
      <p style={{ fontSize: cssVars.fontSizes.sm, fontWeight: cssVars.fontWeights.semibold, color: cssVars.colors.textPrimary, marginTop: '24px', marginBottom: '12px' }}>
        {t('refereeEditor.matches')}
      </p>
      <div style={matchesListStyle}>
        {matches.map(match => (
          <div
            key={match.id}
            style={matchRowStyle(match.id)}
            onDragOver={(e) => handleDragOver(e, match.id)}
            onDragLeave={handleDragLeave}
            onDrop={(e) => { void handleDrop(e, match.id); }}
          >
            <div style={matchNumberStyle}>
              #{match.matchNumber}
            </div>
            <div style={matchInfoStyle}>
              <div style={{ fontWeight: cssVars.fontWeights.semibold }}>
                {match.homeTeam} - {match.awayTeam}
              </div>
              <div style={{ fontSize: cssVars.fontSizes.xs, color: cssVars.colors.textSecondary }}>
                {t('refereeEditor.matchMeta', { time: match.time, field: match.field })}
              </div>
            </div>
            <div style={isStacked ? { gridColumn: '1 / -1' } : undefined}>
            {/* Auswahl, die den gewählten Eintrag ganz zeigt (Teamnamen brechen um statt „…“, C-VORSCHAU-ASSISTENT-OPTIKRESTE) */}
            <WrapSelect
              ariaLabel={tt('sortable.refereeForMatch', { number: match.matchNumber })}
              textSize="lg"
              disabled={lockedMatchIds?.has(match.id)}
              data-testid={`referee-select-${match.id}`}
              value={match.referee?.toString() ?? ''}
              onChange={(value) => {
                const refNum = value ? parseInt(value) : null;
                void (async () => {
                  if (refNum !== null && !(await confirmConflict(match.id, refNum))) { return; }
                  onAssignmentChange(match.id, refNum);
                })();
              }}
              options={refereeOptions}
            />
            </div>
          </div>
        ))}
      </div>
        </>
      )}

      <style>{`
        .referee-assignment-editor {
          /* Custom scrollbar */
        }
        .referee-assignment-editor::-webkit-scrollbar {
          width: 8px;
        }
        .referee-assignment-editor::-webkit-scrollbar-track {
          background: ${cssVars.colors.border};
          border-radius: 4px;
        }
        .referee-assignment-editor::-webkit-scrollbar-thumb {
          background: ${cssVars.colors.primary};
          border-radius: 4px;
        }
        .referee-assignment-editor::-webkit-scrollbar-thumb:hover {
          background: ${cssVars.colors.secondary};
        }
      `}</style>
      <ConfirmDialog {...conflictDialog.dialogProps} />
      <ConfirmDialog {...resetDialog.dialogProps} />
    </div>
  );
};
