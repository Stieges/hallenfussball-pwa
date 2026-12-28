/** Folge der Wahl in einem Satz („DJK Berg steht im Finale, FC Nord im Spiel um Platz 3.“). */
import type { AdvancementChoice } from '../../core/models/advancement';
import { advancementOutcome, type AdvancementGame } from '../../core/services/openAdvancements';
import { teamDisplayName } from '../../core/view/originText';
import type { Tournament } from '../../types/tournament';
import { folgenImSpiel, type HinweisT } from '../folgenhinweise/model/hinweisText';

export function outcomeText(tournament: Tournament, game: AdvancementGame, choice: AdvancementChoice, t: HinweisT): string | null {
  const outcome = advancementOutcome(tournament, game, choice);
  const name = (id: string): string => teamDisplayName(tournament.teams, id);
  if (outcome.kind === 'shared') {
    return t('tournament:advancement.shared', { place: outcome.place });
  }
  if (outcome.kind === 'places') {
    return t('tournament:advancement.places', { first: name(outcome.first), second: name(outcome.second), place: outcome.place, next: outcome.place + 1 });
  }
  const [a, b] = [outcome.advancing, outcome.other].flatMap((side) => {
    const target = tournament.matches.find((match) => match.id === side.matchIds[0]);
    return target === undefined ? [] : [{ team: name(side.teamId), where: folgenImSpiel(target, t) }];
  });
  if (a === undefined) {
    return null;
  }
  return b === undefined
    ? t('tournament:advancement.followOne', { a: a.team, whereA: a.where })
    : t('tournament:advancement.followBoth', { a: a.team, whereA: a.where, b: b.team, whereB: b.where });
}
