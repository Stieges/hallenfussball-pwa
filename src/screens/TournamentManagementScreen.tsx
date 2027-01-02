/**
 * TournamentManagementScreen - Hauptscreen für veröffentlichte Turniere
 *
 * Tab-Navigation für Veranstalter:
 * 1. Spielplan - Editable Spielplan mit Ergebniseingabe
 * 2. Turnierleitung - Match Cockpit (Kampfgericht)
 * 3. Monitor - Konfigurator für die Hallenbildschirme
 */

import { useState, useCallback, useEffect } from 'react';
import { CSSProperties } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { cssVars } from '../design-tokens';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { merkeRueckkehr } from '../features/auth/utils/loginRueckkehr';
import { Tournament } from '../types/tournament';
import { useMatchesSave } from '../hooks/useMatchesSave';
import { SaveFailedNotice } from '../components/SaveFailedNotice';
import { useIsMobile } from '../hooks/useIsMobile';
import { useAutoRecompletion } from '../hooks/useAutoRecompletion';
import { useTournamentManager } from '../hooks/useTournamentManager';
import { useTournamentClosed } from '../hooks/useTournamentClosed';
import { TournamentClosedHint } from '../components/ui/molecules/TournamentClosedHint';
import { ManagementHeader, ManagementMobileNav } from './ManagementChrome';
import { useCockpitFrame } from '../components/live-cockpit/frame/cockpitFrame';
import { getTabFromPath, buildTournamentTabPath, TournamentTab } from '../features/tournament-management/utils/tournamentTabUtils';

// Tab Components
import { ManagementTabContent } from '../features/tournament-management/ManagementTabContent';
import { MonitorEditor } from '../features/tournament-management/MonitorEditor';


interface TournamentManagementScreenProps {
  tournamentId: string;
  onBack?: () => void;
  onEditInWizard?: (tournament: Tournament, targetStep?: number) => void;
  // Auth Navigation
  onNavigateToLogin: () => void;
  onNavigateToRegister: () => void;
  onNavigateToProfile: () => void;
  onNavigateToSettings?: () => void;
}

// Type alias for backward compatibility
type TabType = TournamentTab;

