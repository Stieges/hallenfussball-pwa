import type { PhaseShootout } from '../../../core/match/client/phaseView';
import type { PenaltyShot } from '../components/Tiebreaker/PenaltyShootoutDialog';

/** Die Schüsse des Dialogs aus der Engine-Ansicht: Runde i = der i-te Schuss je Team, mit der Schützennummer, wenn eingetragen (@SL-103). */
export function shotsOf(shootout: PhaseShootout | null, homeId: string, awayId: string): PenaltyShot[] {
  const eigene = (id: string, team: 'home' | 'away'): PenaltyShot[] => {
    const nummern = (shootout?.entries ?? []).filter((e) => e.teamId === id).map((e) => e.shooterNumber);
    return (shootout?.results[id] ?? []).map((scored, i) => ({ round: i + 1, team, scored, ...(nummern[i] !== undefined ? { shooterNumber: nummern[i] } : {}) }));
  };
  return [...eigene(homeId, 'home'), ...eigene(awayId, 'away')];
}
