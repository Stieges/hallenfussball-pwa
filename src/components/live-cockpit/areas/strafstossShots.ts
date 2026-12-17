import type { PhaseShootout } from '../../../core/match/client/phaseView';
import type { PenaltyShot } from '../components/Tiebreaker/PenaltyShootoutDialog';

/** Die Schusstabelle des Dialogs aus der Engine-Ansicht: Runde i = der i-te Schuss je Team. */
export function shotsOf(shootout: PhaseShootout | null, homeId: string, awayId: string): PenaltyShot[] {
  const eigene = (id: string, team: 'home' | 'away'): PenaltyShot[] => (shootout?.results[id] ?? []).map((scored, i) => ({ round: i + 1, team, scored }));
  return [...eigene(homeId, 'home'), ...eigene(awayId, 'away')];
}
