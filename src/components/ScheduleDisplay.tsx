/**
 * ScheduleDisplay - Modern modular tournament schedule display
 *
 * Uses new component structure matching MeinTurnierplan style:
 * - TournamentHeader: Tournament metadata
 * - ParticipantsAndGroups: Team listings by group
 * - GroupStageSchedule: Vorrunde matches
 * - FinalStageSchedule: Playoff/Final matches
 * - GroupTables: Group standings tables
 */

import type { ScoreCommitResult } from './ui/molecules';
import { CSSProperties, useMemo } from 'react';
import { cssVars } from '../design-tokens'
import { TableSortProvider } from '../hooks/TableSortProvider';
import { GeneratedSchedule } from '../core/generators';
import { effectiveFieldCount, type TournamentView, type ViewLocale } from '../core/view';
import { Standing, Match, Team } from '../types/tournament';
import type { ScheduleSource } from './schedule/scheduleSource';
import { useReopenAllowed } from './schedule/actionMenu/useReopenAllowed';
import { useLiveMatches } from '../hooks/useLiveMatches';
import { useElapsedSeconds } from './schedule/useTickingNow';
import { ViewTimeNotes } from './schedule/ViewTimeNotes';
import type { MatchForfeitActions } from './schedule/MatchForfeitAction';
import type { MatchActionRights } from './schedule/actionMenu/matchActions';
import { useSpectatorClocks } from './schedule/useSpectatorClocks';
import { ScheduleListHead } from './schedule/ScheduleListHead';
import { ScheduleDisplayStyles } from './ScheduleDisplayStyles';
import { PublicParticipants } from '../features/public-view/components/PublicParticipants';
import {
  TournamentHeader,
  ParticipantsAndGroups,
  GroupStageSchedule,
  FinalStageSchedule,
  GroupTables,
  TournamentFooter,
  ContactInfo,
} from './schedule';

// Pending changes during edit mode
interface PendingChanges {
  refereeAssignments: Record<string, number | null>;
  fieldAssignments: Record<string, number>;
}

