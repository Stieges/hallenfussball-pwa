/**
 * useKoResolutionAfterAck (A-08f3e2 Fixrunde 1, I-1; H-2): besetzt die K.-o.-Plätze, sobald der Server einen
 * Spielplan-Eintrag angenommen hat -- unabhängig vom Spielplan-Tab. Eingebunden in `useTournamentManager`
 * (immer gemountet, solange das Turnier offen ist). Die wartenden Einträge liegen in `koResolutionQueue`
 * (Gerätespeicher), damit Tab-Wechsel und Neuladen nichts verlieren.
 * Angenommen (`acked`/`confirmed`) → Slot-Updates (idempotent); abgelehnt → keine Auflösung. Ohne Konto (kein `fillOnServer`)
 * zählt jeder angenommene Eintrag, auch die Rücknahme (@TM-238): Folgeseiten leeren, neu besetzen oder füllen.
 * @TM-166/@TM-167: Im Konto (`fillOnServer` gesetzt) rechnet das Gerät nie mit seiner Anzeige, sondern prüft am Server.
 * Der Eintrag bleibt vorgemerkt, bis das gelingt; neue Versuche nach 5 s mit wachsendem Abstand, bei Netzrückkehr sofort.
 */
import { useCallback, useEffect, useRef } from 'react';
import type { Tournament } from '../types/tournament';
import type { MatchUpdate } from '../core/models/types';
import type { MatchEngineContextValue } from '../features/match-engine/matchEngineContextInstance';
import { useMatchEngineContextOptional } from '../features/match-engine/useMatchEngineContext';
import { buildValidMatches } from './engineMatchModel';
import { isOpenCheck, readKoQueue, removeFromKoQueue, subscribeKoQueue, type KoAwaitedEntry } from './koResolutionQueue';
import { applySlotUpdates, slotUpdatesAfterResult, withEngineResult } from './koSlotResolution';
import { followUpUpdatesWithoutServer, isKoPredecessor } from '../core/services/koSlotUpdates';
import { readFollowUpViews } from './advancementLocalState';

const RETRY_FIRST_MS = 5_000;
const RETRY_MAX_MS = 60_000;
/** @TM-250: so oft wird eine überschriebene Besetzung sofort neu gerechnet, danach mit Abstand. */
const OVERWRITTEN_AT_ONCE = 3;

interface Retry {
  tried: Set<string>;
  failures: number;
  notBefore: number;
  overwritten: number;
  timer: ReturnType<typeof setTimeout> | undefined;
}

const freshRetry = (): Retry => ({ tried: new Set(), failures: 0, notBefore: 0, overwritten: 0, timer: undefined });

type EntryState = 'pending' | 'accepted' | 'rejected';

async function entryState(context: MatchEngineContextValue, awaited: KoAwaitedEntry): Promise<EntryState> {
  if (isOpenCheck(awaited.eventId)) {
    return context.accountId === 'guest' ? 'accepted' : 'rejected';
  }
  const copy = await context.store.load(context.accountId, awaited.matchId);
  if (!copy || copy.rejected.some((rejected) => rejected.event.id === awaited.eventId)) {
    return 'rejected';
  }
  if (copy.pending.some((event) => event.id === awaited.eventId)) {
    return 'pending';
  }
  return [...copy.acked, ...copy.confirmed].some((event) => event.id === awaited.eventId) ? 'accepted' : 'rejected';
}

/**
 * Ohne Konto steht der Anpfiff eines Folgespiels nur in seiner lokalen Kopie; die Überlagerung lädt sie nach dem Neuladen
 * nebenher. Vor dem Leeren deshalb selbst lesen, sonst verlöre ein laufendes Spiel seine Teams (@TM-159).
 * Nur laden, was noch fehlt: jedes `ensureMatch` meldet sich und stößt den nächsten Lauf an. Ein nicht lesbares Folgespiel
 * gilt für diesen Lauf als angepfiffen (nie leeren) und wird gemeldet, damit der Eintrag vorgemerkt bleibt.
 */
async function withLocalFollowUps(context: MatchEngineContextValue, tournament: Tournament, changed: readonly string[]): Promise<{ state: Tournament; unreadable: boolean }> {
  let state = tournament;
  let unreadable = false;
  for (const follow of await readFollowUpViews(context, tournament, changed)) {
    if (follow.unreadable) {
      unreadable = true;
      state = { ...state, matches: state.matches.map((match) => (match.id === follow.entry.externalId ? { ...match, matchStatus: 'running' } : match)) };
    } else if (follow.view && follow.view.log.length > 0) {
      state = withEngineResult(state, follow.entry, follow.view, context.accountId);
    }
  }
  return { state, unreadable };
}

