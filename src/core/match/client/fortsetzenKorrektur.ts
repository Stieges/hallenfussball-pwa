/**
 * Die Wartezeit auf die Datenbank zählt nicht als Spielzeit (@SL-147, Fixrunde 1). Die Rechenfunktion verankert die Uhr beim „Spiel fortsetzen“
 * am Zeitpunkt des Tipps; hat das Gerät währenddessen „wartet auf Prüfung“ mit stehender Uhr gezeigt, hängt der Ausgang beim Senden im selben
 * Aufruf eine Uhr-Korrektur auf genau diesen Stand an. Ein Aufruf = eine Transaktion am Server: kein Zwischenstand, kein Ende von selbst.
 * Keine neue Eintragsart, keine Änderung an der Rechenfunktion. Rein, ohne React.
 */
import { uuidAusText } from './autoEndId';
import type { EngineEvent } from '../types';

/** Unter dieser Wartezeit steht keine Meldung da (@SL-147) und geht keine Korrektur mit. */
export const PRUEFUNG_ANZEIGE_NACH_MS = 1000;

const ANLASS = 'continueWait';

/** Merker in der Gerätekopie: dieses Fortsetzen wird gehalten, die Uhr steht bei `clockMs`. */
export interface FortsetzenMerker {
  eventId: string;
  clockMs: number;
  section: number;
}

/** Die angehängte Korrektur – „Rückgängig“ überspringt sie, sonst käme die Wartezeit zurück. */
export function istWarteKorrektur(event: EngineEvent): boolean {
  return event.type === 'CLOCK_ADJUST' && (event.payload as { reason?: unknown } | undefined)?.reason === ANLASS;
}

export interface StapelMitKorrektur {
  events: readonly EngineEvent[];
  /** Stelle der angehängten Korrektur in `events`; -1: keine. */
  stelle: number;
}

/**
 * Stapel zum Senden. Die ID ist fest aus dem Fortsetzen abgeleitet (Wiederholung = `duplicate`), `at` ist der Zeitpunkt DIESES Versuchs
 * (zählt nicht zum Inhalt). Vorgemerkt wird nichts.
 */
export function mitWarteKorrektur(batch: readonly EngineEvent[], merker: FortsetzenMerker | undefined, serverNow: number): StapelMitKorrektur {
  const index = merker ? batch.findIndex((event) => event.id === merker.eventId) : -1;
  if (!merker || index < 0 || serverNow - batch[index].at < PRUEFUNG_ANZEIGE_NACH_MS) {
    return { events: batch, stelle: -1 };
  }
  const reopen = batch[index];
  const korrektur: EngineEvent = {
    ...reopen,
    id: uuidAusText(`${reopen.id}|${ANLASS}`),
    type: 'CLOCK_ADJUST',
    teamId: null,
    targetId: null,
    at: serverNow,
    clockMs: merker.clockMs,
    section: merker.section,
    payload: { reason: ANLASS },
  };
  return { events: [...batch.slice(0, index + 1), korrektur, ...batch.slice(index + 1)], stelle: index + 1 };
}
