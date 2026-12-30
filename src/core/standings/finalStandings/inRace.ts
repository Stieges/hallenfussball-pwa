/**
 * Wer ist im vorläufigen Endstand noch im Rennen (@ET-088, @ET-089)? Kein verlorenes Spiel der Finalrunde und
 * a) als bekannte Mannschaft in einem Spiel, das noch zu Platz 1 bis 4 führt (K.-o.-Runden, Finale, Spiel um Platz 3), oder
 * b) in einer Gruppe, aus der in diesen Spielen noch ein Platz offen ist („Zweiter Gruppe B“). Lässt sich ein Platzhalter
 *    keiner Gruppe zuordnen, gilt das für alle Gruppen.
 * Spiele um Platz 5 und tiefer zählen nicht. Sind alle Spiele der Finalrunde entschieden, ist niemand mehr im Rennen.
 * Wer schon eine Zeile aus einem Platzierungsspiel hat, nimmt der Aufrufer heraus. Rein, ohne React.
 */
import { getMatchWinner, isFinalMatchDecided } from '../../../utils/calculations';
import { FINAL_TYPE_RANKS } from '../../../utils/openPlacements';
import { matchTeamIds } from '../../models/matchSlot';
import { groupKeyOf } from '../../models/standingsGroups';
import type { Match } from '../../../types/tournament';
import type { FinalStandingsTournament } from './index';

/** Führt das Spiel noch zu Platz 1 bis 4? Ohne Platzierungsart: K.-o.-Runde. */
const leadsToTopFour = (match: Match): boolean =>
  match.finalType === undefined || (FINAL_TYPE_RANKS[match.finalType]?.[0] ?? 1) <= 3;

/** Gruppen, aus denen in diesen Spielen noch ein Platz offen ist. Ein Verweis auf ein Spiel nennt keine Gruppe. */
function openGroups(matches: readonly Match[], groups: ReadonlySet<string>): Set<string> {
  return new Set(matches.flatMap((match) => [match.slotA, match.slotB]).flatMap((slot) => {
    if (slot.kind !== 'pending' || slot.source.kind === 'matchResult') {
      return [];
    }
    const group = slot.source.kind === 'groupRank' ? groupKeyOf(slot.source.group) : undefined;
    return group !== undefined && groups.has(group) ? [group] : [...groups];
  }));
}

export function teamsInRace(t: Pick<FinalStandingsTournament, 'teams' | 'matches'>): Set<string> {
  const finals = t.matches.filter((match) => match.isFinal === true);
  if (finals.every(isFinalMatchDecided)) {
    return new Set();
  }
  const leading = finals.filter(leadsToTopFour);
  const open = openGroups(leading, new Set(t.teams.map((team) => groupKeyOf(team.group))));
  const racing = new Set<string>([
    ...leading.flatMap(matchTeamIds),
    ...t.teams.filter((team) => open.has(groupKeyOf(team.group))).map((team) => team.id),
  ]);
  finals.flatMap((match) => getMatchWinner(match)?.loser ?? []).forEach((loser) => racing.delete(loser));
  return racing;
}
