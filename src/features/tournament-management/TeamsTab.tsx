/**
 * TeamsTab - Team-Verwaltung für veröffentlichte Turniere (TOUR-EDIT-TEAMS)
 *
 * Ermöglicht:
 * - Teams umbenennen (mit Warnung bei vorhandenen Ergebnissen)
 * - Teams löschen (intelligent basierend auf Ergebnissen)
 * - Visuelle Kennzeichnung für Teams mit Spielen/Ergebnissen
 *
 * Regeln:
 * - Teams mit Matches OHNE Ergebnisse: Matches werden entfernt
 * - Teams mit Matches MIT Ergebnissen: Team wird als "entfernt" markiert
 */

import { useState, CSSProperties, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Card, LogoUploadDialog } from '../../components/ui';
import { Tournament, Team } from '../../types/tournament';
import { cssVars } from '../../design-tokens';
import {
  analyzeTeamMatches,
  deleteTeamSafely,
  getActiveTeams,
  getRemovedTeams,
  TeamMatchAnalysis,
} from '../../utils/teamHelpers';
import { LeadOnlyHint } from '../../components/ui/molecules/LeadOnlyHint';
import { TournamentClosedHint } from '../../components/ui/molecules/TournamentClosedHint';
import { useTournamentClosed } from '../../hooks/useTournamentClosed';
import { useCan } from '../auth/hooks/useCan';
import { ConfirmDialog, useConfirmDialog } from '../../components/ui/ConfirmDialog';
import { useTeamRename } from './hooks/useTeamRename';
import { TeamCardHeader } from './components/TeamCardHeader';
import { TeamsBibColors } from './components/TeamsBibColors';
import { TeamsEditInfo } from './components/TeamsEditInfo';
import { TeamCardDetails } from './components/TeamCardDetails';
import { RemovedTeamsCard } from './components/RemovedTeamsCard';
import { TeamDeleteDialog, type TeamDeleteRequest } from './components/TeamDeleteDialog';
import { useTeamAppearance } from './hooks/useTeamAppearance';
import { useTeamRemovalGuard } from '../../components/dialogs/useTeamRemovalGuard';

interface TeamsTabProps {
  tournament: Tournament;
  onTournamentUpdate: (tournament: Tournament) => void;
}

