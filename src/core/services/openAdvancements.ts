/**
 * Festlegungen der Finalrunde (hf-pt8f, @TM-062, @TM-231 bis @TM-234, @ET-004, @ET-006): die eine Quelle dafür, für
 * welche Spiele die Turnierleitung das Weiterkommen bzw. die Plätze festlegt. Taste am Spiel, Offene Punkte und
 * Abschluss-Liste lesen alle hier. Eingabe ist das Turnier, wie das Gerät es zeigt (mit den Einträgen darübergelegt).
 * Rein, ohne React.
 */
import type { Match, Tournament } from '../../types/tournament';
import { isFinalMatchDecided } from '../../utils/calculations';
import { FINAL_TYPE_RANKS } from '../../utils/openPlacements';
import { isPlacementGame, type AdvancementChoice } from '../models/advancement';
import { isDoubleForfeit } from '../models/forfeit';
import { matchSideTeamId, slotSource, slotTeamId } from '../models/matchSlot';
import type { TeamId } from '../models/schemas/MatchSlotSchema';
import { isNotStarted } from './koSlotUpdates';

/** `advance` = wer kommt weiter; `places` = Platzierungsspiel oder Finale, es geht um die Plätze. */
export type AdvancementTask = 'advance' | 'places';

/** Was die Ableitung vom Turnier braucht. */
type AdvancementSource = Pick<Tournament, 'matches' | 'teams'>;

export interface AdvancementGame {
  match: Match;
  task: AdvancementTask;
  teamIds: [TeamId, TeamId];
  /** Oberer Platz des Spiels (1, 3, 5, 7); nur bei `places`. */
  place?: number;
  /** „Platz teilen“ anbieten (@ET-006: nie im Finale). */
  canShare: boolean;
  decided: boolean;
  /** Teams, die sich nicht wählen lassen, je mit dem begonnenen Folgespiel, das sonst ein anderes Team bekäme (@TM-079). */
  blocked: Partial<Record<TeamId, string>>;
  /** Gesetzt, wenn keine Wahl mehr etwas ändern darf: dann ist der Dialog nur zum Lesen (@TM-233). */
  startedFollowUpId?: string;
  /** Ein entferntes Team steht im Spiel: jede Wahl würde abgelehnt, deshalb wird nichts angeboten (@ET-075). */
  removedTeamId?: TeamId;
}

export type AdvancementOutcome =
  | { kind: 'followUps'; advancing: { teamId: TeamId; matchIds: string[] }; other: { teamId: TeamId; matchIds: string[] } }
  | { kind: 'places'; first: TeamId; second: TeamId; place: number }
  | { kind: 'shared'; place: number };

export interface FollowUpSide {
  match: Match;
  slot: Match['slotA'];
  role: 'winner' | 'loser';
}

/** Alle Seiten, die ihr Team aus dem Ergebnis von `matchId` beziehen (offen oder schon besetzt). */
export function followUpSides(matches: readonly Match[], matchId: string): FollowUpSide[] {
  const wanted = matchId.toLowerCase();
  return matches.flatMap((match) => (match.id.toLowerCase() === wanted ? [] : [match.slotA, match.slotB].flatMap((slot) => {
    const source = slotSource(slot);
    return source?.kind === 'matchResult' && source.matchId.toLowerCase() === wanted ? [{ match, slot, role: source.role }] : [];
  })));
}

/**
 * Ein begonnenes Folgespiel, dessen Seite aus diesem Spiel mit `teamId` ein anderes Team bekäme (@TM-079, @TM-159).
 * Dieselbe Regel wie in `set_advancement`; „Platz teilen“ hat keine Folgespiele.
 */
export function blockingFollowUp(matches: readonly Match[], match: Match, teamId: string): string | undefined {
  const other = matchSideTeamId(match, 'A') === teamId ? matchSideTeamId(match, 'B') : matchSideTeamId(match, 'A');
  return followUpSides(matches, match.id)
    .filter(({ match: follow, slot, role }) => !isNotStarted(follow) && slotTeamId(slot) !== (role === 'winner' ? teamId : other))
    .map(({ match: follow }) => follow.id)
    .sort()[0];
}

/** Die Festlegung zu einem Spiel – auch eine schon getroffene (zum Ändern). `undefined` = nichts festzulegen. */
export function advancementGame(tournament: AdvancementSource, matchId: string): AdvancementGame | undefined {
  const match = tournament.matches.find((candidate) => candidate.id === matchId);
  if (match?.isFinal !== true || match.matchStatus !== 'finished' || !isDoubleForfeit(match)) {
    return undefined;
  }
  const home = matchSideTeamId(match, 'A');
  const away = matchSideTeamId(match, 'B');
  if (home === undefined || away === undefined) {
    return undefined;
  }
  const place = match.finalType === undefined ? undefined : FINAL_TYPE_RANKS[match.finalType]?.[0];
  const blocked: Partial<Record<TeamId, string>> = {};
  for (const teamId of [home, away]) {
    const blocking = blockingFollowUp(tournament.matches, match, teamId);
    if (blocking !== undefined) {
      blocked[teamId] = blocking;
    }
  }
  // Eine Wahl zählt, wenn sie erlaubt ist und etwas ändert.
  const changeable = (isPlacementGame(match) && match.advanceShared !== true)
    || [home, away].some((teamId) => blocked[teamId] === undefined && teamId !== match.advanceTeamId);
  const startedFollowUpId = changeable ? undefined : Object.values(blocked).sort()[0];
  const removedTeamId = [home, away].find((id) => tournament.teams.some((team) => team.id === id && team.isRemoved === true));
  return {
    match,
    ...(removedTeamId === undefined ? {} : { removedTeamId }),
    task: place === undefined ? 'advance' : 'places',
    teamIds: [home, away],
    ...(place === undefined ? {} : { place }),
    canShare: isPlacementGame(match),
    decided: isFinalMatchDecided(match),
    blocked,
    ...(startedFollowUpId === undefined ? {} : { startedFollowUpId }),
  };
}

/** Noch nicht getroffene Festlegungen, in der Reihenfolge der Spielnummern. */
export function openAdvancements(tournament: AdvancementSource): AdvancementGame[] {
  return tournament.matches
    .flatMap((match) => advancementGame(tournament, match.id) ?? [])
    .filter((game) => !game.decided && game.removedTeamId === undefined)
    .sort((a, b) => (a.match.matchNumber ?? 0) - (b.match.matchNumber ?? 0));
}

/** Was die Wahl bewirkt – für die Vorschau vor dem Bestätigen. */
export function advancementOutcome(tournament: Tournament, game: AdvancementGame, choice: AdvancementChoice): AdvancementOutcome {
  if (choice.shared === true) {
    return { kind: 'shared', place: game.place ?? 0 };
  }
  const other = game.teamIds[0] === choice.teamId ? game.teamIds[1] : game.teamIds[0];
  if (game.place !== undefined) {
    return { kind: 'places', first: choice.teamId, second: other, place: game.place };
  }
  const sides = followUpSides(tournament.matches, game.match.id);
  const into = (role: FollowUpSide['role']): string[] => sides.filter((side) => side.role === role).map((side) => side.match.id);
  return {
    kind: 'followUps',
    advancing: { teamId: choice.teamId, matchIds: into('winner') },
    other: { teamId: other, matchIds: into('loser') },
  };
}
