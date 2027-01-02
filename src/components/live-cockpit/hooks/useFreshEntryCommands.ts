/**
 * useFreshEntryCommands – Nachtrag der Rückennummer (AMEND), Zurücknehmen (RETRACT) und Eigentor gegen den JEDERZEIT frischen Stand
 * der Engine (Aufgabe 3.4, RF3). Die Nummer kommt, wenn das Tor schon gespeichert ist, aber ein neues Rendern die Engine-
 * Ansicht vielleicht noch nicht übernommen hat; deshalb hängt dieser Weg nicht am Render (`useEngineEventEditing`), sondern
 * liest den Stand erst beim Senden (`MatchCommands.submitNow`). Fehler werden gemeldet (Stufe 2), nie still verschluckt.
 * Ohne Engine-Kontext (Altspiel) tut er nichts.
 */
import { useCallback, useMemo } from 'react';
import { LocalStoreFullError, type MatchCommands } from '../../../core/match/client';
import type { MatchContext } from '../../../core/match';
import { sharedMatchCommands } from '../../../features/match-engine/sharedMatchCommands';
import { useMatchEngineContextOptional } from '../../../features/match-engine/useMatchEngineContext';
import { useActorRole } from '../../../hooks/useActorRole';
import { reportEntryFailure } from '../../../hooks/saveFailure';
import type { Uebersetzer } from '../model/cockpitTypes';
import type { NoticeStufe } from './useCockpitNotices';

export interface FreshEntryCommands {
  nummer: (eventId: string, nummer: number) => Promise<void>;
  zuruecknehmen: (eventId: string) => Promise<void>;
  /**
   * @SL-022: Tor zurück und OWN_GOAL in einem Speichervorgang. Ein Fehlschlag wird gemeldet UND geworfen (nichts gespeichert).
   * `null`: kein Engine-Weg (Altspiel).
   */
  eigentor: ((args: { torEventId: string; gegnerTeamId: string; clockMs: number }) => Promise<string | null>) | null;
}

export interface FreshEntryParams {
  tournamentId: string;
  matchId: string | undefined;
  teamAId: string;
  teamBId: string;
  melde: (stufe: NoticeStufe, text: string) => void;
  t: Uebersetzer;
}

export function useFreshEntryCommands({ tournamentId, matchId, teamAId, teamBId, melde, t }: FreshEntryParams): FreshEntryCommands {
  const context = useMatchEngineContextOptional();
  const actor = useActorRole(tournamentId);
  const commands = useMemo(() => (context ? sharedMatchCommands(context) : null), [context]);

  const meldeFehler = useCallback((error: unknown): void => {
    if (reportEntryFailure(tournamentId, error)) { return; }
    melde(2, t(error instanceof LocalStoreFullError ? 'engine.storeFull' : 'engine.invalid'));
  }, [melde, t, tournamentId]);

  const sende = useCallback(async (job: (c: MatchCommands, ctx: MatchContext) => Promise<unknown>): Promise<void> => {
    if (!commands || !matchId) { return; }
    try {
      await job(commands, { matchId: matchId.toLowerCase(), teamAId, teamBId });
    } catch (error) {
      meldeFehler(error);
    }
  }, [commands, matchId, teamAId, teamBId, meldeFehler]);

  const nummer = useCallback(
    (eventId: string, n: number) => sende((c, ctx) => c.amend(ctx.matchId, ctx, actor, eventId, { playerNumber: n }, [])),
    [sende, actor],
  );
  const zuruecknehmen = useCallback(
    (eventId: string) => sende((c, ctx) => c.retract(ctx.matchId, ctx, actor, eventId)),
    [sende, actor],
  );
  const eigentor = useMemo((): FreshEntryCommands['eigentor'] => {
    if (!commands || !matchId) { return null; }
    const ctx: MatchContext = { matchId: matchId.toLowerCase(), teamAId, teamBId };
    return async ({ torEventId, gegnerTeamId, clockMs }) => {
      try {
        return await commands.replaceWithOwnGoal(ctx.matchId, ctx, actor, torEventId, gegnerTeamId.toLowerCase(), { clockMs });
      } catch (error) {
        meldeFehler(error);
        throw error;
      }
    };
  }, [commands, matchId, teamAId, teamBId, actor, meldeFehler]);
  return useMemo(() => ({ nummer, zuruecknehmen, eigentor }), [nummer, zuruecknehmen, eigentor]);
}
