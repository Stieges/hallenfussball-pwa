/**
 * Welche Teams zählen: ein entferntes Team (`isRemoved`) bekommt keinen Platz (@ET-058, @ET-074), seine Spiele bleiben.
 * Eine Quelle für Endstand und PDF. Rein.
 */
import type { Team } from '../../types/tournament';

export const isRemovedTeam = (team: Pick<Team, 'isRemoved'>): boolean => team.isRemoved === true;

export const activeTeams = <T extends Pick<Team, 'isRemoved'>>(teams: readonly T[]): T[] => teams.filter((team) => !isRemovedTeam(team));
