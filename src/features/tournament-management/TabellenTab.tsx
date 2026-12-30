/**
 * TabellenTab - Kombinierte Ansicht für Gruppen-Tabellen und Platzierung
 *
 * Merged aus:
 * - TableTab (Gruppen-Tabellen)
 * - RankingTab (Finale Platzierung)
 *
 * Features:
 * - Segment Control zum Umschalten zwischen Ansichten
 * - Gruppen: Aktuelle Gruppenständs
 * - Platzierung: Finale Rangliste mit Playoff-Support
 * - Mobile-optimiert mit expandierbaren Zeilen
 */

import React, { CSSProperties, useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { cssVars } from '../../design-tokens'
import { Card } from '../../components/ui';
import { GroupTables } from '../../components/schedule';
import { useIsMobile } from '../../hooks/useIsMobile';
import { Tournament, Standing } from '../../types/tournament';
import { GeneratedSchedule } from '../../core/generators';
import { hasFinalRound } from '../../utils/calculations';
import { groupKeyOf, standingsGroups } from '../../core/models/standingsGroups';
import { computeFinalStandings } from '../../core/standings/finalStandings';
import { useTieRenderers } from './standings/useTieRenderers';
import { GroupCompletionTop } from './group-completion/GroupCompletionTop';
import { GroupStateDetails, GroupStateMarks } from './group-completion/GroupStateHead';
import { istEineTabelle, medalForRank, type Medal, tabellenAnsichtVorgabe, type TabellenAnsicht } from './tabellenAnsicht';
import { TabellenReiterLeiste } from './TabellenReiterLeiste';
import { PlacementLogicBox } from './ranking/PlacementLogicBox';
import { RankingTables } from './ranking/RankingTables';
import { rankingFromStandings } from './ranking/rankingFromStandings';
import { rankingStandings } from './ranking/rankingStandings';
import { FinalRoundStatusLine } from './ranking/FinalRoundStatusLine';
import { FinalStandingsPanel } from '../tournament-finish/components/FinalStandingsPanel';
import { CrossGroupTieHint } from './standings/CrossGroupTieHint';

export interface TabellenTabProps {
  tournament: Tournament;
  schedule: GeneratedSchedule;
  /** Tabelle je Gruppe hintereinander (Platzziffer `place` aus der Rechnung, Paket TB). */
  currentStandings: Standing[];
  /** Seit @TM-199 ungenutzt (die Rangliste kommt aus dem Endstand); die Aufrufer reichen ihn noch durch. */
  overallStandings?: Standing[];
  /** Gewählte Ansicht (aus der Adresse, `TabellenTabMitAdresse`); ohne Angabe hält der Tab sie selbst. */
  view?: TabellenAnsicht;
  onViewChange?: (view: TabellenAnsicht) => void;
}

export const TabellenTab: React.FC<TabellenTabProps> = ({
  tournament,
  schedule,
  currentStandings,
  view,
  onViewChange,
}) => {
  const { t } = useTranslation('tournament');
  const isMobile = useIsMobile();
  const [localView, setLocalView] = useState<TabellenAnsicht>(tabellenAnsichtVorgabe(tournament));
  // R3-5: nach dem Abschluss gilt nur der gespeicherte Endstand; die errechnete Gesamtplatzierung gibt es dann nicht mehr (@ET-045)
  const finished = tournament.lifecycleStatus === 'finished';
  const chosenView = view ?? localView;
  const viewMode: TabellenAnsicht = finished && chosenView === 'ranking' ? 'final' : chosenView;
  const setViewMode = (next: TabellenAnsicht) => { (onViewChange ?? setLocalView)(next); };
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [expandedRows, setExpandedRows] = useState<Set<string>>(new Set());

  const tieUi = useTieRenderers(tournament); // Paket TB-B: Hinweis und Marke bei Gleichstand (nur App-Ansicht)
  const singleTable = istEineTabelle(tournament); // Turniermodus „Jeder gegen jeden“, nicht die Gruppe der Teams (Review N1)
  const hasGroups = !singleTable;
  const hasPlayoffs = hasFinalRound(tournament); // Nachzug F1 A-36b: aus dem Turniermodell, nicht finals.enabled

  const containerStyle: CSSProperties = {
    maxWidth: '1400px',
    margin: '0 auto',
    padding: isMobile ? '12px' : '24px',
  };

  // ============================================================================
  // GROUPS VIEW (from TableTab)
  // ============================================================================

  const renderGroupsView = () => {
    return (
      <GroupTables
        standings={currentStandings}
        teams={schedule.teams}
        tournament={tournament}
        tieDisplay="app"
        renderTieHint={tieUi.hint}
        renderTieMarker={tieUi.marker}
        renderGroupState={(groupId) => ({ marks: <GroupStateMarks groupId={groupId} />, below: <GroupStateDetails groupId={groupId} /> })}
      />
    );
  };

  // ============================================================================
  // RANKING VIEW (from RankingTab)
  // ============================================================================

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      void document.documentElement.requestFullscreen();
      setIsFullscreen(true);
    } else {
      void document.exitFullscreen();
      setIsFullscreen(false);
    }
  };

  const toggleRowExpansion = (teamId: string) => {
    const newExpanded = new Set(expandedRows);
    if (newExpanded.has(teamId)) {
      newExpanded.delete(teamId);
    } else {
      newExpanded.add(teamId);
    }
    setExpandedRows(newExpanded);
  };

  // Dieselben Plätze wie im Endstand (@TM-199, @ET-061); entfernte Teams fehlen dort schon (@ET-058)
  const endstand = useMemo(() => computeFinalStandings(tournament).ranking, [tournament]);
  const finalRanking = rankingFromStandings(endstand, tournament.teams);

  // @ET-083: mit Finalrunde die Zahlen aus allen Spielen, sonst die der Gruppentabelle
  const getStanding = useMemo(() => rankingStandings(tournament, currentStandings, hasPlayoffs), [tournament, currentStandings, hasPlayoffs]);

  // Styles for ranking view
  const titleStyle: CSSProperties = {
    fontSize: isMobile ? cssVars.fontSizes.xl : cssVars.fontSizes.xxl,
    fontWeight: cssVars.fontWeights.bold,
    color: cssVars.colors.textPrimary,
    marginBottom: cssVars.spacing.lg,
    textAlign: 'center',
  };

  // @W2A-076: Solange der Platz als „Gleichstand – Entscheidung nötig“ / „Strafstoßschießen nötig“ offen ist, gibt es keine Medaille
  const medalOf = (placement: { rank: number; team: { id: string; group?: string }; decidedBy: string }): Medal =>
    placement.decidedBy === 'groupStage' && tieUi.isOpen(placement.team.id, hasGroups ? groupKeyOf(placement.team.group) : '') ? 'none' : medalForRank(placement.rank);

  const renderRankingView = () => {
    return (
      <div style={{ padding: isMobile ? cssVars.spacing.md : cssVars.spacing.lg }}>
        {/* Gleichstand bei Jeder gegen jeden (eine Tabelle ohne Gruppen), Paket TB-B: ganz oben, die Taste bleibt ohne Scrollen erreichbar */}
        {!hasGroups && (
          <div style={{ marginBottom: cssVars.spacing.md }} data-testid="group-head-all">
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: `${cssVars.spacing.xs} ${cssVars.spacing.sm}`, marginBottom: cssVars.spacing.sm }}>
              <GroupStateMarks groupId="" />
            </div>
            <GroupStateDetails groupId="" />
          </div>
        )}
        {!hasGroups && tieUi.hint('')}
        <h2 style={titleStyle}>{t('ranking.title')}</h2>

        <PlacementLogicBox
          criteria={tournament.placementLogic}
          hasPlayoffs={hasPlayoffs}
          acrossGroups={!hasPlayoffs && hasGroups && standingsGroups(tournament.teams).length > 1}
          isMobile={isMobile}
        />

        {hasPlayoffs && <FinalRoundStatusLine matches={tournament.matches} isMobile={isMobile} />}

        <RankingTables
          finalRanking={finalRanking}
          getStanding={getStanding}
          tournament={tournament}
          hasGroups={hasGroups}
          hasPlayoffs={hasPlayoffs}
          isMobile={isMobile}
          medalOf={medalOf}
          tieMarker={(teamId) => tieUi.marker(teamId, '')}
          expandedRows={expandedRows}
          onToggleRow={toggleRowExpansion}
        />

        {finalRanking.length === 0 && (
          <div style={{
            textAlign: 'center',
            padding: isMobile ? cssVars.spacing.lg : cssVars.spacing.xxl,
            color: cssVars.colors.textSecondary,
            fontSize: isMobile ? cssVars.fontSizes.md : cssVars.fontSizes.lg,
          }}>
            {t('ranking.noResults')}
            <br />
            {t('ranking.noResultsInfo')}
          </div>
        )}
      </div>
    );
  };

  // ============================================================================
  // RENDER
  // ============================================================================

  return (
    <div style={containerStyle}>
      {/* Handy: schmales Polster der Karte (statt xl), damit der Tabelle Breite für Name, Sp., Diff., Pkt. und Taste bleibt (@ZM-205) */}
      <Card style={isMobile ? { padding: cssVars.spacing.sm } : undefined}>
        {/* GA4 A-13c: Zustand der Phasen und Vorschlag „Gruppe abschließen“ (nur Turnierleitung), nicht im Verwaltungskopf */}
        <GroupCompletionTop />
        {/* Reiter samt Taste „Vollbild“ in einer Leiste (@OB-092) */}
        <TabellenReiterLeiste
          viewMode={viewMode}
          onSelect={setViewMode}
          singleTable={singleTable}
          finished={finished}
          isMobile={isMobile}
          isFullscreen={isFullscreen}
          onToggleFullscreen={toggleFullscreen}
        />

        {/* View Content */}
        {viewMode === 'groups' && renderGroupsView()}
        {viewMode === 'ranking' && renderRankingView()}
        {viewMode === 'final' && (
          <>
            {/* A5-2: freiwillige Entscheidung um Platz 1, vor dem Abschluss */}
            <CrossGroupTieHint tournament={tournament} />
            <FinalStandingsPanel tournament={tournament} schedule={schedule} standings={currentStandings} />
          </>
        )}
      </Card>
    </div>
  );
};