interface ScheduleDisplayProps {
  schedule: GeneratedSchedule;
  /** Optional: Aktualisierte Standings (nach Ergebnissen) */
  currentStandings?: Standing[];
  /** Optional, Vorgabe true: Gruppentabellen anzeigen. false blendet sie komplett aus (Zuschauer im Kindermodus). */
  showGroupTables?: boolean;
  /** Optional: Quelle für die Teilnehmerliste; Vorgabe ist currentStandings bzw. initialStandings. */
  participantStandings?: Standing[];
  /** Die gemeinsame Ansicht (A-36c): Status, Seitentexte, Endstand; ohne sie gilt jedes Spiel als geplant. */
  view?: TournamentView;
  locale?: ViewLocale;
  elapsedSeconds?: (matchId: string) => number | undefined; // gespielte Sekunden; sonst aus `currentMatches`
  /** Optional: Current matches with live scores (overrides schedule scores) */
  currentMatches?: Match[];
  /**
   * Turnierkarte (Titel, Datum, Info-Box) über dem Spielplan, Vorgabe true. Die Zuschauer-Seite blendet sie aus: Titel und Datum
   * stehen dort schon im Seitenkopf (@ZM-141, Paket Z2 – ein Turnier-Kopf, nicht zwei).
   */
  showTournamentHeader?: boolean;
  /**
   * Teilnehmer-Block mit den Teamlisten je Gruppe über dem Spielplan, Vorgabe true. Die Zuschauer-Seite blendet ihn aus und zeigt
   * die Teilnehmer eingeklappt über dem Spielplan (@ZM-196, `PublicParticipants`).
   */
  showParticipants?: boolean;
  /**
   * Teilnehmer eingeklappt als „Teilnehmer (6)“ statt der Teamlisten je Gruppe (Turnierleitung, @ZP-113: der Spielplan rückt nach oben); Vorgabe false.
   * Gilt nur mit `showParticipants`.
   */
  participantsCollapsed?: boolean;
  /** Listenkopf „Spiele · Beginn … · Ende etwa …“ über den Spielen (Turnierleitung, @ZP-113); Vorgabe false */
  showListHead?: boolean;
  /** Engerer Innenabstand (Zuschauer-Seite am Handy, @ZM-196: der Spielplan rückt näher an den Kopf); Vorgabe false. */
  compact?: boolean;
  /** Zeige QR-Code für Live-Tracking */
  showQRCode?: boolean;
  /** QR-Code URL */
  qrCodeUrl?: string;
  /** Logo URL */
  logoUrl?: string;
  /** Kontaktinformationen (aus User-Profil) */
  contactInfo?: ContactInfo;
  /** Allow editing referees */
  editable?: boolean;
  showRestReason?: boolean; // @W4-010: Grund der Pause nennen (nur Turnierleitung)
  /** Is the schedule currently being edited (edit mode active) */
  editingSchedule?: boolean;
  /** Pending changes during edit mode (not yet saved) */
  pendingChanges?: PendingChanges;
  /** Callback when referee is changed */
  onRefereeChange?: (matchId: string, refereeNumber: number | null) => void;
  /** Callback when field is changed */
  onFieldChange?: (matchId: string, fieldNumber: number) => void;
  /** Callback when score is changed */
  onScoreChange?: (matchId: string, scoreA: number, scoreB: number) => ScoreCommitResult;
  /** Wer ein Spiel zuletzt geändert hat, für den Hinweis „inzwischen geändert“ der Schnelleingabe (@FU-104) */
  changeAuthorOf?: (matchId: string) => Promise<string | null>;
  /** Rechte der Turnierleitung bzw. des Helfers: mit ihnen öffnet der Tipp auf ein Spiel die Aktionsauswahl (@SL-193); ohne sie (Zuschauer, Vorschau) nicht */
  actionRights?: MatchActionRights;
  /** „Ergebnis korrigieren“ in der Aktionsauswahl: derselbe Dialog wie im Cockpit (@EK-063) */
  onCorrect?: (matchId: string) => void;
  /** US-SCHEDULE-EDITOR: Callback when matches are swapped via DnD */
  /** `false` = abgelehnt (angepfiffenes Spiel, @ZP-093): die Anzeige ordnet dann nicht um */
  onMatchSwap?: (matchId1: string, matchId2: string) => boolean;
  /** Callback to navigate to cockpit with selected match */
  onNavigateToCockpit?: (matchId: string) => void;
  /** Spiel beenden (@FU-112): Turnierleitung darf ein laufendes Gruppenspiel im Spielplan beenden (@FU-113: Helfer nicht). */
  canEndRunning?: boolean;
  /** B-12: „Nicht angetreten“ / „Wertung zurücknehmen“ an den Spielkarten (nur Turnierleitung) */
  forfeit?: MatchForfeitActions;
  /** US-VIEWER-FILTERS: Set of visible match IDs (for filtering). If undefined, all matches are visible. */
  visibleMatchIds?: Set<string>;
  /** Full tournament teams with logo and colors (for display in match cards) */
  tournamentTeams?: Team[];
  /** MON-LIVE-INDICATOR-02: Set of Team IDs currently playing (for GroupTables) */
  activeMatchTeamIds?: Set<string>;
  // Note: Permission check is now handled in ScheduleTab
}

/** Innenabstand des Spielplans wie bisher (40 / 20 Bildpunkte), aus Tokens gerechnet statt fester Werte */
const PAD_Y = `calc(${cssVars.spacing.xl} + ${cssVars.spacing.sm})`;
const PAD_X = `calc(${cssVars.spacing.md} + ${cssVars.spacing.xs})`;

