/**
 * Spiele, die ein Hinweis zu Wahlen von Hand nennt: „Team 1 – Team 2“, bei offenen Seiten der Finalrunde die
 * Bezeichnung des Spiels. `null` = nicht auflösbar; dann nennt der Hinweis nur die Zahl.
 */
import type { Match, Team } from '../../../types/tournament';
import { slotTeamId } from '../../../core/models/matchSlot';

type Teams = ReadonlyArray<Pick<Team, 'id' | 'name'>>;

function gameName(a: unknown, b: unknown, label: unknown, teams: Teams): string | null {
  const nameOf = (id: unknown): string | undefined => teams.find((team) => team.id === id)?.name;
  const [first, second] = [nameOf(a), nameOf(b)];
  if (first && second) { return `${first} – ${second}`; }
  const open = !a || !b;
  return open && typeof label === 'string' && label ? label : null;
}

/** Aus dem Schlüssel einer gemerkten Wahl (`handReferees.ts`: Phase, Gruppe, Art, Bezeichnung, Team, Team). */
export function handGameName(game: string, teams: Teams): string | null {
  const parts = JSON.parse(game) as unknown[];
  return gameName(parts[4], parts[5], parts[3], teams);
}

export const matchGameName = (match: Match, teams: Teams): string | null =>
  gameName(slotTeamId(match.slotA), slotTeamId(match.slotB), match.label, teams);
