/**
 * @W3-057: Bei „Teams pfeifen“ ist die Schiedsrichter-Nummer der Platz in der Teamliste (ab 1). Wird ein Team ganz aus der
 * Liste gelöscht, rücken die dahinter auf; die Nummern rücken mit, die des gelöschten Teams entfällt. Bei „Veranstalter“
 * zählt die Nummer keine Teams und bleibt. Rein, ohne React.
 */
import type { Match, RefereeConfig } from '../types/tournament';

export function renumberTeamReferees(
  matches: Match[],
  config: RefereeConfig | undefined,
  removedIndex: number,
): { matches: Match[]; refereeConfig: RefereeConfig | undefined } {
  if (config?.mode !== 'teams') {
    return { matches, refereeConfig: config };
  }
  const removed = removedIndex + 1;
  const next = (referee: number): number | undefined => {
    if (referee === removed) { return undefined; }
    return referee > removed ? referee - 1 : referee;
  };
  const manual = config.manualAssignments;
  return {
    matches: matches.map((match) => (match.referee === undefined ? match : { ...match, referee: next(match.referee) })),
    refereeConfig: manual === undefined ? config : {
      ...config,
      manualAssignments: Object.fromEntries(Object.entries(manual).flatMap(([matchId, referee]) => {
        const moved = next(referee);
        return moved === undefined ? [] : [[matchId, moved] as const];
      })),
    },
  };
}
