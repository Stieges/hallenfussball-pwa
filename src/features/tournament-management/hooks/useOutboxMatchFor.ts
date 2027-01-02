/** Spiel und Teams zu einem abgelehnten Spieleintrag (M-4, @AE-023). Aus `EngineOutboxHeaderStatus` herausgelöst. */
import { useCallback, useMemo } from 'react';
import { minutenRegelnOf } from '../../../core/view/tournamentView';
import { buildValidMatches } from '../../../hooks/engineMatchModel';
import type { Tournament } from '../../../types/tournament';
import type { EventMatch } from '../../collaboration/outbox/rejectionText';

export function useOutboxMatchFor(tournament: Tournament): (matchId: string) => EventMatch | undefined {
  const matches = useMemo(() => new Map(buildValidMatches(tournament).map((entry) => [entry.matchId, entry])), [tournament]);
  return useCallback((matchId: string): EventMatch | undefined => {
    const entry = matches.get(matchId);
    if (entry === undefined) {
      return undefined;
    }
    // Regeln der Spielminute aus den Turnier-Einstellungen: dieselbe Minute wie im Cockpit (@AE-023)
    const match = tournament.matches.find((m) => m.id.toLowerCase() === matchId.toLowerCase());
    return {
      number: entry.meta.number, home: entry.meta.homeTeam.name, away: entry.meta.awayTeam.name, teamAId: entry.ctx.teamAId, teamBId: entry.ctx.teamBId,
      ...(match === undefined ? {} : { minutenRegeln: minutenRegelnOf(match, tournament) }),
    };
  }, [matches, tournament]);
}
