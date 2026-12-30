/**
 * Abgeleitete Wahl der Finalrunde (Record Turniermodi, @TM-229, @TM-004): alte gespeicherte Einstellungen werden beim
 * Erzeugen so gelesen, wie sie bisher gespielt wurden. Die gespeicherte Einstellung bleibt unverändert. Reine Rechnung.
 */
import type { FinalsConfig, FinalsPreset, Match, Tournament } from '../../types/tournament';
import { getUniqueGroups } from '../../utils/groupHelpers';

/** Kleinste Gruppe, die ein Spiel um Platz 5 bzw. 7 braucht. */
const MIN_GROUP_SIZE: ReadonlyArray<readonly [number, number]> = [[5, 3], [7, 4]];

/** Um welche Plätze sich bei dieser Wahl zusätzlich spielen lässt (3, 5, 7). */
export function possiblePlacements(preset: FinalsPreset, groupSizes: readonly number[]): number[] {
  if (preset === 'none' || preset === 'final-only') {
    return [];
  }
  if ((preset !== 'top-4' && preset !== 'all-places') || groupSizes.length !== 2) {
    return [3];
  }
  const smallest = Math.min(...groupSizes);
  return [3, ...MIN_GROUP_SIZE.filter(([, needed]) => smallest >= needed).map(([place]) => place)];
}

export interface EffectiveFinalsChoice {
  config: FinalsConfig;
  /** „top-8“/„top-16“ bei 2 Gruppen wurde bisher als Halbfinale gespielt. */
  fourTeamsSoFar: boolean;
}

export function effectiveFinalsChoice(
  config: FinalsConfig, groupSizes: readonly number[], storedMatches: readonly Match[],
): EffectiveFinalsChoice {
  // `placements` steht nur, wenn jemand die neue Frage ausdrücklich beantwortet hat (auch als leere Liste)
  if (groupSizes.length === 2 && (config.preset === 'top-8' || config.preset === 'top-16') && config.placements === undefined
    && storedMatches.length > 0 && !storedMatches.some((match) => match.phase === 'quarterfinal')) {
    return { config: { ...config, preset: 'top-4' }, fourTeamsSoFar: true };
  }
  if (config.preset === 'all-places' && groupSizes.length >= 2) {
    const possible = possiblePlacements('top-4', groupSizes);
    const placements = (config.placements ?? [3, 5, 7]).filter((place) => possible.includes(place));
    return { config: { ...config, preset: 'top-4', placements }, fourTeamsSoFar: false };
  }
  return { config, fourTeamsSoFar: false };
}

/**
 * Das Turnier mit der abgeleiteten Finalrunde – nur zum Rechnen und Anzeigen, nie speichern (@TM-229, @TM-004).
 * Schätzung, Zusammenfassung, Vorschau, Neu-Planen und Festlegen gehen alle hierüber. Entfernte Teams zählen nicht zur
 * Gruppengröße (@TM-247). Wer mit leerer Spielliste plant, gibt die gespeicherten Spiele als `storedMatches` mit.
 */
export function withEffectiveFinals<T extends Partial<Pick<Tournament, 'finalsConfig' | 'teams' | 'matches'>>>(
  tournament: T, storedMatches: readonly Match[] | undefined = tournament.matches,
): T {
  if (!tournament.finalsConfig) {
    return tournament;
  }
  const teams = (tournament.teams ?? []).filter((team) => !team.isRemoved);
  const sizes = getUniqueGroups(teams).map((group) => teams.filter((team) => team.group === group).length);
  return { ...tournament, finalsConfig: effectiveFinalsChoice(tournament.finalsConfig, sizes, storedMatches ?? []).config };
}
