/**
 * Herkunft des PLATZES am Spiel (A-36a, MVP-Bauplan § 23). Framework-frei.
 *
 * `originA/originB` wird beim Anlegen aus der Definition gesetzt (playoffScheduler) und danach nie geändert –
 * anders als `slotA.source`/`resolvedFrom`, die nach „Neu besetzen“ wegfallen. Alle Stellen, die ein Spiel
 * Feld für Feld neu bauen, reichen die Herkunft über `matchOrigins` durch.
 *
 * Anforderungen: @DR-005, @BM-014, @SA-011 (Datenteil).
 */
import type { SlotSource } from './schemas/MatchSlotSchema';

export interface MatchOrigins {
  originA?: SlotSource;
  originB?: SlotSource;
}

/** Nur die gesetzte Herkunft (Gruppenspiel → `{}`), damit kein Schlüssel mit `undefined` entsteht. */
export function matchOrigins(match: MatchOrigins): MatchOrigins {
  return {
    ...(match.originA !== undefined && { originA: match.originA }),
    ...(match.originB !== undefined && { originB: match.originB }),
  };
}

/**
 * Ein Spiel des Turniers, wie es die App für die Sperre „Spiel fortsetzen“ braucht (@SL-266): Herkunft der beiden Plätze und ob es schon angepfiffen ist.
 * `angepfiffen` bildet die Regel der Datenbank nach (`append_match_events`, 20261213_001): Anpfiff laut Server oder läuft/pausiert; ein gewertetes oder
 * direkt eingetragenes Spiel wurde nie angepfiffen und sperrt nie. Das Gerät rechnet es aus dem, was es kennt (Turnierkopie, Engine-Sicht).
 */
export interface KoFolgeKandidat extends MatchOrigins {
  id: string;
  field?: number;
  angepfiffen: boolean;
}

function zeigtAuf(origin: SlotSource | undefined, matchId: string): boolean {
  return origin?.kind === 'matchResult' && origin.matchId === matchId;
}

/** Ist `spiel` ein Folgespiel von `matchId` (Sieger oder Verlierer)? Nur die Herkunft zählt, nicht Feld und Anpfiff. */
export function istFolgespielVon(spiel: MatchOrigins & { id: string }, matchId: string): boolean {
  return spiel.id !== matchId && (zeigtAuf(spiel.originA, matchId) || zeigtAuf(spiel.originB, matchId));
}

/**
 * Folgespiel des K.-o.-Spiels `matchId`, das auf irgendeinem Feld schon angepfiffen ist (@SL-266, @AP-015 Z. 12): ein anderes Spiel, dessen `originA` oder `originB`
 * auf dieses zeigt – Sieger ODER Verlierer (Spiel um Platz 3), dieselbe Lesart wie `advance_knockout` und die Weiche des Servers. Dann bietet das Cockpit
 * „Spiel fortsetzen“ nicht an („Korrigieren“ mit dem Hinweis auf die Folgen bleibt). Ein Gruppenspiel hat kein Folgespiel, ein noch nicht angepfiffenes sperrt nicht.
 * Mehrere angepfiffene Folgespiele: das erste in der Reihenfolge der Liste (der Server meldet das mit dem frühesten Anpfiff; hier genügt „es gibt eins“).
 */
export function folgespielDesSpielsAngepfiffen(matchId: string, spiele: readonly KoFolgeKandidat[]): { matchId: string; field: number | null } | null {
  const treffer = spiele.find((s) => s.angepfiffen && istFolgespielVon(s, matchId));
  return treffer === undefined ? null : { matchId: treffer.id, field: treffer.field ?? null };
}
