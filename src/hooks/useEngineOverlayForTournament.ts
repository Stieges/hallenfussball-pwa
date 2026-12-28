/**
 * useEngineOverlayForTournament (C3a-2a, W7): ueberlagert JEDE Turnier-Ausgabe von
 * `useTournamentManager` mit dem Engine-Zustand bereits geladener Engine-Spiele -- rein lokal
 * (B3/PC16), kein `syncUp`, kein Versionssprung, keine MutationQueue. Liest NUR den bestehenden
 * `MatchEngine`-Zustand (`engine.view`), ruft selbst NIE `ensureMatch`/`catchUp` (das erledigt
 * `useEngineMatches` im Lesepfad, W3) -- ohne bereits geladene Kopie bleibt ein Spiel unveraendert
 * bei den Rohdaten aus dem Turnier-Repository.
 *
 * Eigene Datei (W11): `useTournamentManager.ts` bindet nur diesen einen Hook ein.
 */
import { useCallback, useRef, useSyncExternalStore, type RefObject } from 'react';
import type { Tournament } from '../types/tournament';
import { applyEngineOverlay, engineOverlayFields, withAdvancement, type EngineOverlayFields } from '../core/match/client';
import { GUEST_ACCOUNT_ID } from '../core/match/client/guestEngineEntries';
import { useMatchEngineContextOptional } from '../features/match-engine/useMatchEngineContext';
import type { MatchEngineContextValue } from '../features/match-engine/matchEngineContextInstance';
import { buildValidMatches } from './useEngineMatches';
import { useEnsureLocalEngineMatches } from '../features/match-engine/useEnsureLocalEngineMatches';

/** externalId (Original-Schreibweise) -> Engine-Ansicht hat TATSAECHLICHEN Inhalt (`log.length > 0`,
 * dasselbe Kriterium wie `computeOverlaidTournament`). Wiederverwendet fuer die Schreibpfad-
 * Absicherung (I3, Nachtrag Fixrunde 1): `handleTournamentUpdate` darf Overlay-Werte fuer genau
 * diese Spiele NIE aus einer (moeglicherweise veralteten) uebergebenen Kopie uebernehmen. */
function overlaidExternalIds(tournament: Tournament, context: MatchEngineContextValue | null): Set<string> {
  const ids = new Set<string>();
  if (!context) {
    return ids;
  }
  for (const entry of buildValidMatches(tournament)) {
    const view = context.engine.view(entry.matchId);
    if (view && view.log.length > 0) {
      ids.add(entry.externalId);
    }
  }
  return ids;
}

/**
 * I3 (Nachtrag Fixrunde 1): liefert -- synchron waehrend des Renderns aktualisiert, OHNE eigenen
 * Zustand/Renderzyklus -- die aktuelle Menge der Engine-kontrollierten Spiel-IDs. Ein Ref statt
 * eines State-Werts: `handleTournamentUpdate` in `useTournamentManager.ts` liest ihn nur beim
 * AUFRUF (nicht als Render-/Effekt-Abhaengigkeit), eine neue Referenz je Render waere hier
 * unschaedlich, aber unnoetig (kein Verbraucher haengt sie in eine Abhaengigkeitsliste).
 */
export function useEngineOverlaidMatchIds(tournament: Tournament | null): RefObject<ReadonlySet<string>> {
  const context = useMatchEngineContextOptional();
  const ref = useRef<ReadonlySet<string>>(new Set());
  ref.current = tournament ? overlaidExternalIds(tournament, context) : new Set();
  return ref;
}

interface OverlayCache {
  tournament: Tournament;
  context: MatchEngineContextValue | null;
  dirty: boolean;
  result: Tournament;
  /** externalIds, die im `result` überlagert sind (I-2: Rückfall auf den Rohstand, wenn eines herausfällt). */
  overlaidIds: ReadonlySet<string>;
}

