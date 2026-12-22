/**
 * Zeilen der Torschützenliste im Statistik-PDF (@ET-034 bis @ET-040, @DR-066): dieselbe Liste wie in der App
 * (`computeScorers`: nur Tore, keine ausgefallenen oder gewerteten Spiele, Eigentore beim begünstigten Team, „ohne Nummer“,
 * geteilter Rang, Reihenfolge Tore, Team nach DIN 5007-2, Nummer). Keine Spalte „Vorlagen“. Rein, ohne PDF-Bibliothek.
 */
import { computeScorers } from '../../core/standings/scorers';
import type { Tournament } from '../../types/tournament';
import type { EngineEventsById } from '../../utils/calculations';
import type { PdfTranslator } from './translations';

/** Zellen einer Zeile: Rang | Spieler | Team | Tore (Sammelzeilen: Rang und Spieler leer, die Beschriftung steht in der Teamzelle). */
export type ScorerCells = [rank: string, player: string, team: string, goals: string];

export function scorerCells(tournament: Tournament, engineEventsById: EngineEventsById | undefined, translate: PdfTranslator): ScorerCells[] {
  return computeScorers(tournament, engineEventsById).map((row): ScorerCells => {
    if (row.kind === 'player') {
      return [String(row.rank), `#${row.number}`, row.teamName, String(row.goals)];
    }
    const label = translate(row.kind === 'noNumber' ? 'finalStandings.scorerNoNumber' : 'finalStandings.scorerOwnGoals', { team: row.teamName });
    return ['', '', label, String(row.goals)];
  });
}
