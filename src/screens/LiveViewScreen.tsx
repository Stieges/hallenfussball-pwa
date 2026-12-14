/**
 * LiveViewScreen - Public View via Share-Code
 *
 * URL: /live/:shareCode
 *
 * Features:
 * - Fetches tournament from Supabase using share code
 * - Read-only view for spectators
 * - Respects privacy settings (hideScoresForPublic, hideRankingsForPublic)
 * - "Mein Team" selection (stored in localStorage)
 * - Offline support via service worker caching
 *
 * @see docs/concepts/PUBLIC-PAGE-KONZEPT-v4-FINAL.md
 */

import { useTranslation, I18nextProvider } from 'react-i18next';
import { ANZEIGE_SPRACHE, anzeigeI18n } from '../i18n/anzeigeSprache';
import { cssVars } from '../design-tokens';
import { ScheduleDisplay } from '../components/ScheduleDisplay';
import { Card } from '../components/ui/Card';
import { PublicBottomNav } from '../components/ui/PublicBottomNav';
import { NowSourceContext } from '../components/schedule/useTickingNow';
import { usePublicTournament } from '../features/public-view/usePublicTournament';
import { usePublicView } from '../features/public-view/usePublicView';
import { usePublicFinalStandings } from '../features/public-view/usePublicFinalStandings';
import { usePublicViewFilters } from '../features/public-view/usePublicViewFilters';
import { usePublicViewCount } from '../features/public-view/usePublicViewCount';
import { usePullToRefresh, getRefreshIndicatorStyle, getRefreshSpinnerStyle, PULL_THRESHOLD } from '../features/public-view/usePullToRefresh';
import { publicPageContainerStyle, publicPageContentStyle } from '../features/public-view/publicPageStyles';
import { PublicLoadingView, PublicNotFoundView, PublicErrorView } from '../features/public-view/components/PublicStatusViews';
import {
  publicSchedule,
  publicMatches,
  visibleStandings,
  standingsTabAvailable,
  effectiveNavTab,
} from '../features/public-view/publicScheduleFilters';
import { useTheme } from '../hooks/useTheme';
import { TableSortProvider } from '../hooks/TableSortProvider';
import { PublicStandingsTab } from '../features/public-view/components/PublicStandingsTab';
import { PublicInfoTab } from '../features/public-view/components/PublicInfoTab';
import { PublicConnectionHint } from '../features/public-view/components/PublicConnectionHint';
import { showsFinalStandings, showsKidsEnded } from '../features/public-view/showsFinalStandings';
import { PublicFinalStandingsBlock } from '../features/public-view/components/PublicFinalStandings';
import { PublicPdfRow } from '../features/public-view/components/PublicPdfRow';
import { PublicPageHeader } from '../features/public-view/components/PublicPageHeader';
import { PublicWegBlock } from '../features/public-view/components/PublicWegBlock';
import { PublicCurrentBlock } from '../features/public-view/components/PublicCurrentBlock';

export interface LiveViewScreenProps {
  shareCode: string;
}

