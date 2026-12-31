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

/** Angepfiffen oder mit Stand: Ein solches Spiel behält seinen Schiedsrichter. Abgesetzt oder wartend zählt nicht. */
const wasKickedOff = (match: Match): boolean =>
  match.matchStatus === 'running' || match.matchStatus === 'paused' || match.matchStatus === 'finished'
  || match.scoreA !== undefined || match.scoreB !== undefined || (match.events?.length ?? 0) > 0;

/**
 * @W3-057: Ein Team, das als entfernt in der Liste bleibt, pfeift kein noch nicht angepfiffenes Spiel mehr, auch nicht per
 * Wahl von Hand. Die Liste bleibt gleich lang, andere Nummern verrutschen nicht. Nur „Teams pfeifen“.
 */
export function releaseTeamReferee(
  matches: Match[],
  config: RefereeConfig | undefined,
  removedIndex: number,
): { matches: Match[]; refereeConfig: RefereeConfig | undefined } {
  if (config?.mode !== 'teams') {
    return { matches, refereeConfig: config };
  }
  const removed = removedIndex + 1;
  const keeps = new Set(matches.filter(wasKickedOff).map((match) => match.id));
  const manual = config.manualAssignments;
  return {
    matches: matches.map((match) => (match.referee === removed && !keeps.has(match.id) ? { ...match, referee: undefined } : match)),
    refereeConfig: manual === undefined ? config : {
      ...config,
      manualAssignments: Object.fromEntries(Object.entries(manual).filter(([matchId, referee]) => referee !== removed || keeps.has(matchId))),
    },
  };
}
