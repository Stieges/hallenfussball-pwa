/**
 * Turnier so lesen, wie es beim Server steht (Abschluss, @ET-090, @ET-091). `OfflineRepository` liefert bei gescheitertem
 * frischem Lesen still die lokale Kopie – die gilt hier nicht (`null` = „Prüfung nicht geklappt“).
 */
import type { ITournamentRepository } from '../repositories/ITournamentRepository';
import type { Tournament } from '../../types/tournament';

export async function readServerTournament(repository: Pick<ITournamentRepository, 'get'>, id: string): Promise<Tournament | null> {
  let localCopy = false;
  const tournament = await repository.get(id, { fresh: true, onLocalFallback: () => { localCopy = true; } });
  return localCopy ? null : tournament;
}
