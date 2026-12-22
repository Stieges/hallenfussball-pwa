/**
 * Marke „neu besetzt“ (@TM-070, @TM-071, @TM-165): die eine Stelle, die entscheidet, ob ein Spiel sie trägt.
 *
 * Der Server setzt `matches.reassigned_at`, wenn eine Korrektur einen Platz eines nicht angepfiffenen Folgespiels neu besetzt
 * (Trigger/Funktionen in `20261110_006`, Weiterrücken `20261130_001`). Das Gerät liest die Spalte nur (`Match.reassignedAt`).
 * Daniel 21.12.2026 (E5, @TM-165): die Marke steht bis zum Anpfiff und nur bei Turnierleitung und Helfern; Zuschauer-Seite und Monitor
 * zeigen sie nie (`publicPayload` liest die Spalte nicht). Soll sich die Dauer ändern, ändert sich nur diese Funktion.
 */
import type { Match } from '../../types/tournament';

export function istNeuBesetztMarkiert(match: Pick<Match, 'reassignedAt' | 'matchStatus'>): boolean {
  if (match.reassignedAt === undefined) { return false; }
  // Ohne Status (Altbestand, lokale Daten vor dem ersten Abgleich) gilt das Spiel als nicht angepfiffen
  // Angepfiffen ist ein Spiel ab „läuft“; „geplant“ und „wartet auf das Vorspiel“ sind noch vor dem Anpfiff
  return match.matchStatus === undefined || match.matchStatus === 'scheduled' || match.matchStatus === 'waiting';
}
