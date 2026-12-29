/** Lesen einer Sicherung und Vorab-Sicherung vor dem Wiederherstellen (@TE-016). */
import type { Tournament } from '../../../../../types/tournament';
import { downloadJson } from './backupFile';
import { withoutLocalAdvance } from './buildBackup';

/** Das Turnier der Datei; `null` bei kein JSON, `null` oder ohne Turnier mit Teams und Spielen. */
export function readBackupTournament(text: string): Tournament | null {
  try {
    const data = JSON.parse(text) as { tournament?: Partial<Tournament> } | null;
    const tournament = data?.tournament;
    return tournament?.id && Array.isArray(tournament.teams) && Array.isArray(tournament.matches) ? (tournament as Tournament) : null;
  } catch {
    // Der Parser-Fehler zitiert den Datei-Inhalt: nie melden.
    return null;
  }
}

export function downloadPreRestoreBackup(tournament: Tournament): void {
  const day = new Date().toISOString().split('T')[0];
  downloadJson(`${tournament.title.replace(/[^a-zA-Z0-9]/g, '_')}_pre_restore_${day}.json`, {
    version: '1.0',
    exportedAt: new Date().toISOString(),
    tournament: withoutLocalAdvance(tournament),
    note: 'Auto-Backup vor Wiederherstellung',
  });
}
