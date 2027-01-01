/**
 * FinalStageSchedule - Displays playoff/final matches in MeinTurnierplan style
 * Fully responsive with table view for desktop and card view for mobile
 *
 * US-SCHEDULE-EDITOR: Now supports Drag & Drop for match swapping in edit mode
 */

import { CSSProperties, Fragment, useMemo } from 'react';
import type { RestPause } from '../../core/generators/knockoutRestGaps';
import { PhasePauseCard, RestPauseCard } from './RestPauseRow';
import type { PhasePause } from '../../core/generators/finalsPhasePause';
import { useTranslation } from 'react-i18next';
import { FinalDragPreview } from './FinalDragPreview';
import { DndContext, DragOverlay, closestCenter } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { cssVars, mediaQueries } from '../../design-tokens'
import { ScheduledMatch } from '../../core/generators';
import type { SpectatorClock } from '../../core/view';
import { RefereeConfig } from '../../types/tournament';
import type { ScoreCommitResult } from '../ui/molecules';
import { buildSideContext, hasOpenSide, matchViewOf, sideDisplay } from './matchSides';
import { FinalStageTable } from './FinalStageTable';
import type { ScheduleSource } from './scheduleSource';
import { finalMatchLabel } from './finalMatchLabel';
import { FinalStageMobileCard } from './FinalStageMobileCard';
import { MatchForfeitAction, type MatchForfeitActions } from './MatchForfeitAction';
import { cardStatusOf, resultFigures } from './matchResult';
import { SCHEDULE_AUTO_SCROLL, useScheduleDrag } from './useScheduleDrag';
import type { LiveMatch } from '../live-cockpit/types';
import { NO_LIVE_MATCHES } from './noLiveMatches';
import { useRefereeChoices } from './refereeChoices';
import { teamRefereeName } from '../../core/models/refereeDisplay';
import { SwapWithButton } from './SwapWithButton';
import { focusScoreInput } from './actionMenu/focusScoreInput';
import { useMatchActionMenu } from './actionMenu/useMatchActionMenu';
import type { MatchActionRights } from './actionMenu/matchActions';

interface PendingChanges {
  refereeAssignments: Record<string, number | null>;
  fieldAssignments: Record<string, number>;
}

interface FinalStageScheduleProps {
  matches: ScheduledMatch[];
  restPauses?: readonly RestPause[]; // @W4-010: eingeschobene Mindestpausen
  phasePause?: PhasePause; // @W4-026: Pause vor der Finalrunde
  showRestReason?: boolean; // Grund nur für die Turnierleitung
  refereeConfig?: RefereeConfig;
  numberOfFields?: number;
  onRefereeChange?: (matchId: string, refereeNumber: number | null) => void;
  onFieldChange?: (matchId: string, fieldNumber: number) => void;
  onScoreChange?: (matchId: string, scoreA: number, scoreB: number) => ScoreCommitResult;
  editable?: boolean;
  /** Is the schedule currently being edited (edit mode active) */
  editingSchedule?: boolean;
  /** Pending changes during edit mode (not yet saved) */
  pendingChanges?: PendingChanges;
  /** Rechte der Turnierleitung bzw. des Helfers; mit ihnen öffnet der Tipp auf ein Spiel die Aktionsauswahl (@SL-193) */
  actionRights?: MatchActionRights;
  /** „Ergebnis korrigieren“: derselbe Dialog wie im Cockpit (@EK-063) */
  onCorrect?: (matchId: string) => void;
  onNavigateToCockpit?: (matchId: string) => void;
  /** @SL-292: darf die Turnierleitung dieses beendete Spiel wieder öffnen (Regel D)? Ohne Angabe: „Wieder öffnen“ wird nicht angeboten. */
  reopenAllowed?: (matchId: string) => boolean;
  /** Wer ein Spiel zuletzt geändert hat, für den Hinweis „inzwischen geändert“ der Schnelleingabe (@FU-104) */
  changeAuthorOf?: (matchId: string) => Promise<string | null>;
  clockOf?: (matchId: string) => SpectatorClock | null; // Restzeit laufender Spiele (@ZM-162)
  /** US-SCHEDULE-EDITOR: Callback when matches are swapped via DnD */
  onMatchSwap?: (matchId1: string, matchId2: string) => boolean;
  /** Whether to show the section title (default: true) */
  showTitle?: boolean;
  /** Teams, Gruppen, Spiele und die gemeinsame Ansicht (Status, Seiten, Endstand) */
  tournament?: ScheduleSource;
  /** Live-Daten des Spielplans (ein Abonnement in `ScheduleDisplay`): das Protokoll der Aktionsauswahl liest daraus (@FU-080) */
  liveMatches?: ReadonlyMap<string, LiveMatch>;
  /** B-12: „Nicht angetreten“ / „Wertung zurücknehmen“ (nur Turnierleitung); ohne Angabe keine Taste */
  forfeit?: MatchForfeitActions;
  /** @FU-112/@FU-113: laufende Spiele beenden und eintragen darf nur die Turnierleitung; ohne Angabe nicht */
  canEndRunning?: boolean;
  // Note: Permission check is now handled in ScheduleTab
}

