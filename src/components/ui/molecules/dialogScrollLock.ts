/**
 * Offene Blätter und Dialoge, gezählt an einer Stelle: `DialogSurface` (Grundbaustein aller Blätter) meldet sich beim Öffnen an und beim
 * Schließen ab. Daran hängen die Scroll-Sperre (B-43b2: verschachtelte Dialoge sperren den Hintergrund gemeinsam, erst der letzte gibt ihn
 * frei und stellt den Wert von vor dem ersten wieder her) und die Auskunft `useIstBlattOffen` für schwebende Bedienelemente, die kein
 * Blatt verdecken dürfen (@ZP-109).
 */
import { useSyncExternalStore } from 'react';

let openCount = 0;
let overflowBeforeLock = '';
const listeners = new Set<() => void>();

const notify = (): void => { listeners.forEach((listener) => listener()); };

export function acquireScrollLock(): void {
  if (openCount === 0) {
    overflowBeforeLock = document.body.style.overflow;
  }
  openCount += 1;
  document.body.style.overflow = 'hidden';
  notify();
}

export function releaseScrollLock(): void {
  openCount = Math.max(0, openCount - 1);
  if (openCount === 0) {
    document.body.style.overflow = overflowBeforeLock;
  }
  notify();
}

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};
const isOpen = (): boolean => openCount > 0;

/** Ist gerade irgendein Blatt oder Dialog offen? Ändert sich die Antwort, rendert der Aufrufer neu. */
export function useIstBlattOffen(): boolean {
  return useSyncExternalStore(subscribe, isOpen, isOpen);
}