export function useKoResolutionAfterAck(
  tournament: Tournament | null,
  /** Speichert die Besetzung; liefert den gespeicherten Stand, wenn sie darin nicht (mehr) steht. */
  onSlotUpdates: ((updates: MatchUpdate[]) => void) | ((updates: MatchUpdate[]) => Promise<Tournament | undefined>),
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
  const saveRetry = useRef<Retry>(freshRetry()); // @TM-250: gescheitertes Speichern der Besetzung ohne Server
  const checkRef = useRef<() => void>(() => undefined);
  const checkOnceRef = useRef<() => Promise<void>>(() => Promise.resolve());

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
    // @TM-250: gehört das Turnier nicht mehr zu diesem Lauf, bricht er ab -- nie in ein anderes schreiben oder dort austragen
    const switched = (): boolean => tournamentRef.current?.id !== current.id;
    const fill = fillRef.current;
    const done = new Set<string>();
    const toVerify = new Set<string>();
    let resolved = current;
    const changed: string[] = [];
    const changedEvents: string[] = [];
    // Leeren und Tauschen nur ohne Konto; ein Konto mit lokalem Ersatz-Repository füllt nur offene Seiten (@TM-166)
    const guest = context.accountId === 'guest';
    for (const awaited of readKoQueue(context.accountId, current.id)) {
      const state = await entryState(context, awaited);
      if (switched()) {
        return;
      }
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
      if (!fill && (guest || finished)) {
        // @TM-251: ein Ergebnis ohne Einträge (Altbestand) steht schon am Spiel -- eine leere Kopie darf es nicht verdecken
        if (view?.log.length) {
          resolved = withEngineResult(resolved, entry, view, context.accountId);
        }
        changed.push(entry.externalId);
        changedEvents.push(awaited.eventId);
      }
    }
    let updates: MatchUpdate[] = [];
    if (changed.length > 0 && guest) {
      const followUps = await withLocalFollowUps(context, resolved, changed);
      if (switched()) {
        return;
      }
      updates = followUpUpdatesWithoutServer(followUps.state, changed);
      // erst nach dem Lesen austragen: war ein Folgespiel nicht lesbar, bleibt der Eintrag für den nächsten Anstoß vorgemerkt
      if (followUps.unreadable) {
        changedEvents.forEach((eventId) => done.delete(eventId));
      }
    } else if (changed.length > 0) {
      updates = slotUpdatesAfterResult(resolved);
    }
    if (updates.length > 0) {
      // @TM-250: erst gespeichert, dann ausgetragen -- scheitert es oder verschwindet die Seite, bleibt der Eintrag vorgemerkt
      const state = saveRetry.current;
      clearTimeout(state.timer);
      const later = (): void => {
        const delay = Math.min(RETRY_FIRST_MS * 2 ** state.failures, RETRY_MAX_MS);
        state.failures += 1;
        if (saveRetry.current === state) {
          state.timer = setTimeout(() => { checkRef.current(); }, delay);
        }
      };
      let overwritten: Tournament | undefined;
      try {
        overwritten = (await onSlotUpdates(updates)) as Tournament | undefined;
      } catch (error) {
        later();
        throw error;
      }
      if (switched()) {
        return;
      }
      if (overwritten) {
        // bleibt vorgemerkt; neu gerechnet aus dem gespeicherten Stand (beide Änderungen bleiben: geschrieben werden nur Seiten)
        tournamentRef.current = overwritten;
        if (state.overwritten < OVERWRITTEN_AT_ONCE) {
          state.overwritten += 1;
          again.current = true;
        } else {
          later();
        }
        return;
      }
      state.failures = 0;
      state.overwritten = 0;
      // ein direkt folgender Lauf kommt vor dem Neu-Rendern: er muss die neue Besetzung schon sehen
      tournamentRef.current = applySlotUpdates(tournamentRef.current ?? current, updates);
    }
    if (done.size > 0) {
      removeFromKoQueue(context.accountId, current.id, done);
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
        await checkOnceRef.current().catch(() => undefined); // immer der neueste: ein Turnierwechsel bringt eigene Funktionen mit
      } while (again.current);
    } finally {
      running.current = false;
    }
  }, []);
  checkOnceRef.current = checkOnce;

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
      clearTimeout(saveRetry.current.timer);
      saveRetry.current = freshRetry();
      checkRef.current = () => undefined;
    };
  }, [context, tournamentId, check]);
}