const LiveViewScreenContent: React.FC<LiveViewScreenProps> = ({ shareCode }) => {
  const { t } = useTranslation('publicView');
  const { tournament, schedule, standings: currentStandings, loadingState, errorMessage, refresh, connectionHint, fetchedAtMs, nowMs, recoveredOutage } =
    usePublicTournament(shareCode);

  // Theme hook
  const { theme, setTheme, resolvedTheme } = useTheme();

  // Pull-to-refresh (B-13d1)
  const { containerRef, isRefreshing, pullDistance, handlers: pullHandlers } = usePullToRefresh(refresh);

  // URL-Zustand, Filter, Tab und „Mein Team“ (Hook, B-13c)
  const {
    filters,
    activeTab,
    showTeamSelector,
    setShowTeamSelector,
    handleGroupChange,
    handlePhaseChange,
    handleStatusChange,
    handleTabChange,
    handleShowOnlyMyTeamChange,
    handleResetHiddenFilters,
    selectMyTeam,
  } = usePublicViewFilters(shareCode);

  // Zählt sich selbst (intern, @RZ-024..028): erst nach erfolgreichem Laden, eigener Aufruf, Fehler bleiben still
  usePublicViewCount(shareCode, loadingState === 'success', { outage: recoveredOutage });


  // Die gemeinsame Ansicht der Zuschauer (A-36c): Status, Seitentexte, Endstand und Sichtbarkeit nur von hier
  // Der gespeicherte Endstand (R3-6): im Takt erst nach dem Abschluss (Z20), ohne Neuladen
  const finalStandings = usePublicFinalStandings(shareCode, tournament !== null, tournament?.lifecycleStatus === 'finished');
  const view = usePublicView(tournament, schedule, fetchedAtMs, finalStandings);

  // Zustandsansichten (B-13d1)
  if (loadingState === 'loading') {
    return <PublicLoadingView shareCode={shareCode} />;
  }
  if (loadingState === 'not-found') {
    return <PublicNotFoundView />;
  }
  if (loadingState === 'error') {
    return <PublicErrorView errorMessage={errorMessage} onRetry={refresh} />;
  }

  // Success - show tournament
  if (!tournament || !schedule || !view) {
    return null;
  }

  // Tabellen-Tab nur, wenn Stände sichtbar sein dürfen; Direktaufruf fällt auf den Spielplan zurück (W2A-031)
  const tab = effectiveNavTab(activeTab, view.rules);
  const filteredSchedule = publicSchedule(schedule, view, filters);
  const filteredStandings = visibleStandings(view.rules, currentStandings);
  const finalShown = showsFinalStandings(view, finalStandings);
  const ended = finalShown || showsKidsEnded(tournament, view);
  const currentMatches = publicMatches(tournament, view.rules);
  const pdfRow = <PublicPdfRow tournament={tournament} schedule={schedule} standings={currentStandings} view={view} finalStandings={finalStandings} />;

  return (
    <TableSortProvider>
      <NowSourceContext.Provider value={nowMs}>
      <div
        ref={containerRef}
        style={{ ...publicPageContainerStyle, position: 'relative', overflowY: 'auto' }}
        onTouchStart={pullHandlers.onTouchStart}
        onTouchMove={pullHandlers.onTouchMove}
        onTouchEnd={pullHandlers.onTouchEnd}
      >
        {/* Pull-to-refresh indicator */}
        <div style={getRefreshIndicatorStyle(pullDistance, isRefreshing)}>
          <div style={getRefreshSpinnerStyle(pullDistance, isRefreshing)} />
          {pullDistance >= PULL_THRESHOLD && !isRefreshing && (
            <span style={{
              marginLeft: cssVars.spacing.sm,
              fontSize: cssVars.fontSizes.sm,
              color: cssVars.colors.textMuted,
            }}>
              {t('liveView.pullRelease')}
            </span>
          )}
        </div>

        <div style={{ ...publicPageContentStyle, transform: `translateY(${pullDistance}px)`, transition: pullDistance > 0 ? 'none' : 'transform 0.3s ease' }}>
          <PublicPageHeader tournament={tournament} matches={view.matches} shareCode={shareCode} ended={ended} showScoring={view.rules.tables} />

          {/* Ohne Netz bleibt der letzte Stand stehen, mit Hinweis (B-15, @ZM-032) */}
          {connectionHint !== null && (
            <div style={{ marginBottom: cssVars.spacing.md }}>
              <PublicConnectionHint hint={connectionHint} />
            </div>
          )}

          {/* Kopfblock (@ZM-141): läuft gerade / als Nächstes / zuletzt beendet, ohne Scrollen sichtbar; nach dem Abschluss steht der Endstand */}
          {tab === 'schedule' && !ended && (
            <PublicCurrentBlock view={view} schedule={schedule} tournament={tournament} currentMatches={currentMatches} locale={ANZEIGE_SPRACHE} />
          )}

          {/* Endstand oben (R3-6), Spielplan darunter wie heute */}
          {tab === 'schedule' && (
            <PublicFinalStandingsBlock tournament={tournament} view={view} finalStandings={finalStandings} />
          )}
          {/* „Als PDF“ (@BM-057, @BM-041): mit Endstand direkt darunter, sonst unter dem Spielplan */}
          {tab !== 'settings' && finalShown && pdfRow}

          {/* Der Weg zum Spielplan: Mein Team, Filterzeile, eingeklappte Teilnehmer (@ZM-196) */}
          {tab === 'schedule' && (
            <PublicWegBlock
              tournament={tournament}
              view={view}
              standings={currentStandings}
              filters={filters}
              showTeamSelector={showTeamSelector}
              onShowTeamSelector={setShowTeamSelector}
              onSelectTeam={selectMyTeam}
              onGroupChange={handleGroupChange}
              onPhaseChange={handlePhaseChange}
              onStatusChange={handleStatusChange}
              onResetHidden={handleResetHiddenFilters}
              onOnlyMineChange={handleShowOnlyMyTeamChange}
            />
          )}

          {/* Tab Content */}
          {tab === 'schedule' && (
            <>
              {/* Schedule Display */}
              <Card style={{ padding: cssVars.spacing.sm }}>
                <ScheduleDisplay
                  schedule={filteredSchedule}
                  view={view}
                  locale={ANZEIGE_SPRACHE}
                  currentStandings={filteredStandings}
                  showGroupTables={standingsTabAvailable(view.rules) && view.rules.tables}
                  participantStandings={view.rules.results ? undefined : schedule.initialStandings}
                  currentMatches={currentMatches}
                  tournamentTeams={tournament.teams}
                  showTournamentHeader={false}
                  showParticipants={false}
                  compact
                  editable={false}
                />
              </Card>
              {!finalShown && pdfRow}
            </>
          )}

          {/* Nach dem Abschluss steht im Reiter „Tabellen“ der gespeicherte Endstand, nie eine zweite, live gerechnete Platzierung (@ET-044) */}
          {tab === 'standings' && (showsFinalStandings(view, finalStandings)
            ? <PublicFinalStandingsBlock tournament={tournament} view={view} finalStandings={finalStandings} scheduleTitle={false} />
            : <PublicStandingsTab tournament={tournament} standings={currentStandings} />)}

          {tab === 'settings' && (
            <PublicInfoTab
              tournament={tournament}
              theme={theme}
              setTheme={setTheme}
              resolvedTheme={resolvedTheme}
            />
          )}

          {/* Footer */}
          <div
            style={{
              marginTop: cssVars.spacing.xxl,
              textAlign: 'center',
              color: cssVars.colors.textMuted,
              fontSize: cssVars.fontSizes.xs,
            }}
          >
            <p>{t('liveView.footer')}</p>
          </div>
        </div>

        {/* Bottom Navigation */}
        <PublicBottomNav
          activeTab={tab}
          onTabChange={handleTabChange}
          hiddenTabs={standingsTabAvailable(view.rules) ? [] : ['standings']}
        />
      </div>
      </NowSourceContext.Provider>
    </TableSortProvider>
  );
};

/** Zuschauer-Seite mit fester Anzeigesprache (B-41, src/i18n/anzeigeSprache.ts): eigene Instanz, globale Sprache bleibt unberührt. */
export const LiveViewScreen: React.FC<LiveViewScreenProps> = (props) => (
  <div lang={ANZEIGE_SPRACHE} style={{ display: 'contents' }}>
    <I18nextProvider i18n={anzeigeI18n()}>
      <LiveViewScreenContent {...props} />
    </I18nextProvider>
  </div>
);