export const TeamsTab: React.FC<TeamsTabProps> = ({
  tournament,
  onTournamentUpdate,
}) => {
  const { t } = useTranslation('tournament');
  // A-11 (@HE-042, L6): Umbenennen, Logo, Farbe = teams; Löschen, Wiederherstellen = restructure. Ohne Recht lesend + Hinweis.
  const canEditTeams = useCan('teams', tournament.id);
  const canRestructure = useCan('restructure', tournament.id);
  const closed = useTournamentClosed(tournament.id); // R3-3: nach dem Abschluss ist der Grund der Abschluss, nicht das Recht
  const restoreDialog = useConfirmDialog({
    title: t('teams.restoreDialog.title'),
    message: t('teams.restoreConfirm'),
    variant: 'info',
    confirmText: t('teams.restoreDialog.confirm'),
    cancelText: t('common.cancel'),
  });
  const { saveLogo, removeLogo, changeColor } = useTeamAppearance(tournament, onTournamentUpdate);
  const [error, setError] = useState<string | null>(null);
  const { editingTeamId, editingName, setEditingName, startEdit, cancelEdit, saveRename } =
    useTeamRename(tournament, onTournamentUpdate, setError);

  // State für expandierte Team-Cards
  const [expandedTeams, setExpandedTeams] = useState<Set<string>>(new Set());

  // State für Logo-Upload Dialog
  const [logoUploadTeamId, setLogoUploadTeamId] = useState<string | null>(null);

  // State für Lösch-Dialog
  const [deleteConfirmTeam, setDeleteConfirmTeam] = useState<TeamDeleteRequest | null>(null);

  const { guardRemoval, showBlocked, blockedDialog } = useTeamRemovalGuard(tournament.matches);

  const closeDeleteDialog = useCallback(() => setDeleteConfirmTeam(null), []);

  // Aktive und entfernte Teams
  const activeTeams = getActiveTeams(tournament.teams);
  const removedTeams = getRemovedTeams(tournament.teams);

  // Team-Analyse für alle Teams
  const teamAnalyses: Record<string, TeamMatchAnalysis> = {};
  tournament.teams.forEach(team => {
    teamAnalyses[team.id] = analyzeTeamMatches(team, tournament.matches);
  });

  // ============================================================================
  // HANDLERS
  // ============================================================================

  const handleDeleteClick = (team: Team) => {
    guardRemoval(team, () => setDeleteConfirmTeam({ team, analysis: teamAnalyses[team.id] }));
  };

  const handleConfirmDelete = () => {
    if (!deleteConfirmTeam) { return; }

    try {
      const result = deleteTeamSafely(tournament, deleteConfirmTeam.team.id);

      if (result.blocked) { // @ET-073: Stand hat sich seit der Rückfrage geändert – Grund zeigen
        showBlocked(deleteConfirmTeam.team.name, result.blocked);
        setDeleteConfirmTeam(null);
        return;
      }

      const updatedTournament: Tournament = {
        ...tournament,
        teams: result.updatedTeams,
        matches: result.updatedMatches,
        refereeConfig: result.updatedRefereeConfig,
        updatedAt: new Date().toISOString(),
      };

      onTournamentUpdate(updatedTournament);
      setDeleteConfirmTeam(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('teams.deleteError'));
      setDeleteConfirmTeam(null);
    }
  };

  const handleRestoreTeam = async (teamId: string) => {
    // @OB-017: Rückfrage im Dialog der App, nie als Fenster des Browsers
    const confirmed = await restoreDialog.confirm();

    if (!confirmed) { return; }

    const updatedTeams = tournament.teams.map(t =>
      t.id === teamId
        ? { ...t, isRemoved: false, removedAt: undefined }
        : t
    );

    const updatedTournament: Tournament = {
      ...tournament,
      teams: updatedTeams,
      updatedAt: new Date().toISOString(),
    };

    onTournamentUpdate(updatedTournament);
  };

  // Toggle expanded state for a team card
  const toggleExpanded = useCallback((teamId: string) => {
    setExpandedTeams(prev => {
      const next = new Set(prev);
      if (next.has(teamId)) {
        next.delete(teamId);
      } else {
        next.add(teamId);
      }
      return next;
    });
  }, []);

  // Get team for logo upload dialog
  const logoUploadTeam = logoUploadTeamId
    ? tournament.teams.find(t => t.id === logoUploadTeamId)
    : null;

  const containerStyle: CSSProperties = { padding: cssVars.spacing.lg, background: cssVars.colors.background, minHeight: 'calc(100vh - 200px)' };

  const titleStyle: CSSProperties = {
    fontSize: cssVars.fontSizes.xl,
    fontWeight: cssVars.fontWeights.bold,
    color: cssVars.colors.textPrimary,
    marginBottom: cssVars.spacing.lg,
  };

  // New card-based styles
  const teamCardStyle: CSSProperties = {
    background: cssVars.colors.surface,
    border: `1px solid ${cssVars.colors.border}`,
    borderRadius: cssVars.borderRadius.lg,
    marginBottom: cssVars.spacing.md,
    transition: 'border-color 0.2s ease',
  };

  return (
    <div style={containerStyle}>
      <h1 style={titleStyle}>{t('teams.title')}</h1>

      {/* Error Message */}
      {error && (
        <Card style={{ background: cssVars.colors.dangerActionBg, marginBottom: cssVars.spacing.lg }}>
          <div style={{ color: cssVars.colors.error, display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span>❌</span>
            <span>{error}</span>
            <button
              onClick={() => setError(null)}
              style={{ marginLeft: 'auto', background: 'none', border: 'none', cursor: 'pointer', fontSize: cssVars.fontSizes.lg }}
            >
              ✕
            </button>
          </div>
        </Card>
      )}

      {/* Info Box (nur wer ändern darf); sonst „Ändern nur durch die Turnierleitung“ */}
      {!canEditTeams && <div style={{ marginBottom: cssVars.spacing.lg }}>{closed ? <TournamentClosedHint /> : <LeadOnlyHint />}</div>}
      {canEditTeams && <TeamsEditInfo />}

      {/* Leibchenfarben dieses Turniers (@W3-029, @W3-041): auch nach dem Veröffentlichen; nur die Turnierleitung */}
      {canEditTeams && <TeamsBibColors tournament={tournament} onTournamentUpdate={onTournamentUpdate} />}

      {/* Active Teams */}
      <Card>
        <h3 style={{ color: cssVars.colors.textPrimary, margin: '0 0 16px 0' }}>
          {t('teams.activeTeams', { count: activeTeams.length })}
        </h3>

        {activeTeams.length === 0 ? (
          <p style={{ color: cssVars.colors.textSecondary, fontStyle: 'italic' }}>
            {t('teams.noActiveTeams')}
          </p>
        ) : (
          activeTeams.map(team => {
            const analysis = teamAnalyses[team.id];
            const isEditing = editingTeamId === team.id;
            const isExpanded = expandedTeams.has(team.id);

            return (
              <div
                key={team.id}
                data-testid={`team-card-${team.id}`}
                style={{
                  ...teamCardStyle,
                  borderColor: isExpanded ? cssVars.colors.primary : cssVars.colors.border,
                }}
              >
                <TeamCardHeader
                  team={team}
                  tournament={tournament}
                  analysis={analysis}
                  isExpanded={isExpanded}
                  canEditTeams={canEditTeams}
                  onToggle={() => { if (!isEditing) { toggleExpanded(team.id); } }}
                  onArrow={() => toggleExpanded(team.id)}
                  onLogo={() => setLogoUploadTeamId(team.id)}
                />

                {isExpanded && (
                  <TeamCardDetails
                    team={team}
                    isEditing={isEditing}
                    editingName={editingName}
                    onEditingNameChange={setEditingName}
                    onCancelEdit={cancelEdit}
                    onSaveRename={saveRename}
                    canEditTeams={canEditTeams}
                    canRestructure={canRestructure}
                    onLogo={() => setLogoUploadTeamId(team.id)}
                    onLogoRemove={() => removeLogo(team.id)}
                    onColor={(color) => changeColor(team.id, color)}
                    onStartEdit={() => startEdit(team)}
                    onDelete={() => handleDeleteClick(team)}
                  />
                )}
              </div >
            );
          })
        )}
      </Card >

      {removedTeams.length > 0 && (
        <RemovedTeamsCard
          teams={removedTeams}
          analyses={teamAnalyses}
          canRestructure={canRestructure}
          onRestore={(teamId) => { void handleRestoreTeam(teamId); }}
        />
      )}

      {blockedDialog}
      <TeamDeleteDialog request={deleteConfirmTeam} onCancel={closeDeleteDialog} onConfirm={handleConfirmDelete} />

      {/* Logo Upload Dialog (DialogSurface bringt das Portal selbst mit) */}
      {
        logoUploadTeam && (
          <LogoUploadDialog
            teamName={logoUploadTeam.name}
            currentLogo={logoUploadTeam.logo}
            onSave={(logo) => { saveLogo(logoUploadTeam.id, logo); setLogoUploadTeamId(null); }}
            onCancel={() => setLogoUploadTeamId(null)}
            onRemove={logoUploadTeam.logo ? () => {
              removeLogo(logoUploadTeam.id);
              setLogoUploadTeamId(null);
            } : undefined}
          />
        )
      }
      <ConfirmDialog {...restoreDialog.dialogProps} />
    </div >
  );
};
