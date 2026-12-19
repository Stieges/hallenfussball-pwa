/**
 * useZuletztGesehenesFeld – das Feld, das diese Leitung auf diesem Gerät zuletzt gesehen hat (@AB-036 Zeile 3, @AB-035: gilt nur für dieses Gerät).
 * `localStorage` je Turnier (`safeLocalStorage`); nur Lesen beim Öffnen und Schreiben, wenn ein Feld gezeigt wird.
 */
import { useCallback } from 'react';
import { safeLocalStorage } from '../../../core/utils/safeStorage';

const SCHLUESSEL = 'hallenfussball:arbeitsplatz:feld:';

export function liesZuletztGesehenesFeld(turnierId: string): number | null {
  const roh = safeLocalStorage.getItem(`${SCHLUESSEL}${turnierId}`);
  const zahl = roh === null ? Number.NaN : Number(roh);
  return Number.isInteger(zahl) && zahl >= 1 ? zahl : null;
}

export function useZuletztGesehenesFeld(turnierId: string): { lies: () => number | null; merke: (feld: number) => void } {
  const lies = useCallback(() => liesZuletztGesehenesFeld(turnierId), [turnierId]);
  const merke = useCallback((feld: number) => { safeLocalStorage.setItem(`${SCHLUESSEL}${turnierId}`, String(feld)); }, [turnierId]);
  return { lies, merke };
}