/**
 * `mergeBase`: die Referenz, gegen die `applyEngineOverlay` auf Aenderung prueft. OHNE dies wuerde
 * JEDE Neuberechnung (jeder `engine.subscribe`-Aufruf, auch fuer ein voellig unveraendertes
 * Ergebnis) staendig gegen die STATISCHEN Rohdaten (`tournament`, die nie neu geladen werden,
 * solange niemand `setTournament` aufruft) vergleichen -- ein einmal ueberlagertes Feld (z. B.
 * `matchStatus: 'running'`) wiche fuer immer vom rohen `'scheduled'` ab und erzeugte bei JEDER
 * Benachrichtigung ein NEUES `tournament`-Objekt (neue `matches`-Array-Referenz), obwohl sich die
 * Projektion seit der letzten Berechnung gar nicht geaendert hat -- ein Endlos-Renderzyklus mit dem
 * Lade-Effekt im Cockpit (dessen Abhaengigkeit `tournament.matches` ist), reproduziert
 * per E2E ("Maximum update depth exceeded"). Der Fix: solange die ROHEN Eingabedaten (`tournament`)
 * unveraendert sind, dient das VORHERIGE Ueberlagerungsergebnis als Vergleichsbasis -- nicht die
 * Rohdaten selbst.
 */
function computeOverlaidTournament(
  tournament: Tournament,
  context: MatchEngineContextValue | null,
  previous: { result: Tournament; overlaidIds: ReadonlySet<string> } | undefined,
): { result: Tournament; overlaidIds: ReadonlySet<string> } {
  if (!context) {
    return { result: tournament, overlaidIds: new Set() };
  }
  const overlays = new Map<string, EngineOverlayFields>();
  // hf-pt8f: die Festlegung rechnet immer aus der gespeicherten Zeile, nie aus dem vorherigen Überlagerungsergebnis
  const raw = new Map(tournament.matches.map((match) => [match.id, match]));
  const withoutAccount = context.accountId === GUEST_ACCOUNT_ID;
  for (const entry of buildValidMatches(tournament)) {
    const view = context.engine.view(entry.matchId);
    // Nur Spiele mit TATSAECHLICHEM Engine-Inhalt ueberlagern (leerer Log waere ohnehin identisch
    // mit den Rohdaten) -- vermeidet, ein rein "scheduled, noch ohne jedes Ereignis" gefuehrtes
    // Spiel unnoetig anzufassen.
    const match = raw.get(entry.externalId);
    if (view && view.log.length > 0 && match) {
      overlays.set(entry.externalId, withAdvancement(engineOverlayFields(view, entry.ctx), match, withoutAccount));
    }
  }
  // A-08f3e2 Fixrunde 1 (I-2): fällt ein Spiel aus der Überlagerung (z. B. sein einziger Eintrag wurde
  // abgelehnt), gilt wieder der Rohstand -- sonst bliebe das abgelehnte Ergebnis in Zeile und Tabelle stehen.
  const shrunk = previous !== undefined && [...previous.overlaidIds].some((id) => !overlays.has(id));
  const base = previous === undefined || shrunk ? tournament : previous.result;
  return { result: applyEngineOverlay(base, overlays), overlaidIds: new Set(overlays.keys()) };
}

export function useEngineOverlayForTournament(tournament: Tournament | null): Tournament | null {
  const context = useMatchEngineContextOptional();
  useEnsureLocalEngineMatches(tournament, context); // A-08f3e3: lokale Kopien mit Einträgen nach dem Neuladen
  const cacheRef = useRef<OverlayCache | null>(null);

  const getSnapshot = useCallback((): Tournament | null => {
    if (!tournament) {
      return tournament;
    }
    const cache = cacheRef.current;
    if (cache && !cache.dirty && cache.tournament === tournament && cache.context === context) {
      return cache.result;
    }
    // Vergleichsbasis nur wiederverwenden, wenn die ROHEN Eingabedaten UND das Konto (Kontext)
    // unveraendert sind (Minor aus dem Review: sonst blieben nach einem Kontowechsel, solange das
    // Roh-Turnier zufaellig dieselbe Referenz behaelt, Werte des ALTEN Kontos stehen).
    const previous = cache?.tournament === tournament && cache.context === context ? cache : undefined;
    const { result, overlaidIds } = computeOverlaidTournament(tournament, context, previous);
    cacheRef.current = { tournament, context, dirty: false, result, overlaidIds };
    return result;
  }, [tournament, context]);

  const subscribe = useCallback(
    (onStoreChange: () => void) => {
      if (!context) {
        return () => undefined;
      }
      return context.engine.subscribe(() => {
        const cache = cacheRef.current;
        if (cache) {
          cache.dirty = true;
        }
        onStoreChange();
      });
    },
    [context],
  );

  return useSyncExternalStore(subscribe, getSnapshot);
}
