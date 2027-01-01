/**
 * @W3-050: Wahlen von Hand werden über die automatische Zuteilung gelegt, statt vorher in sie einzugehen. Neu besetzt
 * wird nur, was dadurch doppelt würde. @W3-048: „Kein Schiedsrichter“ (`null`) lässt nur dieses Spiel ohne. Die Wahlen
 * wirken nacheinander in der gegebenen Reihenfolge, damit eine weitere Wahl nichts Früheres umwirft. Rein (kein React).
 */
import type { RefereeConfig, Team } from '../../types/tournament';
import { assignReferees } from './refereeAssigner';

/** Spiel-ID → Schiedsrichter-Nummer oder `null` (bewusst keiner). */
export type RefereeChoiceEntry = readonly [matchId: string, referee: number | null];

type PlanMatch = Parameters<typeof assignReferees>[0][number] & { startTime: Date; endTime: Date };

export function assignRefereesWithChoices<T extends PlanMatch>(
  matches: T[],
  teams: Team[],
  config: RefereeConfig,
  choices: readonly RefereeChoiceEntry[],
): T[] {
  const automatic: RefereeConfig = { ...config, manualAssignments: undefined };
  const byId = new Map(matches.map((match) => [match.id, match]));
  const state = new Map(assignReferees(matches, teams, automatic).map((match) => [match.id, match.referee]));
  const chosen = new Set(choices.map(([id]) => id));

  for (const [id, referee] of choices) {
    const target = byId.get(id);
    if (!target) { continue; }
    state.set(id, referee ?? undefined);
    if (referee === null) { continue; }
    const doubled = new Set(matches
      .filter((m) => !chosen.has(m.id) && state.get(m.id) === referee && m.startTime < target.endTime && target.startTime < m.endTime)
      .map((m) => m.id));
    if (doubled.size === 0) { continue; }
    // Nur die doppelten sind offen; alle anderen Zuteilungen gelten als belegt. Spiele ohne bleiben ohne: bei „Teams
    // pfeifen“ spielen ihre Teams aber mit, beim Veranstalter bleiben sie außen vor.
    const input = matches
      .filter((m) => config.mode === 'teams' || doubled.has(m.id) || state.get(m.id) !== undefined)
      .map((m) => ({
        ...m,
        referee: doubled.has(m.id) ? undefined : state.get(m.id),
        noReferee: !doubled.has(m.id) && state.get(m.id) === undefined,
      }));
    for (const match of assignReferees(input, teams, automatic)) {
      if (doubled.has(match.id)) { state.set(match.id, match.referee); }
    }
  }

  return matches.map((match) => {
    const referee = state.get(match.id);
    return referee === undefined ? match : { ...match, referee };
  });
}
