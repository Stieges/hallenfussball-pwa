/**
 * K.-o.-Slot-Updates nach einem Ergebnis als reine Funktionen (A-08f3e2, H-2): nur Slots, nie ein Spielstand.
 * Genutzt vom Gerät ohne Konto (`hooks/koSlotResolution.ts`) und, mit dem Serverstand, vom Konto-Weg (`OfflineRepository`).
 */
import type { Match, Tournament } from '../../types/tournament';
import type { MatchUpdate } from '../models/types';
import { resolveBracketAfterPlayoffMatch } from '../generators';
import { isAutoResolvedSlot, pendingSlot, resolveSlot, slotSource, slotTeamId } from '../models/matchSlot';
import { getMatchWinner } from '../../utils/calculations';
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

/** @TM-250: Stehen die Seiten aus `updates` im Turnier? Maßgeblich ist das Team der Seite (offen = keines). */
export function hasSlots(tournament: Tournament, updates: readonly MatchUpdate[]): boolean {
  return updates.every((update) => {
    const match = tournament.matches.find((candidate) => candidate.id === update.id);
    return match !== undefined
      && (!update.slotA || slotTeamId(match.slotA) === slotTeamId(update.slotA))
      && (!update.slotB || slotTeamId(match.slotB) === slotTeamId(update.slotB));
  });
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

/**
 * Betrieb ohne Konto (@TM-238, @TM-070): Folgeseiten nach einem geänderten Ergebnis von `matchIds`. Eine automatisch aus
 * diesem Spiel besetzte Seite eines noch nicht begonnenen Folgespiels (@TM-159) wird ohne Ergebnis wieder offen, bei
 * anderem Sieger neu besetzt; danach füllt die Auflösung die offenen Seiten. Von Hand besetzte Seiten bleiben. Im Konto
 * macht das allein der Server (@TM-166).
 */
export function followUpUpdatesWithoutServer(tournament: Tournament, matchIds: readonly string[]): MatchUpdate[] {
  if (isTournamentClosed(tournament)) {
    return [];
  }
  const changed = new Set(matchIds.map((id) => id.toLowerCase()));
  const results = new Map(tournament.matches
    .filter((match) => changed.has(match.id.toLowerCase()))
    .map((match) => [match.id.toLowerCase(), match.matchStatus === 'finished' ? getMatchWinner(match) : null]));
  const reset = (slot: Match['slotA']): Match['slotA'] | undefined => {
    const source = isAutoResolvedSlot(slot) ? slotSource(slot) : undefined;
    if (source?.kind !== 'matchResult') {
      return undefined;
    }
    const result = results.get(source.matchId.toLowerCase());
    if (result === undefined) {
      return undefined; // Herkunft aus einem anderen Spiel
    }
    if (result === null) {
      return pendingSlot(source);
    }
    const teamId = source.role === 'winner' ? result.winner : result.loser;
    return teamId === slotTeamId(slot) ? undefined : resolveSlot(source, teamId);
  };
  const own: MatchUpdate[] = tournament.matches
    .filter((match) => match.isFinal && isNotStarted(match))
    .flatMap((match) => {
      const slotA = reset(match.slotA);
      const slotB = reset(match.slotB);
      return slotA || slotB ? [{ id: match.id, ...(slotA && { slotA }), ...(slotB && { slotB }) }] : [];
    });
  const filled = slotUpdatesAfterResult(applySlotUpdates(tournament, own));
  // je Spiel UND Seite zusammenführen: eine Liste darf die Seite der anderen nicht verdrängen (@TM-155: nur Geändertes)
  const merged = new Map<string, MatchUpdate>();
  [...own, ...filled].forEach((update) => merged.set(update.id, { ...merged.get(update.id), ...update }));
  return [...merged.values()];
}

/** Noch nicht angepfiffen (auch nicht gewertet oder abgesetzt). */
export function isNotStarted(match: Pick<Match, 'matchStatus'>): boolean {
  return !match.matchStatus || match.matchStatus === 'scheduled' || match.matchStatus === 'waiting';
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
