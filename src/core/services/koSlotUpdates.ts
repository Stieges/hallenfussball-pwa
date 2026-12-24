/**
 * K.-o.-Slot-Updates nach einem Ergebnis als reine Funktionen (A-08f3e2, H-2): nur Slots, nie ein Spielstand.
 * Genutzt vom Gerät ohne Konto (`hooks/koSlotResolution.ts`) und, mit dem Serverstand, vom Konto-Weg (`OfflineRepository`).
 */
import type { Match, Tournament } from '../../types/tournament';
import type { MatchUpdate } from '../models/types';
import { resolveBracketAfterPlayoffMatch } from '../generators';
import { slotSource } from '../models/matchSlot';
import { isTournamentClosed } from './lifecycle';

/**
 * Slot-Updates der K.-o.-Auflösung nach einem Ergebnis; der Resolver schreibt `tournament.matches` neu -- deshalb flache Kopie.
 * GA4 A-13c: Gruppenplätze besetzt ausschließlich „Gruppe abschließen“ (@TM-044: das letzte Gruppenspiel besetzt nichts, @TM-016);
 * hier entstehen nur Slot-Updates mit Herkunft aus einem Spiel (Sieger/Verlierer), nie aus einer Gruppe. Das gilt auch für
 * den Offline-Pfad (`useResultEntryAck`).
 */
export function slotUpdatesAfterResult(tournament: Tournament): MatchUpdate[] {
  const working: Tournament = { ...tournament };
  const before = new Map(tournament.matches.map((match) => [match.id, match]));
  const ids = new Set<string>();
  const bracket = resolveBracketAfterPlayoffMatch(working);
  if (bracket?.wasResolved) {
    bracket.updatedMatchIds.forEach((id) => ids.add(id));
  }
  return [...ids].flatMap((id) => {
    const resolved = working.matches.find((m) => m.id === id);
    const old = before.get(id);
    if (!resolved) {
      return [];
    }
    // C-KO-RUECKFALL-SCHREIBT-GELEERTE-SEITE (@TM-155): nur die in diesem Lauf neu aufgelösten Seiten senden. Eine
    // unveränderte Seite kann der Server inzwischen geleert haben (wenn sich kein Sieger mehr ergibt); sie zurückzuschreiben hieße,
    // ein veraltetes Team wieder einzusetzen. Fehlt der Schlüssel, bleibt die Seite beim Schreiben unberührt.
    const update: MatchUpdate = { id };
    if (!old || !sameSlot(old.slotA, resolved.slotA)) {
      update.slotA = resolved.slotA;
    }
    if (!old || !sameSlot(old.slotB, resolved.slotB)) {
      update.slotB = resolved.slotB;
    }
    return update.slotA || update.slotB ? [update] : [];
  });
}

function sameSlot(a: Match['slotA'], b: Match['slotA']): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Übernimmt Slot-Updates in ein Turnier (lokaler Stand nach dem Speichern). */
export function applySlotUpdates(tournament: Tournament, updates: readonly MatchUpdate[]): Tournament {
  const byId = new Map(updates.map((update) => [update.id, update]));
  return {
    ...tournament,
    matches: tournament.matches.map((match) => {
      const update = byId.get(match.id);
      if (!update || (!update.slotA && !update.slotB)) {
        return match;
      }
      return { ...match, slotA: update.slotA ?? match.slotA, slotB: update.slotB ?? match.slotB };
    }),
  };
}

/** Ist das Spiel Vorgänger mindestens einer Finalrunden-Seite? Sonst gibt es nach seinem Ergebnis nichts nachzusehen. */
export function isKoPredecessor(matches: readonly Match[], matchId: string): boolean {
  const wanted = matchId.toLowerCase();
  return matches.some((match) => match.isFinal && [slotSource(match.slotA), slotSource(match.slotB), match.originA, match.originB]
    .some((source) => source?.kind === 'matchResult' && source.matchId.toLowerCase() === wanted));
}

/**
 * @TM-166/@TM-167: Slot-Updates NUR aus dem frisch gelesenen Serverstand. Hat der Server besetzt oder geleert, ergibt sich
 * nichts. Wie am Server (`match_engine.knockout_winner_side`) zählt nur ein BEENDETES Vorgängerspiel -- ein angesetztes mit
 * altem Spielstand nicht. Nach dem Abschluss besetzt niemand mehr.
 */
export function serverKoSlotUpdates(server: Tournament): MatchUpdate[] {
  if (isTournamentClosed(server)) {
    return [];
  }
  const finished = new Set(server.matches.filter((match) => match.matchStatus === 'finished').map((match) => match.id));
  const fromFinished = (slot: Match['slotA'] | null | undefined): slot is Match['slotA'] => {
    const source = slot && slotSource(slot);
    return source?.kind === 'matchResult' && finished.has(source.matchId);
  };
  return slotUpdatesAfterResult(server).flatMap(({ id, slotA, slotB }) => {
    const update: MatchUpdate = { id };
    if (fromFinished(slotA)) {
      update.slotA = slotA;
    }
    if (fromFinished(slotB)) {
      update.slotB = slotB;
    }
    return update.slotA || update.slotB ? [update] : [];
  });
}
