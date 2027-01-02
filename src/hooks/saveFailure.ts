/**
 * @TM-252: „Speichern auf dem Gerät ist gescheitert“ je Turnier, getrennt vom Ladefehler. Liegt außerhalb der Komponenten,
 * damit der Hinweis im Turnier-Fenster und im Admin Center derselbe ist und beim Wechseln stehen bleibt. Gemerkt wird je Art
 * der Speicherung: nur ein gelungenes Speichern derselben Art nimmt sie zurück, ein fremdes nicht. Nur für das Speichern auf
 * dem Gerät; im Konto bleibt alles wie bisher.
 */
import { useCallback, useSyncExternalStore } from 'react';
import { LocalStoreFullError } from '../core/match/client';
import { isEntryWriteError, onGuestEntryWrite } from '../core/match/client/guestEntryWrites';

/** `entry` Spielstand-Einträge, `tournament` ganzes Turnier, `matches` einzelne Spiele, `slots` Nachrücken. */
export type SaveKind = 'entry' | 'tournament' | 'matches' | 'slots';
export type SaveFailure = 'none' | 'failed' | 'full';

const failures = new Map<string, Map<SaveKind, boolean>>();
const listeners = new Set<() => void>();

const emit = (): void => { listeners.forEach((listener) => listener()); };

/** Voller Speicher, auch wenn der Fehler verpackt ankommt. */
export function isStorageFull(error: unknown): boolean {
  if (error instanceof LocalStoreFullError) { return true; }
  if (typeof error !== 'object' || error === null) { return false; }
  if ('name' in error && typeof error.name === 'string' && /Quota/i.test(error.name)) { return true; }
  // `StorageError` trägt den Auslöser in `originalError`
  return ('originalError' in error && isStorageFull(error.originalError)) || ('cause' in error && isStorageFull(error.cause));
}

export function reportSaveFailed(tournamentId: string, kind: SaveKind, error?: unknown): void {
  const kinds = failures.get(tournamentId) ?? new Map<SaveKind, boolean>();
  kinds.set(kind, isStorageFull(error));
  failures.set(tournamentId, kinds);
  emit();
}

export function reportSaveSucceeded(tournamentId: string, kind: SaveKind): void {
  const kinds = failures.get(tournamentId);
  if (kinds?.delete(kind)) {
    if (kinds.size === 0) { failures.delete(tournamentId); }
    emit();
  }
}

/** Wechsel zwischen ohne Konto und mit Konto: alte Hinweise gehören nicht mehr dazu. */
export function clearSaveFailures(): void {
  failures.clear();
  emit();
}

/**
 * Für die Fangstellen einer Eingabe: `true` = der Eintrag ließ sich nicht schreiben, der stehende Hinweis sagt es -- keine
 * zweite Meldung. Fachliche Ablehnungen und alles mit Konto: `false`.
 */
export function reportEntryFailure(tournamentId: string, error: unknown): boolean {
  if (!isEntryWriteError(error)) {
    return false;
  }
  reportSaveFailed(tournamentId, 'entry', error);
  return true;
}

onGuestEntryWrite(({ tournamentId, ok, error }) => {
  if (tournamentId === undefined) { return; }
  if (ok) { reportSaveSucceeded(tournamentId, 'entry'); } else { reportSaveFailed(tournamentId, 'entry', error); }
});

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function failureOf(tournamentId: string): SaveFailure {
  const kinds = failures.get(tournamentId);
  if (!kinds) { return 'none'; }
  return [...kinds.values()].some(Boolean) ? 'full' : 'failed';
}

export function useSaveFailure(tournamentId: string): SaveFailure {
  return useSyncExternalStore(subscribe, useCallback(() => failureOf(tournamentId), [tournamentId]));
}