export const ScheduleDisplay: React.FC<ScheduleDisplayProps> = ({
  schedule,
  currentStandings,
  showGroupTables = true,
  participantStandings,
  view,
  locale,
  elapsedSeconds,
  currentMatches,
  showTournamentHeader = true,
  showParticipants = true,
  participantsCollapsed = false,
  showListHead = false,
  compact = false,
  showQRCode = false,
  qrCodeUrl,
  logoUrl,
  contactInfo,
  editable = false, showRestReason,
  editingSchedule = false,
  pendingChanges,
  onRefereeChange,
  onFieldChange,
  onScoreChange,
  changeAuthorOf,
  actionRights,
  onCorrect,
  onMatchSwap,
  onNavigateToCockpit,
  canEndRunning,
  forfeit,
  visibleMatchIds,
  tournamentTeams,
  activeMatchTeamIds,
}) => {
  const standings = currentStandings ?? schedule.initialStandings;
  const hasGroups = schedule.teams.some(t => t.group);

  const groupPhase = schedule.phases.find(p => p.name === 'groupStage');
  const finalPhases = schedule.phases.filter(p => p.name !== 'groupStage');
  const finalMatches = finalPhases.flatMap(p => p.matches);

  // Merge currentMatches scores into schedule matches (memoized to prevent re-computation)
  const groupPhaseMatches = useMemo(() => {
    if (!groupPhase || !currentMatches) { return groupPhase?.matches ?? []; }

    return groupPhase.matches.map(sm => {
      const currentMatch = currentMatches.find(m => m.id === sm.id);
      if (currentMatch) {
        return { ...sm, scoreA: currentMatch.scoreA, scoreB: currentMatch.scoreB };
      }
      return sm;
    });
  }, [groupPhase, currentMatches]);

  // Finalspiele mit den aktuellen Ergebnissen. Die Namen der Seiten entstehen in den Spielplan-Komponenten
  // aus den Slots (Ansicht, A-04a/A-36c, @TM-015) – nicht aus gespeicherten Anzeigetexten.
  const finalPhaseMatches = useMemo(() => {
    if (!currentMatches) { return finalMatches; }
    return finalMatches.map(sm => {
      const currentMatch = currentMatches.find(m => m.id === sm.id);
      return currentMatch ? { ...sm, scoreA: currentMatch.scoreA, scoreB: currentMatch.scoreB } : sm;
    });
  }, [finalMatches, currentMatches]);

  // Eingaben der Spielplan-Komponenten: schmale Typen (`ScheduleSource`), kein vorgetäuschtes `Tournament`.
  const groupsOnly = useMemo<ScheduleSource>(
    () => ({ groups: schedule.tournament.groups }),
    [schedule.tournament.groups],
  );

  // Anzeige-Daten der Spielseiten: aktuelle Teams, Gruppen und alle Spiele (Vorgänger auch bei aktivem Filter)
  const sideSource = useMemo(() => ({
    id: schedule.tournament.id, // Kennung des Turniers: Protokoll und Live-Daten der Spiele (@SL-193, @FU-080)
    teams: tournamentTeams ?? schedule.teams,
    groups: schedule.tournament.groups,
    matches: schedule.allMatches,
    view,
    locale,
  }), [tournamentTeams, schedule.teams, schedule.tournament.id, schedule.tournament.groups, schedule.allMatches, view, locale]);
  // @ZP-116: das Feld steht in den Karten nur, wenn das Turnier mehr als eins hat (dieselbe Zählweise wie Monitor und Verwaltung)
  const showFieldLabel = effectiveFieldCount({ fields: schedule.tournament.fields, numberOfFields: schedule.numberOfFields, matches: schedule.allMatches }) > 1;
  // Live-Daten mit Ereignissen: EIN Abonnement für Gruppen- und Finalrunde und das Protokoll der Aktionsauswahl (@FU-080)
  const { liveMatches } = useLiveMatches(schedule.tournament.id);
  // @SL-292: „Wieder öffnen“ im Aktionsblatt eines beendeten Spiels, wo Regel D es erlaubt (alle Spiele des Spielplans, nicht nur die der Phase)
  const reopenAllowed = useReopenAllowed(schedule.allMatches, liveMatches, currentMatches);
  // Mit den Spielen (Ereignisse, live_state) trägt die Uhr der Karte laufende Zeitstrafen beim Team (@ZM-184)
  const clockOf = useSpectatorClocks(view, useElapsedSeconds(view, currentMatches, elapsedSeconds), currentMatches);

  // US-VIEWER-FILTERS: Filter matches based on visibleMatchIds (if provided)
  const filteredGroupPhaseMatches = useMemo(() => {
    if (!visibleMatchIds) { return groupPhaseMatches; }
    return groupPhaseMatches.filter(m => visibleMatchIds.has(m.id));
  }, [groupPhaseMatches, visibleMatchIds]);

  const filteredFinalPhaseMatches = useMemo(() => {
    if (!visibleMatchIds) { return finalPhaseMatches; }
    return finalPhaseMatches.filter(m => visibleMatchIds.has(m.id));
  }, [finalPhaseMatches, visibleMatchIds]);

  // Container Style - full width, parent controls maxWidth
  const containerStyle: CSSProperties = {
    width: '100%',
    // Kopf der Verwaltung: Innenabstand aus der Klasse `schedule-display--kopf` (ohne !important); sonst wie vor @ZP-113 (40 / 20 Bildpunkte, aus Tokens gerechnet)
    padding: showListHead ? undefined : compact ? cssVars.spacing.sm : `${PAD_Y} ${PAD_X}`,
    background: cssVars.colors.background,
    fontFamily: cssVars.fontFamilies.body,
    color: cssVars.colors.textPrimary,
  };

  return (
    <ViewTimeNotes view={view}>
    <div style={containerStyle} className={showListHead ? 'schedule-display schedule-display--kopf' : 'schedule-display'}>
      {/* Tournament Header - Hidden on Desktop as info is in Top Nav */}
      {showTournamentHeader && (
        <div className="schedule-kopf-nur-mobil">
          <TournamentHeader
            schedule={schedule}
            logoUrl={logoUrl}
            qrCodeUrl={showQRCode ? qrCodeUrl : undefined}
          />
        </div>
      )}

      {/* Teilnehmer: mit Gruppen die Teamlisten je Gruppe; eingeklappt (Turnierleitung, @ZP-113) auch ohne Gruppen als eine Liste aller Teams */}
      {(hasGroups || participantsCollapsed) && showParticipants && (participantsCollapsed
        ? <PublicParticipants teams={schedule.teams} tournamentGroups={schedule.tournament.groups} />
        : (
          <ParticipantsAndGroups
            teams={schedule.teams}
            standings={participantStandings ?? standings}
            tournament={groupsOnly}
          />
        ))}

      {showListHead && <ScheduleListHead schedule={schedule} />}

      {/* Group Stage Schedule */}
      {filteredGroupPhaseMatches.length > 0 && (
        <GroupStageSchedule
          liveMatches={liveMatches}
          showTitle={!showListHead || hasGroups}
          matches={filteredGroupPhaseMatches}
          hasGroups={hasGroups}
          refereeConfig={schedule.refereeConfig}
          numberOfFields={schedule.numberOfFields}
          showFieldLabel={showFieldLabel}
          editable={editable}
          editingSchedule={editingSchedule}
          pendingChanges={pendingChanges}
          onRefereeChange={onRefereeChange}
          onFieldChange={onFieldChange}
          onScoreChange={onScoreChange}
          changeAuthorOf={changeAuthorOf}
          actionRights={actionRights}
          onCorrect={onCorrect}
          clockOf={clockOf}
          tournament={sideSource}
          onMatchSwap={onMatchSwap}
          onNavigateToCockpit={onNavigateToCockpit}
          reopenAllowed={reopenAllowed}
          canEndRunning={canEndRunning}
          forfeit={forfeit}
        />
      )}

      {/* Group Tables */}
      {hasGroups && showGroupTables && (
        // Der Spielplan hat keine Sortierköpfe (@TS-013): auch im Reiter „Spiele“ der Zuschauer-Seite, der im selben Provider liegt
        <TableSortProvider disabled>
          <GroupTables
            standings={standings}
            teams={schedule.teams}
            tournament={groupsOnly}
            activeMatchTeamIds={activeMatchTeamIds}
          />
        </TableSortProvider>
      )}

      {/* Final Stage Schedule */}
      {filteredFinalPhaseMatches.length > 0 && (
        <FinalStageSchedule
          liveMatches={liveMatches}
          matches={filteredFinalPhaseMatches} restPauses={schedule.restPauses} showRestReason={showRestReason} phasePause={filteredGroupPhaseMatches.length > 0 ? schedule.phasePause : undefined}
          refereeConfig={schedule.refereeConfig}
          numberOfFields={schedule.numberOfFields}
          editable={editable}
          editingSchedule={editingSchedule}
          pendingChanges={pendingChanges}
          onRefereeChange={onRefereeChange}
          onFieldChange={onFieldChange}
          onScoreChange={onScoreChange}
          actionRights={actionRights}
          onCorrect={onCorrect}
          onNavigateToCockpit={onNavigateToCockpit}
          reopenAllowed={reopenAllowed}
          changeAuthorOf={changeAuthorOf}
          clockOf={clockOf}
          onMatchSwap={onMatchSwap}
          tournament={sideSource}
          forfeit={forfeit}
          canEndRunning={canEndRunning}
        />
      )}

      {/* Tournament Footer with Organizer and Contact Info */}
      <TournamentFooter
        organizer={schedule.tournament.organizer}
        contactInfo={contactInfo ?? schedule.tournament.contactInfo}
      />

      <ScheduleDisplayStyles />
    </div>
    </ViewTimeNotes>
  );
};

