/**
 * FinalStageTable - die Tabelle der Finalrunde für Laptop und Tablet (Spielplan der Turnierleitung, Zuschauer, Druck).
 * Zeile je Spiel mit Ziehen/Tauschen (@ZP-100), Aktionsauswahl (@SL-193) und Eingabe im Ergebnisfeld.
 * Ist eine Seite der Paarung noch offen, gibt es weder Tor-Felder noch „Nicht angetreten“ (@TM-154).
 */
import { CSSProperties, Fragment } from 'react';
import type { RestPause } from '../../core/generators/knockoutRestGaps';
import { PhasePauseTableRow, RestPauseTableRow } from './RestPauseRow';
import type { PhasePause } from '../../core/generators/finalsPhasePause';
import { useTranslation } from 'react-i18next';
import { cssVars } from '../../design-tokens';
import type { ScheduledMatch } from '../../core/generators';
import type { ScoreCommitResult } from '../ui/molecules';
import { hasOpenSide, matchViewOf, sideDisplay, sideName, type SideContext } from './matchSides';
import { finalMatchLabel } from './finalMatchLabel';
import { MatchScoreCell } from './MatchScoreCell';
import { FinalSortableRow } from './FinalSortableRow';
import { MatchForfeitAction, type MatchForfeitActions } from './MatchForfeitAction';
import { resultFigures, type ResultFigures, type ResultStatus } from './matchResult';
import { MatchStatusBadge } from '../ui/molecules/MatchStatusBadge';
import { LeadDecidedNote, ShortLabel, WrapSelect } from '../ui/atoms';
import { SlashBreaks } from '../ui/atoms/TeamName';
import { MatchMenuSlot, OriginalTimeNote } from './MatchTimeShiftSlots';
import { useMatchMenuColumn } from './matchTimeShiftContext';
import { SwapWithButton } from './SwapWithButton';
import { MatchNeuBesetztSlot } from './MatchNeuBesetztSlot';
import { MatchActionTrigger } from './actionMenu/MatchActionTrigger';
import type { RefereeChoice } from './refereeChoices';
import { RefereeTeam } from '../ui/atoms/RefereeTeam';

export interface FinalStageTableProps {
  sortedMatches: ScheduledMatch[];
  sides: SideContext;
  statusOf: (match: ScheduledMatch) => ResultStatus;
  showReferees: boolean;
  showFields: boolean;
  editingSchedule: boolean;
  editable: boolean;
  canEndRunning: boolean;
  canSwap: boolean;
  pendingChanges?: { refereeAssignments: Record<string, number | null>; fieldAssignments: Record<string, number> };
  refereeChoiceList: RefereeChoice[];
  /** „Teams pfeifen“: Teamname zur Nummer, sonst `undefined` (@W3-055) */
  refereeTeamOf: (number: number | undefined) => string | undefined;
  fieldOptions: Array<{ value: number; label: string }>;
  openMenu?: (matchId: string) => void;
  inlineForfeit?: MatchForfeitActions;
  onScoreChange?: (matchId: string, scoreA: number, scoreB: number) => ScoreCommitResult;
  onRefereeChange?: (matchId: string, refereeNumber: number | null) => void;
  onFieldChange?: (matchId: string, fieldNumber: number) => void;
  changeAuthorOf?: (matchId: string) => Promise<string | null>;
  /** Eingeschobene Mindestpausen (@W4-010) */
  restPauses?: readonly RestPause[];
  showRestReason?: boolean;
  phasePause?: PhasePause;
}

