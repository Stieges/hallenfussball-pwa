/**
 * Umbenennen eines Teams im Reiter „Teams“: Zustand der Eingabe und Speichern (aus TeamsTab herausgeteilt).
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Team, Tournament } from '../../../types/tournament';
import { renameTeam } from '../../../utils/teamHelpers';
import { useRenameFeedback } from './useRenameFeedback';

export function useTeamRename(
  tournament: Tournament,
  onTournamentUpdate: (tournament: Tournament) => void,
  setError: (error: string | null) => void,
) {
  const { t } = useTranslation('tournament');
  const { notifySaved, isReopenLocked } = useRenameFeedback(); // @OB-091
  const [editingTeamId, setEditingTeamId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');

  const startEdit = (team: Team) => {
    if (isReopenLocked()) { return; } // @OB-091: Doppeltipp nach „Speichern“ öffnet nicht erneut
    setEditingTeamId(team.id);
    setEditingName(team.name);
    setError(null);
  };

  const cancelEdit = () => {
    setEditingTeamId(null);
    setEditingName('');
    setError(null);
  };

  const saveRename = () => {
    if (!editingTeamId) { return; }

    // @OB-073: Umbenennen fragt nie nach, auch nicht bei vorhandenen Ergebnissen; Ergebnisse und Tabelle bleiben (Zuordnung per Team-ID).
    try {
      const result = renameTeam(tournament, editingTeamId, editingName.trim());

      const updatedTournament: Tournament = {
        ...tournament,
        teams: result.updatedTeams,
        updatedAt: new Date().toISOString(),
      };

      onTournamentUpdate(updatedTournament);
      notifySaved();
      cancelEdit();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('teams.renameError'));
    }
  };

  return { editingTeamId, editingName, setEditingName, startEdit, cancelEdit, saveRename };
}
