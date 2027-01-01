/**
 * Vergleichswert der Eingaben, von denen die Zeit-Empfehlung abhängt (@W4-056): ändert er sich, ist ein berechnetes
 * Ergebnis überholt. Er führt auf, was der Planer (`recommendationPlanner.ts`) aus dem Formular liest; Name, Ort,
 * Teamnamen, Punkte oder Schiedsrichter gehören nicht dazu. Rein, ohne React.
 */
import { TournamentCreationService } from '../../../core/services/TournamentCreationService';
import type { Tournament } from '../../../types/tournament';
import type { LockedConstraints } from './smartConfigCalculator';

export function recommendationInputKey(
  entered: Partial<Tournament>, availableHours: number, constraints: LockedConstraints,
): string {
  // Fehlende Angaben zählen wie ihre Vorgabe: das automatische Speichern ergänzt sie, ohne dass jemand etwas ändert
  const form = TournamentCreationService.draftFrom(entered);
  const finals = form.finalsConfig;
  const matches = form.matches ?? [];
  return JSON.stringify([
    availableHours,
    [constraints.teams, constraints.fields, constraints.gameDuration, constraints.breakDuration],
    form.sportId, form.groupSystem, form.numberOfTeams, form.numberOfGroups, form.numberOfFields, form.numberOfRounds,
    form.groupPhaseGameDuration, form.groupPhaseBreakDuration, form.finalRoundGameDuration, form.finalRoundBreakDuration,
    form.breakBetweenPhases, form.gamePeriods, form.halftimeBreak, form.minRestSlots,
    form.openingMode, form.hostTeamIds, form.finals,
    [finals?.preset, finals?.placements, finals?.parallelSemifinals, finals?.parallelQuarterfinals, finals?.parallelRoundOf16],
    (form.teams ?? []).map((team) => [team.id, team.group, team.isRemoved === true]),
    // gespeicherte Spiele entscheiden, wie eine alte Finalrunden-Wahl gelesen wird (@TM-229)
    [matches.length > 0, matches.some((match) => match.phase === 'quarterfinal')],
  ]);
}
