/**
 * useCockpitSettingsSpeichern – speichert die Cockpit-Einstellungen eines Turniers (aus `ManagementTab` ausgelagert, Plan Spiel fortsetzen B8).
 * @W2A-030: Regelfelder speichert nur die Turnierleitung; alle anderen behalten den gespeicherten Stand, auch wenn die Eingabe im Dialog etwas anderes sagt.
 */
import { useCallback } from 'react';
import { DEFAULT_MATCH_COCKPIT_SETTINGS, type MatchCockpitSettings, type Tournament } from '../../../types/tournament';

export function useCockpitSettingsSpeichern(
  tournament: Tournament,
  canChangeRules: boolean,
  onTournamentUpdate: (tournament: Tournament, regenerateSchedule?: boolean) => void,
): (settings: MatchCockpitSettings) => Promise<void> {
  return useCallback(async (settings: MatchCockpitSettings) => {
    const gespeichert = tournament.matchCockpitSettings ?? DEFAULT_MATCH_COCKPIT_SETTINGS;
    const erlaubt = canChangeRules
      ? settings
      : {
          ...settings,
          timePenaltyDurationSeconds: gespeichert.timePenaltyDurationSeconds,
          penaltyShootersPerTeam: gespeichert.penaltyShootersPerTeam,
          penaltyEndsOnGoal: gespeichert.penaltyEndsOnGoal,
        };
    // Merge with existing tournament settings, dann speichern
    onTournamentUpdate({ ...tournament, matchCockpitSettings: erlaubt });
  }, [tournament, onTournamentUpdate, canChangeRules]);
}
