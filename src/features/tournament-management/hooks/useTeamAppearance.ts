/**
 * Logo und Trikotfarbe eines Teams im Reiter „Teams“ speichern (aus TeamsTab herausgeteilt).
 */
import { useCallback } from 'react';
import { withPrimaryColor } from '../../../core/models/teamColors';
import type { Team, TeamLogo, Tournament } from '../../../types/tournament';

export function useTeamAppearance(tournament: Tournament, onTournamentUpdate: (tournament: Tournament) => void) {
  const updateTeam = useCallback((teamId: string, change: (team: Team) => Team) => {
    onTournamentUpdate({
      ...tournament,
      teams: tournament.teams.map(t => (t.id === teamId ? change(t) : t)),
      updatedAt: new Date().toISOString(),
    });
  }, [tournament, onTournamentUpdate]);

  return {
    saveLogo: useCallback((teamId: string, logo: TeamLogo) => updateTeam(teamId, t => ({ ...t, logo })), [updateTeam]),
    removeLogo: useCallback((teamId: string) => updateTeam(teamId, t => ({ ...t, logo: undefined })), [updateTeam]),
    changeColor: useCallback((teamId: string, color: string | undefined) =>
      updateTeam(teamId, t => ({ ...t, colors: withPrimaryColor(t.colors, color) })), [updateTeam]),
  };
}
