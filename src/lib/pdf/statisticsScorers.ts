/**
 * Zeilen der Torschützenliste im Statistik-PDF (@ET-034 bis @ET-040, Befund C-STATISTIK-TORSCHUETZEN-ALTREGELN): dieselbe Liste wie in der App
 * (`computeScorers`: nur Tore, keine ausgefallenen oder gewerteten Spiele, Eigentore beim begünstigten Team, „ohne Nummer“, geteilter Rang,
 * Reihenfolge Tore, Team nach DIN 5007-2, Nummer). Dazu die Vorlagen je Spieler, die die App-Liste nicht führt: gezählt aus denselben Spielen
 * (nicht `skipped`, keine Wertung), nie aus Eigentoren, und nur für Spieler, die in der Liste stehen. Rein, ohne PDF-Bibliothek.
 */
import { computeScorers } from '../../core/standings/scorers';
import { isJerseyNumber } from '../../core/match/jerseyNumber';
import { isForfeitMatch } from '../../core/models/forfeit';
import type { Tournament } from '../../types/tournament';
import { eventsForMatch, type EngineEventsById } from '../../utils/calculations';
import type { PdfTranslator } from './translations';

/** Zellen einer Zeile: Rang | Spieler | Team | Tore | Vorlagen (Sammelzeilen: Rang, Spieler und Vorlagen leer, die Beschriftung steht in der Teamzelle). */
export type ScorerCells = [rank: string, player: string, team: string, goals: string, assists: string];

function assistCounts(tournament: Tournament, engineEventsById: EngineEventsById | undefined): Map<string, number> {
  const counts = new Map<string, number>();
  for (const match of tournament.matches) {
    if (match.matchStatus === 'skipped' || isForfeitMatch(match)) { continue; }
    for (const event of eventsForMatch(match, engineEventsById)) {
      const teamId = event.payload.teamId;
      if (event.type !== 'GOAL' || event.payload.ownGoal === true || teamId === undefined) { continue; }
      for (const number of event.payload.assists ?? []) {
        if (isJerseyNumber(number)) {
          const key = `${teamId}|${number}`;
          counts.set(key, (counts.get(key) ?? 0) + 1);
        }
      }
    }
  }
  return counts;
}

export function scorerCells(tournament: Tournament, engineEventsById: EngineEventsById | undefined, translate: PdfTranslator): ScorerCells[] {
  const assists = assistCounts(tournament, engineEventsById);
  return computeScorers(tournament, engineEventsById).map((row): ScorerCells => {
    if (row.kind === 'player') {
      return [String(row.rank), `#${row.number}`, row.teamName, String(row.goals), String(assists.get(`${row.teamId}|${row.number}`) ?? 0)];
    }
    const label = translate(row.kind === 'noNumber' ? 'finalStandings.scorerNoNumber' : 'finalStandings.scorerOwnGoals', { team: row.teamName });
    return ['', '', label, String(row.goals), ''];
  });
}
