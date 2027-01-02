/**
 * FinalStageMobileList: die Finalrunde am Handy und Tablet hochkant – je Spiel eine `FinalStageMobileCard`, dazwischen die
 * Pausen-Karten. Übersetzt Spiel und Ansicht in die Eingaben der Karte.
 */
import { Fragment } from 'react';
import { useTranslation } from 'react-i18next';
import type { SpectatorClock } from '../../core/view';
import { PhasePauseCard, RestPauseCard } from './RestPauseRow';
import { hasOpenSide, matchViewOf, sideDisplay } from './matchSides';
import { finalMatchLabel } from './finalMatchLabel';
import { FinalStageMobileCard } from './FinalStageMobileCard';
import type { FinalStageTableProps } from './FinalStageTable';
import { MatchForfeitAction } from './MatchForfeitAction';
import { resultFigures } from './matchResult';
import { SwapWithButton } from './SwapWithButton';

export type FinalStageMobileListProps = FinalStageTableProps & {
  clockOf?: (matchId: string) => SpectatorClock | null;
};

export function FinalStageMobileList({
  sortedMatches, sides, statusOf, showReferees, showFields, editingSchedule, editable, canEndRunning, pendingChanges,
  refereeChoiceList, refereeTeamOf, fieldOptions, openMenu, inlineForfeit, onScoreChange, onRefereeChange, onFieldChange, changeAuthorOf, clockOf, restPauses, showRestReason, phasePause,
}: FinalStageMobileListProps) {
  const { t } = useTranslation('tournament');
  return (
    <>
      <PhasePauseCard pause={phasePause} withReason={showRestReason} />
      {sortedMatches.map((match, index) => {
        const status = statusOf(match);
        const isFinished = status === 'finished';
        const matchView = matchViewOf(sides, match.id);
        const home = sideDisplay(match, 'A', sides);
        const away = sideDisplay(match, 'B', sides);
        const hasPendingRef = pendingChanges?.refereeAssignments[match.id] !== undefined;
        const hasPendingField = pendingChanges?.fieldAssignments[match.id] !== undefined;

        return (
          <Fragment key={match.id}>
            <RestPauseCard matches={sortedMatches} index={index} pauses={restPauses} withReason={showRestReason} />
            <FinalStageMobileCard
              match={match}
              label={finalMatchLabel(match, sides, t)}
              homeName={home.name}
              awayName={away.name}
              homePending={home.pending}
              awayPending={away.pending}
              result={resultFigures(matchView?.score, status)}
              isRunning={status === 'running'}
              badge={matchView?.badge}
              clock={clockOf?.(match.id) ?? null}
              viewStatus={matchView?.status}
              leadDecided={matchView?.leadDecided}
              isFinished={isFinished}
              canEditScore={editable && onScoreChange !== undefined && !isFinished && !hasOpenSide(match, sides) && (status !== 'running' || canEndRunning)}
              onScoreChange={onScoreChange}
              onOpenActions={openMenu}
              changeAuthorOf={changeAuthorOf}
              showReferees={!!showReferees}
              showFields={showFields}
              editingSchedule={editingSchedule}
              displayedRef={hasPendingRef ? pendingChanges.refereeAssignments[match.id] : match.referee}
              displayedField={hasPendingField ? pendingChanges.fieldAssignments[match.id] : match.field}
              hasPendingRef={hasPendingRef}
              hasPendingField={hasPendingField}
              refereeOptions={refereeChoiceList}
              refereeTeam={refereeTeamOf((hasPendingRef ? pendingChanges.refereeAssignments[match.id] : match.referee) ?? undefined)}
              fieldOptions={fieldOptions}
              onRefereeChange={onRefereeChange}
              onFieldChange={onFieldChange}
              kasten={sides.view?.rules.results === true && matchView !== undefined && ((status === 'running' && sides.view.rules.liveScore) || isFinished) ? matchView.boxes : undefined}
              extraAction={<>
                <MatchForfeitAction matchId={match.id} viewStatus={matchView?.status} forfeit={hasOpenSide(match, sides) ? undefined : inlineForfeit} />
                {editingSchedule && <SwapWithButton matchId={match.id} locked={status === 'running' || isFinished} />}
              </>}
            />
          </Fragment>
        );
      })}
    </>
  );
}
