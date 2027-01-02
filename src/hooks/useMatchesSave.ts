/**
 * A2: Ergebnis und Status einzelner Spiele gezielt speichern (ein Voll-Speichern ließe sie bei bestehenden Spielen aus).
 * Für Turnier-Fenster und Admin Center. Scheitert es, sagt es die Oberfläche: am Gerät der stehende Hinweis (@TM-252),
 * sonst eine Meldung am Rand (M6) -- nie beides.
 */
import { useCallback } from 'react';
import type { MatchUpdate } from '../core/models/types';
import type { ScheduleService } from '../core/services/ScheduleService';
import { useToast } from '../components/ui/Toast';
import { reportSaveFailed, reportSaveSucceeded } from './saveFailure';

export function useMatchesSave(scheduleService: ScheduleService | undefined, tournamentId: string, onDevice: boolean, blocked = false) {
  const { showError } = useToast();
  return useCallback((updates: MatchUpdate[]) => {
    if (updates.length === 0 || blocked || !scheduleService) { return; }
    const run = updates.length === 1
      ? scheduleService.updateMatch(tournamentId, updates[0])
      : scheduleService.updateMatches(tournamentId, updates);
    run.then(() => {
      if (onDevice) { reportSaveSucceeded(tournamentId, 'matches'); }
    }).catch((err: unknown) => {
      console.error('Failed to persist match update:', err);
      if (onDevice) { reportSaveFailed(tournamentId, 'matches', err); } else { showError('Änderung konnte nicht gespeichert werden. Bitte erneut versuchen.'); }
    });
  }, [scheduleService, tournamentId, onDevice, blocked, showError]);
}
