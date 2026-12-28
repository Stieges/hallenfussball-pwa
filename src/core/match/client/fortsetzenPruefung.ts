/**
 * „Spiel fortsetzen“ und die Antwort der Datenbank – die Regel des Geräts an EINER Stelle (@SL-147 Schlusszeilen 28.12.2026, @SL-258, @SL-279).
 *
 * Ist der Abpfiff schon bei der Datenbank (`confirmed` oder `acked`), das Fortsetzen aber noch nicht, wendet das Gerät das Fortsetzen nicht an:
 * das Spiel bleibt beendet, die Uhr steht beim Stand des Abpfiffs, und Einträge sind gesperrt (`MatchCommands`). Lehnt die Datenbank es ab oder legt
 * sie es zur Klärung ab, bleibt das Spiel beendet und das Gerät nennt das. Wartet auch der Abpfiff noch auf dem Gerät, läuft das Spiel sofort weiter
 * (die Frist zählt am Server dann ab dem Eintreffen), ebenso ohne Konto (alles gilt sofort als `confirmed`).
 *
 * Nur Anzeige und Sperre am Gerät: die Rechenfunktion (Parität zum Server) bleibt unverändert, es gibt keine neue Eintragsart. Rein, ohne React.
 */
import { applyBatch, type EngineEvent, type MatchContext, type MatchState } from '../';
import type { RejectedEntry } from './matchCopy';

export type FortsetzenAblehnGrund = 'zuSpaet' | 'anderesGeraet' | 'sonst';

export type FortsetzenPruefung =
  /** Abpfiff bei der Datenbank, Antwort auf das Fortsetzen steht aus. */
  | { art: 'wartet'; eventId: string }
  /** Die Datenbank hat das Fortsetzen der Turnierleitung zur Klärung gelegt (zu spät oder Folgespiel läuft). */
  | { art: 'zurKlaerung'; eventId: string }
  | { art: 'abgewiesen'; eventId: string; grund: FortsetzenAblehnGrund; code: string };

/** „Spiel fortsetzen“ – nicht das späte „Wieder öffnen“ der Turnierleitung, das einen Grund trägt (@FU-133). */
function istFortsetzen(event: EngineEvent): boolean {
  return event.type === 'REOPEN' && (event.payload as { reason?: unknown } | undefined)?.reason === undefined;
}

/**
 * Das Fortsetzen, das auf die Antwort wartet: der jüngste wartende Eintrag (lief das Spiel schon weiter, wird nichts angehalten), und ohne
 * die wartenden Einträge ist das Spiel schon beendet – nicht nur gewertet (dort nimmt REOPEN die Wertung zurück).
 */
export function wartendesFortsetzen(
  basis: MatchState,
  acked: readonly EngineEvent[],
  pending: readonly EngineEvent[],
  ctx: MatchContext,
): EngineEvent | null {
  const letzter = pending.at(-1);
  if (letzter === undefined || !istFortsetzen(letzter)) {
    return null;
  }
  const beimServer = acked.length === 0 ? basis : applyBatch(basis, [...acked], ctx).state;
  return beimServer.status === 'finished' && beimServer.overrides.at(-1)?.kind !== 'forfeit' ? letzter : null;
}

function grundVon(entry: RejectedEntry): FortsetzenAblehnGrund {
  const reason = (entry.detail as { reason?: unknown } | undefined)?.reason;
  if (reason === 'CONTINUE_WINDOW_EXPIRED') {
    return 'zuSpaet';
  }
  return entry.code === 'NOT_CONTROLLER' || reason === 'STALE_EPOCH' ? 'anderesGeraet' : 'sonst';
}

/** Die Absage zum laufenden Spielende: ein Fortsetzen nach dem Abpfiff, das abgelehnt wurde oder in der Klärung liegt. */
export function abgewiesenesFortsetzen(
  state: MatchState,
  rejected: readonly RejectedEntry[],
  review: readonly EngineEvent[],
): FortsetzenPruefung | null {
  const ende = state.status === 'finished' ? state.finishedAt : null;
  if (ende === null) {
    return null;
  }
  const seitEnde = (event: EngineEvent) => istFortsetzen(event) && event.at >= ende;
  const zurKlaerung = review.filter(seitEnde).at(-1);
  const abgelehnt = rejected.filter((entry) => seitEnde(entry.event)).at(-1);
  if (zurKlaerung !== undefined && (abgelehnt === undefined || zurKlaerung.at >= abgelehnt.event.at)) {
    return { art: 'zurKlaerung', eventId: zurKlaerung.id };
  }
  return abgelehnt === undefined ? null : { art: 'abgewiesen', eventId: abgelehnt.event.id, grund: grundVon(abgelehnt), code: abgelehnt.code };
}
