/**
 * Das zuletzt beendete Spiel des Turniers (rein, ohne React): was die lesende Ansicht nach Abschluss oder Abbruch als Stand zeigt
 * (@AB-051 Zeilen 1 und 2, @AB-067 Zeilen 2 und 3). Beendet zählt wie bei „Nächstes Spiel“ (`nextCandidateOf`: ein Ergebnis gilt als beendet).
 * Reihenfolge: spätester geplanter Anstoß, dann höchste Spielnummer.
 */
import { nextCandidateOf } from '../../../core/models/nextMatch';
import type { Match } from '../../../types/tournament';

export function letztesBeendetesSpiel<T extends { id: string }>(spielplan: readonly T[], turnierSpiele: readonly Match[]): T | undefined {
  const beendet = turnierSpiele.filter((m) => nextCandidateOf(m).matchStatus === 'finished');
  const sortiert = [...beendet].sort(
    (a, b) => (a.scheduledTime?.getTime() ?? 0) - (b.scheduledTime?.getTime() ?? 0) || (a.matchNumber ?? 0) - (b.matchNumber ?? 0),
  );
  const letztes = sortiert[sortiert.length - 1];
  return letztes === undefined ? undefined : spielplan.find((s) => s.id === letztes.id);
}
