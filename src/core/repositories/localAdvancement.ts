/**
 * „Weiterkommen festlegen“ ohne Konto (`LocalStorageRepository`; hf-pt8f, @TM-231, @TM-233, @TM-236, @TM-237, @ET-004):
 * derselbe Ablauf und dieselbe Reihenfolge der Ablehnungen wie `set_advancement` (Migration `20261229_001`), reine Funktion
 * auf dem Turnier. Stand und Status der Spiele stehen ohne Konto nur in den Einträgen des Geräts (`localState`); gespeichert
 * werden allein der Eintrag `localAdvance` und die geänderten Seiten der Folgespiele, nie ein Stand oder Status.
 */
import type { Match, Tournament } from '../../types/tournament';
import {
  advancementReason, isPlacementGame, type AdvancementChoice, type AdvancementRejection, type LocalAdvance,
  type SetAdvancementRequest, type SetAdvancementResult,
} from '../models/advancement';
import { isDoubleForfeit } from '../models/forfeit';
import { matchSideTeamId, slotSource, slotTeamId } from '../models/matchSlot';
import { applyEngineOverlay, withAdvancement, type EngineOverlayFields } from '../match/client/applyEngineOverlay';
import { applySlotUpdates, followUpUpdatesWithoutServer } from '../services/koSlotUpdates';
import { isTournamentClosed } from '../services/lifecycle';
import type { LocalChange } from './localGroupCompletion';

type Change = LocalChange<SetAdvancementResult>;
type Details = Omit<Extract<SetAdvancementResult, { status: 'rejected' }>, 'status' | 'code'>;

const rejected = (code: AdvancementRejection, details: Details = {}): Change => ({ result: { status: 'rejected', code, ...details } });

const sameChoice = (match: Match, choice: AdvancementChoice | undefined): boolean =>
  match.advanceTeamId === choice?.teamId && (match.advanceShared === true) === (choice?.shared === true);

/** Das Turnier, wie das Gerät es zeigt: die Einträge dieses Spiels und seiner Folgespiele darübergelegt. */
function shownOf(tournament: Tournament, localState: ReadonlyMap<string, EngineOverlayFields>): Tournament {
  const overlays = new Map(tournament.matches.flatMap((match) => {
    const fields = localState.get(match.id);
    return fields === undefined ? [] : [[match.id, withAdvancement(fields, match, true)] as const];
  }));
  return applyEngineOverlay(tournament, overlays);
}

/** Ein begonnenes Folgespiel, dessen Seite aus diesem Spiel mit der neuen Wahl ein anderes Team bekäme (@TM-079, @TM-159). */
function blockingFollowUp(tournament: Tournament, match: Match, teamId: string): string | undefined {
  const other = matchSideTeamId(match, 'A') === teamId ? matchSideTeamId(match, 'B') : matchSideTeamId(match, 'A');
  return tournament.matches
    .filter((follow) => follow.id !== match.id && !['scheduled', 'waiting', undefined].includes(follow.matchStatus)
      && [follow.slotA, follow.slotB].some((slot) => {
        const source = slotSource(slot);
        return source?.kind === 'matchResult' && source.matchId.toLowerCase() === match.id.toLowerCase()
          && slotTeamId(slot) !== (source.role === 'winner' ? teamId : other);
      }))
    .map((follow) => follow.id)
    .sort()[0];
}

export function applySetAdvancement(tournament: Tournament, request: SetAdvancementRequest): Change {
  const { matchId, choice, localState, expected } = request;
  const shared = choice.shared === true;
  if (shared === (choice.teamId !== undefined)) {
    return rejected('INVALID_INPUT');
  }
  const reason = advancementReason(request.reason);
  if (reason === undefined) {
    return rejected('REASON_REQUIRED');
  }
  if (isTournamentClosed(tournament)) {
    return rejected('TOURNAMENT_FINISHED');
  }
  const own = localState?.get(matchId);
  const match = localState === undefined ? undefined : shownOf(tournament, localState).matches.find((m) => m.id === matchId);
  if (localState === undefined || own === undefined || match === undefined) {
    throw new Error(`Weiterkommen festlegen: Einträge zu Spiel ${matchId} nicht lesbar`);
  }
  if (match.isFinal !== true || match.matchStatus !== 'finished' || !isDoubleForfeit(match)) {
    return rejected('NOT_APPLICABLE');
  }
  if (shared && !isPlacementGame(match)) {
    return rejected('SHARE_NOT_ALLOWED');
  }
  const sides = [matchSideTeamId(match, 'A'), matchSideTeamId(match, 'B')];
  if (shared ? sides.includes(undefined) : !sides.includes(choice.teamId)) {
    return rejected('TEAM_NOT_IN_MATCH');
  }
  const removed = tournament.teams.filter((team) => team.isRemoved === true).map((team) => team.id)
    .filter((id) => sides.some((side) => side === id)).sort()[0];
  if (removed !== undefined) {
    return rejected('TEAM_REMOVED', { teamId: sides.find((side) => side === removed) });
  }
  if (sameChoice(match, choice)) {
    return { result: { status: 'ok', alreadyApplied: true } };
  }
  if (!sameChoice(match, expected)) {
    return rejected('DECIDED_ELSEWHERE', {
      ...(match.advanceTeamId === undefined ? {} : { teamId: match.advanceTeamId }), shared: match.advanceShared === true,
    });
  }
  const shown = shownOf(tournament, localState);
  const blocking = choice.teamId === undefined ? undefined : blockingFollowUp(shown, match, choice.teamId);
  if (blocking !== undefined) {
    return rejected('FOLLOW_UP_STARTED', { matchId: blocking });
  }
  const decided: Tournament = {
    ...shown,
    matches: shown.matches.map((m): Match => (m.id !== matchId ? m
      : { ...m, advanceTeamId: choice.teamId, advanceShared: shared ? true : undefined })),
  };
  const updates = followUpUpdatesWithoutServer(decided, [matchId]);
  const localAdvance: LocalAdvance = choice.teamId === undefined
    ? { shared: true, reason, forfeitEventId: own.doubleForfeitId ?? '' }
    : { teamId: choice.teamId, reason, forfeitEventId: own.doubleForfeitId ?? '' };
  const stored = applySlotUpdates(tournament, updates);
  return {
    tournament: { ...stored, matches: stored.matches.map((m) => (m.id === matchId ? { ...m, localAdvance } : m)) },
    result: { status: 'ok', alreadyApplied: false },
  };
}