export const FinalStageTable: React.FC<FinalStageTableProps> = ({
  sortedMatches, sides, statusOf, showReferees, showFields, editingSchedule, editable, canEndRunning, canSwap, pendingChanges,
  refereeChoiceList, refereeTeamOf, fieldOptions, openMenu, inlineForfeit, onScoreChange, onRefereeChange, onFieldChange, changeAuthorOf, restPauses, showRestReason, phasePause,
}) => {
  const { t } = useTranslation('tournament');
  // @ZP-122: das Menü ⋮ hat eine eigene Spalte ganz rechts, in der Uhrzeit-Zelle rutschte es in eine zweite Zeile
  const showMenu = useMatchMenuColumn() && !editingSchedule;
  const columnCount = 6 + Number(editingSchedule) + Number(showReferees) + Number(showFields) + Number(showMenu);
  // @ZP-118: im Bearbeiten-Modus schmalerer Seitenabstand, damit Auswahlfelder und Namen Platz haben (1024 px, lange Namen)
  const cellX = editingSchedule ? cssVars.spacing.xs : cssVars.spacing.sm;
  const tableStyle: CSSProperties = {
    width: '100%',
    borderCollapse: 'collapse',
    fontSize: cssVars.fontSizes.sm,
    minWidth: '600px',
  };
  const thStyle: CSSProperties = {
    background: cssVars.colors.accent,
    color: cssVars.colors.background,
    padding: `10px ${cellX}`,
    textAlign: 'left',
    fontWeight: cssVars.fontWeights.semibold,
    borderBottom: `2px solid ${cssVars.colors.border}`,
  };
  const tdStyle: CSSProperties = {
    padding: `${cssVars.spacing.sm} ${cellX}`,
    borderBottom: `1px solid ${cssVars.colors.border}`,
    color: cssVars.colors.textPrimary,
  };
  const resultCellStyle: CSSProperties = {
    ...tdStyle,
    textAlign: 'center',
    fontWeight: cssVars.fontWeights.bold,
    minWidth: '60px',
  };
  // Match label column style (compact for "Runde" column)
  const matchLabelCellStyle: CSSProperties = {
    fontSize: cssVars.fontSizes.xs,
    fontWeight: cssVars.fontWeights.semibold,
    color: cssVars.colors.accent,
    whiteSpace: 'nowrap',
  };

  // Team cell style (matching GroupStageSchedule)
  const teamCellStyle: CSSProperties = {
    ...tdStyle,
    fontWeight: cssVars.fontWeights.medium,
  };

  // Render table content
  return (
    <table style={tableStyle}>
      <thead>
        <tr>
          {editingSchedule && <th style={{ ...thStyle, width: '30px' }}></th>}
          <th style={{ ...thStyle, width: '1%', whiteSpace: 'nowrap' }}><ShortLabel term="number" /></th>
          {showReferees && <th style={{ ...thStyle, width: '1%', whiteSpace: 'nowrap', textAlign: 'center' }}><ShortLabel term="referee" /></th>}
          <th style={{ ...thStyle, width: '60px' }}>{t('finals.columns.time')}</th>
          <th style={{ ...thStyle, width: '100px' }}>{t('finals.columns.round')}</th>
          <th style={thStyle}>{t('finals.columns.home')}</th>
          <th style={{ ...thStyle, width: '80px', textAlign: 'center' }}>{t('finals.columns.result')}</th>
          <th style={thStyle}>{t('finals.columns.away')}</th>
          {showFields && <th style={{ ...thStyle, width: '60px', textAlign: 'center' }}>{t('finals.columns.field')}</th>}
          {showMenu && <td style={{ ...thStyle, width: '1%' }} />}
        </tr>
      </thead>
      <tbody>
        <PhasePauseTableRow pause={phasePause} withReason={showRestReason}
          columns={columnCount} />
        {sortedMatches.map((match, index) => {
          const status = statusOf(match);
          const isRunning = status === 'running';
          const rowView = matchViewOf(sides, match.id);
          const result = resultFigures(rowView?.score, status);
          const openSide = hasOpenSide(match, sides); // @TM-154: ohne beide Teams keine Eingabe

          return (
            <Fragment key={match.id}>
              <RestPauseTableRow matches={sortedMatches} index={index} pauses={restPauses} withReason={showRestReason}
                columns={columnCount} />
              <FinalSortableRow
                matchId={match.id}
                isRunning={isRunning}
                isFinished={status === 'finished'}
                editingSchedule={editingSchedule}
                canSwap={canSwap}
                onActivate={openMenu}
              >
                {({ attributes, listeners, canDrag, isDragging }) => (
                  <>
                    {editingSchedule && (
                      <td
                        style={{
                          ...tdStyle,
                          textAlign: 'center',
                          width: '30px',
                          cursor: canDrag ? (isDragging ? 'grabbing' : 'grab') : 'default',
                          color: canDrag ? cssVars.colors.accent : cssVars.colors.textMuted,
                          touchAction: 'none',
                        }}
                        {...(canDrag ? { ...attributes, ...listeners } : {})}
                      >
                        {canDrag ? '⋮⋮' : '🔒'}
                      </td>
                    )}
                    <td style={{ ...tdStyle, fontWeight: cssVars.fontWeights.semibold }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: cssVars.spacing.sm }}>
                        {openMenu ? <MatchActionTrigger matchId={match.id} matchNumber={match.matchNumber} onOpen={openMenu}>{match.matchNumber}</MatchActionTrigger> : <span>{match.matchNumber}</span>}
                        {rowView?.badge.kind === 'badge' && <MatchStatusBadge model={rowView.badge} size="row" testId={isRunning ? `final-row-live-${match.id}` : undefined} />}
                        {editingSchedule && <SwapWithButton matchId={match.id} locked={status === 'running' || status === 'finished'} />}
                      </div>
                    </td>
                    {showReferees && (() => {
                      const hasPendingRef = pendingChanges?.refereeAssignments[match.id] !== undefined;
                      const displayedRef = hasPendingRef ? pendingChanges.refereeAssignments[match.id] : match.referee;
                      const isPendingChange = hasPendingRef;
                      const team = refereeTeamOf(displayedRef ?? undefined);
                      return (
                        <td style={{ ...tdStyle, textAlign: 'center', padding: editingSchedule ? cssVars.spacing.xs : cssVars.spacing.sm, backgroundColor: isPendingChange ? cssVars.colors.editorDragActiveBg : undefined }}>
                          {editingSchedule && onRefereeChange ? (
                            <WrapSelect
                              ariaLabel={t('sortable.refereeForMatch', { number: match.matchNumber })}
                              disabled={status === 'running' || status === 'finished'}
                              changed={isPendingChange}
                              value={displayedRef ?? ''}
                              options={[{ value: '', label: '-' }, ...refereeChoiceList]}
                              onChange={(value) => onRefereeChange(match.id, value ? parseInt(value) : null)}
                            />
                          ) : (<span style={{ fontWeight: cssVars.fontWeights.semibold }}>{team ? <RefereeTeam team={team} matchId={match.id} short /> : team === '' ? '-' : displayedRef ?? '-'}</span>)}
                        </td>
                      );
                    })()}
                    <td style={{
                      ...tdStyle,
                      color: isDragging ? cssVars.colors.textMuted : undefined,
                      fontStyle: isDragging ? 'italic' : undefined,
                    }}>
                      {isDragging ? '↕️' : match.time}
                      {!isDragging && <OriginalTimeNote matchId={match.id} />}
                      {!isDragging && !editingSchedule && !showMenu && <MatchMenuSlot matchId={match.id} />}
                    </td>
                    <td style={{ ...tdStyle, ...matchLabelCellStyle }}>{finalMatchLabel(match, sides, t)}<MatchNeuBesetztSlot matchId={match.id} />{matchViewOf(sides, match.id)?.leadDecided && <LeadDecidedNote testId={`match-lead-decided-${match.id}`} />}</td>
                    <td style={{
                      ...teamCellStyle,
                      ...winnerCellStyle(result, 'a'),
                      ...(sideDisplay(match, 'A', sides).pending ? { color: cssVars.colors.textPlaceholder, fontStyle: 'italic' } : {})
                    }} data-teamname>
                      <SlashBreaks text={sideName(match, 'A', sides)} />
                    </td>
                    <td style={resultCellStyle}>
                      <MatchScoreCell
                        matchId={match.id}
                        scoreA={match.scoreA}
                        scoreB={match.scoreB}
                        editable={editable && onScoreChange !== undefined && !openSide && (!isRunning || canEndRunning)}
                        isFinished={status === 'finished'}
                        isRunning={isRunning}
                        result={result}
                        viewStatus={matchViewOf(sides, match.id)?.status}
                        nameA={sideName(match, 'A', sides)}
                        nameB={sideName(match, 'B', sides)}
                        onScoreChange={(scoreA, scoreB) => onScoreChange?.(match.id, scoreA, scoreB)}
                        changeAuthorOf={changeAuthorOf}
                      />
                      <MatchForfeitAction matchId={match.id} viewStatus={rowView?.status} forfeit={openSide ? undefined : inlineForfeit} />
                    </td>
                    <td style={{
                      ...teamCellStyle,
                      ...winnerCellStyle(result, 'b'),
                      ...(sideDisplay(match, 'B', sides).pending ? { color: cssVars.colors.textPlaceholder, fontStyle: 'italic' } : {})
                    }} data-teamname>
                      <SlashBreaks text={sideName(match, 'B', sides)} />
                    </td>
                    {showFields && (() => {
                      const hasPendingField = pendingChanges?.fieldAssignments[match.id] !== undefined;
                      const displayedField = hasPendingField ? pendingChanges.fieldAssignments[match.id] : match.field;
                      const isPendingChange = hasPendingField;
                      return (
                        <td style={{ ...tdStyle, textAlign: 'center', padding: editingSchedule ? cssVars.spacing.xs : cssVars.spacing.sm, backgroundColor: isPendingChange ? cssVars.colors.editorDragActiveBg : undefined }}>
                          {editingSchedule && onFieldChange ? (
                            <WrapSelect
                              ariaLabel={t('sortable.fieldForMatch', { number: match.matchNumber })}
                              disabled={status === 'running' || status === 'finished'}
                              changed={isPendingChange}
                              value={displayedField || 1}
                              options={fieldOptions}
                              onChange={(value) => onFieldChange(match.id, parseInt(value))}
                            />
                          ) : (<span style={{ fontWeight: cssVars.fontWeights.semibold }}>{displayedField || '-'}</span>)}
                        </td>
                      );
                    })()}
                    {showMenu && <td style={{ ...tdStyle, width: '1%', paddingBlock: 0 }}><MatchMenuSlot matchId={match.id} /></td>}
                  </>
                )}
              </FinalSortableRow>
            </Fragment>
          );
        })}
      </tbody>
    </table>
  );
};

/** Sieger fett, Verlierer gedämpft (@OB-064); ohne Entscheidung unverändert. */
function winnerCellStyle(result: ResultFigures | null, side: 'a' | 'b'): CSSProperties {
  if (result?.winner === undefined || result.winner === null) { return {}; }
  return result.winner === side
    ? { fontWeight: cssVars.fontWeights.bold }
    : { color: cssVars.colors.textSecondary };
}
