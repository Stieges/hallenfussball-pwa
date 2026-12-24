/**
 * useKoResolutionAfterAck (A-08f3e2 Fixrunde 1, I-1; H-2): besetzt die K.-o.-Plätze, sobald der Server einen
 * Spielplan-Eintrag angenommen hat -- unabhängig vom Spielplan-Tab. Eingebunden in `useTournamentManager`
 * (immer gemountet, solange das Turnier offen ist). Die wartenden Einträge liegen in `koResolutionQueue`
 * (Gerätespeicher), damit Tab-Wechsel und Neuladen nichts verlieren.
 * Angenommen (`acked`/`confirmed`) + Spiel beendet → Slot-Updates (idempotent); abgelehnt → keine Auflösung.
 * @TM-166/@TM-167: Im Konto (`fillOnServer` gesetzt) rechnet das Gerät nie mit seiner Anzeige, sondern prüft am Server.
 * Der Eintrag bleibt vorgemerkt, bis das gelingt; neue Versuche nach 5 s mit wachsendem Abstand, bei Netzrückkehr sofort.
 */
import { useCallback, useEffect, useRef } from 'react';
import type { Tournament } from '../types/tournament';
import type { MatchUpdate } from '../core/models/types';
import type { MatchEngineContextValue } from '../features/match-engine/matchEngineContextInstance';
import { useMatchEngineContextOptional } from '../features/match-engine/useMatchEngineContext';
import { buildValidMatches } from './engineMatchModel';
import { readKoQueue, removeFromKoQueue, subscribeKoQueue, type KoAwaitedEntry } from './koResolutionQueue';
import { slotUpdatesAfterResult, withEngineResult } from './koSlotResolution';
import { isKoPredecessor } from '../core/services/koSlotUpdates';

const RETRY_FIRST_MS = 5_000;
const RETRY_MAX_MS = 60_000;

interface Retry {
  tried: Set<string>;
  failures: number;
  notBefore: number;
  timer: ReturnType<typeof setTimeout> | undefined;
}

const freshRetry = (): Retry => ({ tried: new Set(), failures: 0, notBefore: 0, timer: undefined });

type EntryState = 'pending' | 'accepted' | 'rejected';

async function entryState(context: MatchEngineContextValue, awaited: KoAwaitedEntry): Promise<EntryState> {
  const copy = await context.store.load(context.accountId, awaited.matchId);
  if (!copy || copy.rejected.some((rejected) => rejected.event.id === awaited.eventId)) {
    return 'rejected';
  }
  if (copy.pending.some((event) => event.id === awaited.eventId)) {
    return 'pending';
  }
  return [...copy.acked, ...copy.confirmed].some((event) => event.id === awaited.eventId) ? 'accepted' : 'rejected';
}

export function useKoResolutionAfterAck(
  tournament: Tournament | null,
  onSlotUpdates: (updates: MatchUpdate[]) => void,
  fillOnServer?: () => Promise<void>,
): void {
  const context = useMatchEngineContextOptional();
  const tournamentRef = useRef(tournament);
  tournamentRef.current = tournament;
  const running = useRef(false);
  const again = useRef(false);
  const fillRef = useRef(fillOnServer);
  fillRef.current = fillOnServer;
  const retry = useRef<Retry>(freshRetry());
  const checkRef = useRef<() => void>(() => undefined);

  const verifyOnServer = useCallback(async (accountId: string, tournamentId: string, eventIds: Set<string>, fill: () => Promise<void>): Promise<void> => {
    const state = retry.current;
    // Ein Dauerfehler löst keine Flut aus: Meldungen der Engine warten den Abstand ab, nur ein neuer Eintrag nicht.
    if (Date.now() < state.notBefore && [...eventIds].every((id) => state.tried.has(id))) {
      return;
    }
    eventIds.forEach((id) => state.tried.add(id));
    clearTimeout(state.timer);
    try {
      await fill();
      state.failures = 0;
      state.notBefore = 0;
      removeFromKoQueue(accountId, tournamentId, eventIds);
    } catch {
      const delay = Math.min(RETRY_FIRST_MS * 2 ** state.failures, RETRY_MAX_MS);
      state.failures += 1;
      state.notBefore = Date.now() + delay;
      if (retry.current === state) {
        // Der Zeitgeber ist der Abstand: eine inzwischen zurückgestellte Uhr darf den Versuch nicht ausfallen lassen.
        state.timer = setTimeout(() => { state.notBefore = 0; checkRef.current(); }, delay);
      }
    }
  }, []);

  const checkOnce = useCallback(async (): Promise<void> => {
    const current = tournamentRef.current;
    if (!current || !context) {
      return;
    }
    const fill = fillRef.current;
    const done = new Set<string>();
    const toVerify = new Set<string>();
    let resolved = current;
    let accepted = false;
    for (const awaited of readKoQueue(context.accountId, current.id)) {
      const state = await entryState(context, awaited);
      if (state === 'pending') {
        continue;
      }
      const entry = buildValidMatches(current).find((candidate) => candidate.matchId === awaited.matchId);
      if (state === 'rejected' || !entry || (fill && !isKoPredecessor(current.matches, awaited.matchId))) {
        done.add(awaited.eventId);
        continue;
      }
      if (!context.engine.view(entry.matchId)) {
        await context.engine.ensureMatch(entry.matchId, entry.ctx, current.id);
      }
      const view = context.engine.view(entry.matchId);
      const finished = view?.result.state.status === 'finished';
      if (finished && fill) {
        toVerify.add(awaited.eventId);
        continue;
      }
      done.add(awaited.eventId);
      if (finished) {
        resolved = withEngineResult(resolved, entry, view);
        accepted = true;
      }
    }
    if (done.size > 0) {
      removeFromKoQueue(context.accountId, current.id, done);
    }
    const updates = accepted ? slotUpdatesAfterResult(resolved) : [];
    if (updates.length > 0) {
      onSlotUpdates(updates);
    }
    if (fill && toVerify.size > 0) {
      await verifyOnServer(context.accountId, current.id, toVerify, fill);
    }
  }, [context, onSlotUpdates, verifyOnServer]);

  // Ein Lauf zur Zeit; Anstöße währenddessen ergeben genau einen weiteren Lauf.
  const check = useCallback(async (): Promise<void> => {
    if (running.current) {
      again.current = true;
      return;
    }
    running.current = true;
    try {
      do {
        again.current = false;
        await checkOnce().catch(() => undefined);
      } while (again.current);
    } finally {
      running.current = false;
    }
  }, [checkOnce]);

  const tournamentId = tournament?.id;
  useEffect(() => {
    if (!context || !tournamentId) {
      return undefined;
    }
    // Hier und nicht beim Rendern: die Aufräumfunktion des vorigen Laufs käme danach und schaltete den Zeitgeber stumm.
    checkRef.current = () => { void check(); };
    void check();
    const stopEngine = context.engine.subscribe(() => { void check(); });
    const stopQueue = subscribeKoQueue((id) => { if (id === tournamentId) { void check(); } });
    const onOnline = (): void => {
      retry.current.failures = 0;
      retry.current.notBefore = 0;
      void check();
    };
    window.addEventListener('online', onOnline);
    return () => {
      stopEngine();
      stopQueue();
      window.removeEventListener('online', onOnline);
      clearTimeout(retry.current.timer);
      retry.current = freshRetry();
      checkRef.current = () => undefined;
    };
  }, [context, tournamentId, check]);
}
