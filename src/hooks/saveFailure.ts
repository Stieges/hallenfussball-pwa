/**
 * @TM-252: „Speichern auf dem Gerät ist gescheitert“ je Turnier, getrennt vom Ladefehler. Liegt außerhalb der Komponenten,
 * damit der Hinweis im Turnier-Fenster und im Admin Center derselbe ist und beim Wechseln stehen bleibt. Jedes gelungene
 * Speichern desselben Turniers nimmt ihn zurück. Nur für das Speichern auf dem Gerät; im Konto bleibt alles wie bisher.
 */
import { useCallback, useSyncExternalStore } from 'react';

const failed = new Set<string>();
const listeners = new Set<() => void>();

const emit = (): void => { listeners.forEach((listener) => listener()); };

export function reportSaveFailed(tournamentId: string): void {
  failed.add(tournamentId);
  emit();
}

export function reportSaveSucceeded(tournamentId: string): void {
  if (failed.delete(tournamentId)) {
    emit();
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useSaveFailed(tournamentId: string): boolean {
  return useSyncExternalStore(subscribe, useCallback(() => failed.has(tournamentId), [tournamentId]));
}