export const TournamentManagementScreen: React.FC<TournamentManagementScreenProps> = ({
  tournamentId,
  onBack,
  onEditInWizard,
  onNavigateToLogin,
  onNavigateToRegister,
  onNavigateToProfile,
  onNavigateToSettings,
}) => {
  const navigate = useNavigate();
  const location = useLocation();

  // Get active tab from URL path (e.g., /tournament/:id/schedule)
  const pathParts = location.pathname.split('/');
  const tabFromUrl = pathParts.length >= 4 ? pathParts[3] : undefined;
  const activeTab = getTabFromPath(tabFromUrl);

  // Parse matchId from URL query params (for deep-linking to specific match)
  const searchParams = new URLSearchParams(location.search);
  const matchIdFromUrl = searchParams.get('matchId');

  // Initial match ID for cockpit navigation (passed from ScheduleTab or URL)
  const [initialMatchId, setInitialMatchId] = useState<string | null>(matchIdFromUrl);
  // Ändert sich die Adresse im geöffneten Bildschirm (Link, Zurück/Vor), gilt die neue Spiel-Kennung (@OB-029: die Adresse nennt das Spiel)
  useEffect(() => { if (matchIdFromUrl) { setInitialMatchId(matchIdFromUrl); } }, [matchIdFromUrl]);

  // Mobile Navigation
  const isMobile = useIsMobile();
  const { vollbild } = useCockpitFrame();

  // TOUR-EDIT-META: Dirty-State-Tracking für SettingsTab
  const [isSettingsDirty, setIsSettingsDirty] = useState(false);
  // Der aufgeschobene Weg aus den Einstellungen heraus, solange die Rückfrage offen ist
  const [pendingLeave, setPendingLeave] = useState<(() => void) | null>(null);

  // MON-KONF-01: Monitor-Konfigurator State
  const [editingMonitorId, setEditingMonitorId] = useState<string | null>(null);

  // Tournament-Schedule sync via custom hook
  const {
    tournament,
    schedule,
    currentStandings,
    overallStandings,
    isLoading,
    loadingError,
    savesOnDevice,
    handleTournamentUpdate,
    saveTournamentOrThrow,
    applyRemote,
    reload,
    scheduleService,
  } = useTournamentManager(tournamentId);

  // R3-3 (@LZ-036): nach dem Abschluss ist nichts mehr zu ändern -- Hinweis oben, Einstiege über useCan/useTournamentClosed gesperrt
  const closed = useTournamentClosed(tournamentId);

  // Paket TB-B: nach dem Eintragen oder Zurücknehmen einer Gleichstands-Entscheidung frisch aus der Cloud lesen
  const reloadFresh = useCallback(() => { void reload({ fresh: true }); }, [reload]);
  const reloadFreshAsync = useCallback(() => reload({ fresh: true }), [reload]);
  // A-15b (@TM-071, @TM-150): nach einer angenommenen Korrektur schließt das Gerät der Turnierleitung die Gruppe erneut ab
  useAutoRecompletion(tournamentId, tournament, reloadFresh);


  // A2: Spielplan-Eingaben speichern nur die berührten Spiele (nie das ganze Turnier aus altem Stand über das Live-Spiel
  // eines Helfers); den lokalen Stand hat `applyRemote` schon. Abgeschlossen: der Server lehnte jede Änderung ab (R3-3).
  const handleMatchesUpdate = useMatchesSave(scheduleService, tournamentId, savesOnDevice, closed);

  // TOUR-EDIT-META: die Einstellungen mit ungespeicherter Eingabe verlässt man nur nach Rückfrage
  const leaveSettings = (weg: () => void) => {
    if (activeTab === 'settings' && isSettingsDirty) { setPendingLeave(() => weg); } else { weg(); }
  };

  const handleTabChange = (newTab: TabType) => {
    const wechseln = () => { void navigate(buildTournamentTabPath(tournamentId, newTab)); };
    if (newTab === 'settings') { wechseln(); } else { leaveSettings(wechseln); }
  };

  // @FU-161: „Anmelden“ im Hinweis fragt wie der Reiterwechsel und merkt den Reiter für den Rückweg
  const handleLoginFromNotice = () => {
    leaveSettings(() => {
      merkeRueckkehr(buildTournamentTabPath(tournamentId, activeTab));
      onNavigateToLogin();
    });
  };

  // TOUR-EDIT-META: Dirty-Warning Dialog bestätigen
  const handleConfirmLeave = () => {
    setPendingLeave(null);
    setIsSettingsDirty(false);
    pendingLeave?.();
  };

  // Handle navigation to cockpit with specific match
  const handleNavigateToCockpit = (matchId: string) => {
    setInitialMatchId(matchId);
    // Navigate to live/management tab with match ID as query param
    void navigate(`${buildTournamentTabPath(tournamentId, 'management')}?matchId=${matchId}`);
  };

  // Loading / Error state. @W5-042: ein Turnier ohne Spiele gilt als „lädt noch“, solange das Nachlesen vom Server läuft
  // (isLoading bleibt dafür stehen) -- der Hinweis „Spielplan noch nicht erstellt“ erscheint erst danach.
  const checkingServer = isLoading && !!tournament && tournament.matches.length === 0;
  if (!tournament || !schedule || checkingServer) {
    // Still loading - show spinner
    if (isLoading) {
      return (
        <div style={loadingStyle}>
          <div style={loadingTextStyle}>Lade Turnier...</div>
        </div>
      );
    }

    // Loading finished but no tournament - show error
    const errorMessage = loadingError ?? 'Turnier nicht gefunden';
    return (
      <div style={loadingStyle}>
        <div>
          <div style={{ ...loadingTextStyle, color: cssVars.colors.error, marginBottom: '16px' }}>
            ❌ {loadingError ? 'Fehler beim Laden' : 'Nicht gefunden'}
          </div>
          <div style={{ fontSize: cssVars.fontSizes.md, color: cssVars.colors.textSecondary }}>
            {errorMessage}
          </div>
          {onBack && (
            <button
              onClick={onBack}
              style={{
                marginTop: '24px',
                padding: '12px 24px',
                background: cssVars.colors.primary,
                color: 'white',
                border: 'none',
                borderRadius: cssVars.borderRadius.md,
                cursor: 'pointer',
                fontSize: cssVars.fontSizes.md,
              }}
            >
              Zurück zum Dashboard
            </button>
          )}
        </div>
      </div>
    );
  }

  const containerStyle: CSSProperties = {
    minHeight: 'var(--min-h-screen)',
    ...(vollbild ? { flex: 1, minHeight: 0 } : {}),
    background: cssVars.colors.background,
    display: 'flex',
    flexDirection: 'column',
  };

  // Im Rahmen (Cockpit-Vollbild, @SL-140) füllt der Inhalt die Resthöhe und gibt sie dem Cockpit weiter (K3); sonst scrollt die Seite wie bisher
  const contentStyle: CSSProperties = vollbild
    ? { flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }
    : { flex: 1, overflow: 'auto', paddingBottom: isMobile ? cssVars.spacing.md : undefined }; // Platz über der unteren Leiste reserviert die Fußzeile

  return (
    <div style={containerStyle}>
      {!vollbild && (
        <ManagementHeader
          tournament={tournament} isMobile={isMobile} activeTab={activeTab} isSettingsDirty={isSettingsDirty} onBack={onBack}
          onTabChange={handleTabChange} onNavigateToLogin={onNavigateToLogin} onNavigateToRegister={onNavigateToRegister}
          onNavigateToProfile={onNavigateToProfile} onNavigateToSettings={onNavigateToSettings} onAnmeldenImHinweis={handleLoginFromNotice}
        />
      )}

      {closed && !vollbild && (
        <div style={{ padding: `${cssVars.spacing.md} ${cssVars.spacing.md} 0` }}><TournamentClosedHint live /></div>
      )}

      <SaveFailedNotice tournamentId={tournamentId} />

      {/* TAB CONTENT */}
      <div style={contentStyle}>
        <ManagementTabContent
          tournamentId={tournamentId} tournament={tournament} schedule={schedule}
          currentStandings={currentStandings} overallStandings={overallStandings} activeTab={activeTab}
          initialMatchId={initialMatchId} focusSection={searchParams.get('abschnitt') ?? undefined}
          handleTournamentUpdate={handleTournamentUpdate} saveTournamentOrThrow={saveTournamentOrThrow}
          applyRemote={applyRemote} onMatchesUpdate={handleMatchesUpdate} reloadFresh={reloadFresh} reloadFreshAsync={reloadFreshAsync}
          onNavigateToCockpit={handleNavigateToCockpit} onInitialMatchConsumed={() => setInitialMatchId(null)}
          onSettingsDirtyChange={setIsSettingsDirty} onEditInWizard={onEditInWizard} onEditMonitor={setEditingMonitorId}
        />
      </div>

      {/* MON-KONF-01: Monitor-Editor Dialog */}
      {editingMonitorId && !closed && (
        <MonitorEditor
          tournament={tournament}
          monitorId={editingMonitorId}
          onTournamentUpdate={saveTournamentOrThrow}
          onClose={() => setEditingMonitorId(null)}
        />
      )}

      {/* TOUR-EDIT-META: Dirty-Warning Dialog */}
      {pendingLeave && (
        <ConfirmDialog
          variant="danger"
          title="Ungespeicherte Änderungen"
          message="Du hast Änderungen an den Turnier-Einstellungen vorgenommen, die noch nicht gespeichert wurden. Möchtest du die Änderungen verwerfen?"
          confirmText="Verwerfen"
          cancelText="Abbrechen"
          onConfirm={handleConfirmLeave}
          onCancel={() => setPendingLeave(null)}
        />
      )}

      {!vollbild && isMobile && <ManagementMobileNav activeTab={activeTab} onTabChange={handleTabChange} tournamentId={tournamentId} />}
    </div>
  );
};

// ============================================================================
// STYLES
// ============================================================================

const loadingStyle: CSSProperties = {
  minHeight: 'var(--min-h-screen)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  background: cssVars.colors.background,
};

const loadingTextStyle: CSSProperties = {
  fontSize: cssVars.fontSizes.xl,
  color: cssVars.colors.textSecondary,
};

