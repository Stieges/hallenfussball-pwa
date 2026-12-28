/** „Bisher: DJK Berg · Olli, 14:05 Uhr · Los“: Person und Zeit nennt nur der Verlauf (mit Konto), ohne Konto nur der Grund. */
import type { Tournament } from '../../types/tournament';
import type { AdvancementGame } from '../../core/services/openAdvancements';
import { teamDisplayName } from '../../core/view/originText';
import { formatClock } from '../tournament-finish/model/finishFormat';

type Translate = (key: string, options?: Record<string, unknown>) => string;

export function previousLine(tournament: Tournament, game: AdvancementGame, t: Translate, language: string): string {
  const { match } = game;
  const shared = match.advanceShared === true;
  const choice = shared ? t('tournament:advancement.previousShared') : teamDisplayName(tournament.teams, match.advanceTeamId ?? '');
  // nur der jüngste Eintrag, und nur, wenn er zur gezeigten Wahl gehört
  const last = [...(tournament.decisionLog ?? [])].reverse().find((entry) => entry.kind === 'set_advancement' && entry.matchId === match.id);
  const logged = last !== undefined && (shared ? last.detail.shared === true : last.detail.teamId === match.advanceTeamId) ? last : undefined;
  const clock = logged === undefined ? null : formatClock(logged.at, language);
  const who = [logged?.actorName, clock === null ? undefined : t('tournament:advancement.at', { time: clock })].filter(Boolean).join(', ');
  const why = logged?.reason ?? match.localAdvance?.reason;
  return t('tournament:advancement.previous', { choice: [choice, who, why].filter(Boolean).join(' · ') });
}
