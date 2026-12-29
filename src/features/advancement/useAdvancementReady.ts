/**
 * Darf schon festgelegt werden (@TM-241)? Die Wertung und die Festlegung sind zwei Schritte: festlegen lässt sich erst,
 * wenn die Wertung verarbeitet ist – mit Konto vom Server bestätigt, ohne Konto nicht mehr in der KO-Warteschlange
 * (sonst leerte der noch wartende Lauf das Folgespiel wieder).
 */
import { useEffect, useReducer } from 'react';
import { GUEST_ACCOUNT_ID } from '../../core/match/client/guestEngineEntries';
import type { ValidMatchEntry } from '../../hooks/engineMatchModel';
import { readKoQueue, subscribeKoQueue, subscribeKoQueueRemoved } from '../../hooks/koResolutionQueue';
import type { MatchEngineContextValue } from '../match-engine/matchEngineContextInstance';

/** So oft wird mit Konto nachgelesen, solange ein Eintrag auf die Bestätigung wartet. */
const CATCH_UP_EVERY_MS = 1500;

export interface AdvancementReady {
  /** Die Einträge des Spiels sind gelesen (oder es gibt keine). */
  loaded: boolean;
  /** Die Wertung ist noch nicht verarbeitet. */
  waiting: boolean;
}

export function useAdvancementReady(
  context: MatchEngineContextValue | null,
  tournamentId: string,
  entry: ValidMatchEntry | undefined,
  online: boolean,
): AdvancementReady {
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const [loaded, markLoaded] = useReducer(() => true, context === null);
  const matchId = entry?.matchId;
  const guest = context?.accountId === GUEST_ACCOUNT_ID;

  useEffect(() => context?.engine.subscribe(redraw), [context]);
  useEffect(() => {
    const stopAdded = subscribeKoQueue(redraw);
    const stopRemoved = subscribeKoQueueRemoved(redraw);
    redraw(); // zwischen dem ersten Zeichnen und dem Abonnieren kann schon ausgetragen worden sein
    return () => { stopAdded(); stopRemoved(); };
  }, []);

  useEffect(() => {
    if (!context || !entry) {
      markLoaded();
      return;
    }
    // ein nicht lesbares Spiel meldet erst das Festlegen (nichts gespeichert, erneut möglich)
    void context.engine.ensureMatch(entry.matchId, entry.ctx, tournamentId).then(markLoaded, markLoaded);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `entry` entsteht bei jedem Zeichnen neu; maßgeblich ist das Spiel (`matchId`)
  }, [context, matchId, tournamentId]);

  const view = context && matchId !== undefined ? context.engine.view(matchId) : null;
  const waiting = context !== null && matchId !== undefined && (guest
    ? readKoQueue(context.accountId, tournamentId).some((awaited) => awaited.matchId === matchId)
    : view !== null && view.log.length > view.confirmedCount);

  useEffect(() => {
    if (!context || guest || matchId === undefined || !waiting || !online) {
      return undefined;
    }
    void context.engine.catchUp(matchId);
    const timer = setInterval(() => { void context.engine.catchUp(matchId); }, CATCH_UP_EVERY_MS);
    return () => { clearInterval(timer); };
  }, [context, guest, matchId, waiting, online]);

  return { loaded, waiting };
}
