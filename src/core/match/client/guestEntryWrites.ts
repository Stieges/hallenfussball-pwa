/**
 * @TM-252: ohne Konto steht ein Ergebnis nur in den Einträgen auf dem Gerät. Hier meldet der Speicher (`LocalMatchStore`), ob das
 * Schreiben gelungen ist. Eine fachliche Ablehnung entsteht vorher (`buildEvents`) und kommt hier nie an. Framework-frei.
 */
export interface GuestEntryWrite {
  /** Fehlt nur bei alten Kopien ohne Zuordnung oder wenn schon das Öffnen der Datenbank scheitert. */
  tournamentId: string | undefined;
  ok: boolean;
  error?: unknown;
}

const failures = new WeakSet();
const listeners = new Set<(write: GuestEntryWrite) => void>();

/** Merkt den Fehler als Schreibfehler, damit der Aufrufer ihn von einer Ablehnung unterscheiden kann. */
export function markEntryWriteError(error: unknown): void {
  if (typeof error === 'object' && error !== null) {
    failures.add(error);
  }
}

export function isEntryWriteError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && failures.has(error);
}

export function emitGuestEntryWrite(write: GuestEntryWrite): void {
  listeners.forEach((listener) => listener(write));
}

export function onGuestEntryWrite(listener: (write: GuestEntryWrite) => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
