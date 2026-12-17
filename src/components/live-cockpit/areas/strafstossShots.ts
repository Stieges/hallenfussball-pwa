import type { PhaseShootout } from '../../../core/match/client/phaseView';
import type { PenaltyShot } from '../components/Tiebreaker/PenaltyShootoutDialog';

/** Die Schusstabelle des Dialogs aus der Engine-Ansicht: Runde i = der i-te Schuss je Team. */
export function shotsOf(shootout: PhaseShootout | null, homeId: string, awayId: string): PenaltyShot[] {
  const eigene = (id: string, team: 'home' | 'away'): PenaltyShot[] => (shootout?.results[id] ?? []).map((scored, i) => ({ round: i + 1, team, scored }));
  return [...eigene(homeId, 'home'), ...eigene(awayId, 'away')];
}

export interface StrafstossEintrag { scored: boolean; team: string; nummer?: number }

/** Die Einträge für die Liste („Treffer FC Nord, #7“) in der Reihenfolge der Schüsse (@SL-103); die Beschriftung setzt die Fläche (i18n). */
export function eintraegeOf(
  shootout: PhaseShootout | null,
  match: { homeTeam: { id: string; name: string }; awayTeam: { id: string; name: string } },
): StrafstossEintrag[] {
  return (shootout?.entries ?? []).map((kick) => ({
    scored: kick.scored,
    team: kick.teamId === match.homeTeam.id ? match.homeTeam.name : match.awayTeam.name,
    ...(kick.shooterNumber !== undefined ? { nummer: kick.shooterNumber } : {}),
  }));
}
