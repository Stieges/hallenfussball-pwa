/**
 * ReplanPanel – Vorschau einer Neuplanung (@W5-005, @W5-007, @W5-008, @W5-009).
 *
 * Zeigt Endzeit, Zahl neuer und entfallender Spiele (Record user_ux Z. 227),
 * Hinweise zu behaltenen Spielen, bei @W5-008 Grund UND Lösungsvorschlag.
 * Bestätigen ist bei `impossible` und `refused` gesperrt; Abbrechen ändert
 * nichts (@W5-007).
 */
import { toLooseTranslate } from '../../../i18n/looseTranslate';
import { CSSProperties, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import type { Match, Team } from '../../../types/tournament';
import { sideLabel } from '../utils/matchSides';
import { transitionalTeamRef } from '../../../core/models/matchSlot';
import type { ReplanPreviewResult } from '../utils/replan';
import { formatReplanTime } from '../utils/replan';
import { Dialog } from '../../../components/dialogs/Dialog';
import { Button } from '../../../components/ui';
import { HandRefereeHint } from './HandRefereeHint';
import { handGameName, matchGameName } from '../utils/handGameNames';
import { RefereePlanHints } from './RefereePlanHints';
import { HostSummaryLines } from './HostSummaryLines';
import { hostSummary, type HostSummaryInput } from '../utils/hostOpeningSummary';
import { cssVars } from '../../../design-tokens';
import { finalsErrorText } from '../utils/finalsErrorText';
import { groupAssignmentErrorText } from '../utils/groupAssignmentText';

export interface ReplanPanelProps {
  isOpen: boolean;
  preview: ReplanPreviewResult;
  previousMatches: Match[];
  teams: Team[];
  /** Markierungen und Eröffnung des geänderten Turniers (@W4-034, @W4-049): das Fenster nennt sie vor dem Bestätigen. */
  hostInput?: HostSummaryInput;
  onConfirm: () => void;
  onCancel: () => void;
}

/** G3/E3: Paarungsschlüssel wie replan.ts – Paarung und Phase, nicht die ID. */
const pairingKey = (
  teamA: string,
  teamB: string,
  phase: string
): string => [teamA, teamB].sort().join(':') + ':' + phase;



const boxStyle: CSSProperties = {
  padding: cssVars.spacing.md,
  borderRadius: cssVars.borderRadius.md,
  border: `1px solid ${cssVars.colors.border}`,
  marginBottom: cssVars.spacing.md,
};

const hintStyle: CSSProperties = {
  fontSize: cssVars.fontSizes.sm,
  color: cssVars.colors.textSecondary,
  lineHeight: 1.6,
};

export const ReplanPanel: React.FC<ReplanPanelProps> = ({
  isOpen,
  preview,
  previousMatches,
  teams,
  hostInput,
  onConfirm,
  onCancel,
}) => {
  const { t, i18n } = useTranslation('wizard');
  // @OB-014: Startfokus auf „Abbrechen", Enter löst in der Neuplanungs-Rückfrage nichts aus.
  const cancelButtonRef = useRef<HTMLButtonElement>(null);
  // E3: nach Paarung und Phase zählen – der Generator vergibt neue IDs.
  const previousKeys = new Set(
    previousMatches.map((m) =>
      pairingKey(transitionalTeamRef(m.slotA), transitionalTeamRef(m.slotB), m.phase ?? (m.isFinal ? 'final' : 'groupStage'))
    )
  );
  const generatedKeys = new Set(
    preview.status === 'preview'
      ? preview.schedule.allMatches.map((g) =>
          pairingKey(transitionalTeamRef(g.slotA), transitionalTeamRef(g.slotB), g.phase)
        )
      : []
  );

  const newCount =
    preview.status === 'preview'
      ? preview.schedule.allMatches.filter(
          (g) =>
            !previousKeys.has(pairingKey(transitionalTeamRef(g.slotA), transitionalTeamRef(g.slotB), g.phase))
        ).length
      : 0;
  const droppedCount =
    preview.status === 'preview'
      ? previousMatches.filter(
          (m) =>
            !generatedKeys.has(
              pairingKey(transitionalTeamRef(m.slotA), transitionalTeamRef(m.slotB), m.phase ?? (m.isFinal ? 'final' : 'groupStage'))
            )
        ).length
      : 0;
  const host = preview.status === 'preview' && hostInput ? hostSummary(hostInput, preview.schedule) : undefined;
  const blocked = preview.status !== 'preview';
  // Bei unpassender Einteilung ist der Grund selbst der Text (`replan.reasonGroupAssignment` = „{{reason}}“).
  const groupReason = preview.status === 'impossible' ? groupAssignmentErrorText(preview.error, t) : null;
  const pairingOf = (matchId: string): string => {
    const match =
      preview.status === 'preview'
        ? preview.keptMatches.find((k) => k.id === matchId)
        : undefined;
    return match
      ? `${sideLabel(match, 'A', teams, previousMatches)} – ${sideLabel(match, 'B', teams, previousMatches)}`
      : matchId;
  };

  return (
    <Dialog
      isOpen={isOpen}
      onClose={onCancel}
      title={t('replan.title')}
      closeOnBackdropClick={false}
      initialFocusRef={cancelButtonRef}
      suppressEnter
    >
      <div data-testid="replan-panel">
        {preview.status === 'preview' && (
          <>
            <HandRefereeHint
              count={preview.schedule.staleHandReferees ?? 0}
              games={preview.schedule.staleHandGames?.map((game) => handGameName(game, teams))}
            />
            {/* @W3-049: beim Neuplanen entfallende Wahlen nur melden, nicht übertragen */}
            <HandRefereeHint
              lost
              refereesOff={(preview.schedule.refereeConfig?.mode ?? 'none') === 'none'}
              count={preview.lostRefereeMatches?.length ?? 0}
              games={preview.lostRefereeMatches?.map((m) => matchGameName(m, teams))}
            />
            {/* @W3-046: gezählt am Stand, der bestätigt wird – behaltene Spiele behalten ihren Schiedsrichter */}
            {preview.refereePlan && (
              <RefereePlanHints
                config={preview.schedule.refereeConfig}
                teams={preview.refereePlan.teams}
                matches={preview.refereePlan.matches}
                chosenWithout={preview.schedule.noRefereeByHand}
              />
            )}
            <div style={boxStyle} data-testid="replan-end-time">
              <strong>{t('replan.endTime')}:</strong> {formatReplanTime(preview.endTime, i18n.language)}
            </div>
            <div
              style={boxStyle}
              data-testid="replan-counts"
              data-new-count={newCount}
              data-dropped-count={droppedCount}
            >
              <div>{t('replan.newMatches', { count: newCount })}</div>
              <div>{t('replan.removedMatches', { count: droppedCount })}</div>
            </div>
            {host && (
              <div style={boxStyle} data-testid="replan-host">
                <strong>{t('step5.host.label')}:</strong>
                <HostSummaryLines summary={host} />
              </div>
            )}
            {preview.keptNotices.length > 0 && (
              <div style={boxStyle} data-testid="replan-kept-notices">
                <p style={hintStyle}>{t('replan.keptHint')}</p>
                <ul>
                  {preview.keptNotices.map((notice) => (
                    <li key={notice.matchId} style={hintStyle}>
                      {pairingOf(notice.matchId)}: {t('replan.keptMatch')}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {preview.conflictMatchIds.length > 0 && (
              <div style={boxStyle} data-testid="replan-conflicts">
                <ul>
                  {preview.conflictMatchIds.map((matchId) => (
                    <li key={matchId} style={hintStyle}>
                      {pairingOf(matchId)}: {t('replan.conflict')}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
        {preview.status !== 'preview' && (
          <div style={boxStyle} data-testid="replan-blocked">
            <p style={hintStyle} data-testid="replan-reason">
              <strong>{t('replan.reason')}:</strong>{' '}
              {toLooseTranslate(t)(preview.reasonKey, { reason: groupReason ?? '', ...('reasonCount' in preview && preview.reasonCount !== undefined ? { count: preview.reasonCount } : {}) })}
              {'detail' in preview && preview.detail ? ` (${preview.detail})` : ''}
              {'error' in preview && preview.error !== undefined ? ` ${finalsErrorText(preview.error, t) ?? ''}` : ''}
            </p>
            {'suggestionKey' in preview && (
              <p style={hintStyle} data-testid="replan-suggestion">
                <strong>{t('replan.suggestion')}:</strong> {t(preview.suggestionKey)}
              </p>
            )}
            <p style={hintStyle} data-testid="replan-not-confirmable">
              {t('replan.notConfirmable')}
            </p>
          </div>
        )}
        <div style={{ display: 'flex', gap: cssVars.spacing.md, justifyContent: 'flex-end' }}>
          <Button
            ref={cancelButtonRef}
            variant="secondary"
            onClick={onCancel}
            data-testid="replan-cancel"
          >
            {t('replan.cancel')}
          </Button>
          <Button
            variant="primary"
            onClick={onConfirm}
            disabled={blocked}
            data-testid="replan-confirm"
          >
            {t('replan.confirm')}
          </Button>
        </div>
      </div>
    </Dialog>
  );
};