export const FinalStageSchedule: React.FC<FinalStageScheduleProps> = ({
  matches,
  restPauses, showRestReason, phasePause,
  refereeConfig,
  numberOfFields = 1,
  onRefereeChange,
  onFieldChange,
  onScoreChange,
  editable = false,
  editingSchedule = false,
  pendingChanges,
  actionRights,
  onCorrect,
  onNavigateToCockpit,
  reopenAllowed,
  changeAuthorOf,
  clockOf,
  onMatchSwap,
  showTitle = true,
  tournament,
  liveMatches = NO_LIVE_MATCHES,
  forfeit,
  canEndRunning = false,
}) => {
  const { t } = useTranslation('tournament');
  // Spielseiten: Namen immer aus der Ansicht (Slots, aktuelle Teams), nie aus gespeichertem Anzeigetext
  const sides = useMemo(() => buildSideContext(tournament, matches), [tournament, matches]);
  // Eine Statusquelle: die Ansicht (läuft ∨ unterbrochen = läuft; ohne Ansicht gilt jedes Spiel als geplant)
  const statusOf = (match: ScheduledMatch) => cardStatusOf(matchViewOf(sides, match.id));
  // Ziehen/Tauschen (@ZP-100): Liste nach Uhrzeit, Tausch über onMatchSwap (Entwurf)
  const { sensors, sortedMatches, activeMatch, handleDragStart, handleDragEnd, handleDragCancel } = useScheduleDrag(matches, onMatchSwap);
  // Schiedsrichter-Auswahl aus einer Quelle (Teams pfeifen: Teamnamen, @W3-011)
  const refereeChoiceList = useRefereeChoices(refereeConfig, tournament?.teams);
  const refereeTeamOf = (number: number | undefined) => teamRefereeName(refereeConfig, tournament?.teams, number); // @W3-055
  // Eine Tippfläche je Spiel: die Aktionsauswahl (@SL-193); „Ergebnis eintragen“ setzt den Fokus auf das Eingabefeld des Spiels
  const menu = useMatchActionMenu({
    rights: actionRights, liveMatches, matches, sides, numberOfFields, refereeChoices: refereeChoiceList, refereeTeamOf,
    onEnterResult: onScoreChange ? focusScoreInput : undefined, onNavigateToCockpit, onCorrect, onRefereeChange, onFieldChange, forfeit, reopenAllowed,
  });
  const openMenu = menu.enabled && !editingSchedule ? menu.open : undefined;
  const inlineForfeit = menu.enabled ? undefined : forfeit; // „Nicht angetreten“ steht dann in der Auswahl

  if (matches.length === 0) {
    return (
      <div style={{
        textAlign: 'center',
        padding: `${cssVars.spacing.xl} ${cssVars.spacing.lg}`,
        color: cssVars.colors.textSecondary,
        fontSize: cssVars.fontSizes.md
      }}>
        {t('finals.noMatches')}
      </div>
    );
  }

  const showReferees = refereeConfig && refereeConfig.mode !== 'none';
  const showFields = numberOfFields > 1;

  const fieldOptions = Array.from({ length: numberOfFields }, (_, i) => ({ value: i + 1, label: String(i + 1) }));

  const table = (
    <FinalStageTable
      sortedMatches={sortedMatches} sides={sides} statusOf={statusOf} showReferees={!!showReferees} showFields={showFields}
      editingSchedule={editingSchedule} editable={editable} canEndRunning={canEndRunning} canSwap={onMatchSwap !== undefined}
      pendingChanges={pendingChanges} refereeChoiceList={refereeChoiceList} refereeTeamOf={refereeTeamOf} fieldOptions={fieldOptions} openMenu={openMenu}
      inlineForfeit={inlineForfeit} onScoreChange={onScoreChange} onRefereeChange={onRefereeChange} onFieldChange={onFieldChange}
      changeAuthorOf={changeAuthorOf} restPauses={restPauses} showRestReason={showRestReason} phasePause={phasePause}
    />
  );

  const containerStyle: CSSProperties = { marginBottom: cssVars.spacing.lg };
  const titleStyle: CSSProperties = {
    fontSize: cssVars.fontSizes.xl,
    fontWeight: cssVars.fontWeights.bold,
    color: cssVars.colors.accent,
    marginBottom: cssVars.spacing.md,
  };

  return (
    <div style={containerStyle} className="final-stage-schedule">
      {showTitle && <h2 style={titleStyle}>{t('finals.title')}</h2>}

      <style>{`
        /* Hide mobile view by default */
        .final-stage-schedule .mobile-view {
          display: none;
        }

        /* Mobile: Show cards, hide table */
        @media (max-width: 768px) {
          .final-stage-schedule .desktop-view {
            display: none !important;
          }
          .final-stage-schedule .mobile-view {
            display: block !important;
          }
        }

        /* Print: Always use table layout */
        @media print {
          .final-stage-schedule {
            break-inside: avoid;
          }
          .final-stage-schedule .mobile-view {
            display: none !important;
          }
          .final-stage-schedule .desktop-view {
            display: block !important;
          }
          .final-stage-schedule table {
            min-width: 100%;
          }
        }
      `}</style>

      {/* Desktop Table View with DnD */}
      <div className="desktop-view" style={{ overflowX: 'auto' }}>
        {editingSchedule && onMatchSwap ? (
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            autoScroll={SCHEDULE_AUTO_SCROLL}
            onDragStart={handleDragStart}
            onDragEnd={handleDragEnd}
            onDragCancel={handleDragCancel}
          >
            <SortableContext
              items={sortedMatches.map(m => m.id)}
              strategy={verticalListSortingStrategy}
            >
              {table}
            </SortableContext>

            {/* Drag Overlay - shows the dragged row as floating card */}
            <DragOverlay dropAnimation={null}>
              {activeMatch && <FinalDragPreview match={activeMatch} sides={sides} />}
            </DragOverlay>
          </DndContext>
        ) : (
          table
        )}
      </div>

      {/* Mobile Card View: Tore je Zeile (@OB-064), Eingabe je Feld (C-FINALRUNDE-MOBIL-EINGABE) */}
      <div className="mobile-view">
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
      </div>

      {menu.element}

      <style>{`
        .final-stage-schedule .mobile-view { display: none; }
        ${mediaQueries.tabletDown} {
          .final-stage-schedule .desktop-view { display: none; }
          .final-stage-schedule .mobile-view { display: block; }
        }
        @media (min-width: 768px) and (max-width: 1024px) {
          .final-stage-schedule table { font-size: 12px; }
          .final-stage-schedule th, .final-stage-schedule td { padding: 8px 6px; }
        }
        @media print {
          .final-stage-schedule { break-inside: avoid; }
          .final-stage-schedule .mobile-view { display: none !important; }
          .final-stage-schedule .desktop-view { display: block !important; }
          .final-stage-schedule table { min-width: 100%; }
        }
      `}</style>
    </div>
  );
};
