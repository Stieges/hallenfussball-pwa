/**
 * Zeitgeber, der beim Schließen aufräumt (C-WIZARD-TIMER-NACH-UNMOUNT): Ein `setTimeout`, das nach dem Schließen feuert,
 * setzt Zustand in einer Ansicht, die es nicht mehr gibt – in Tests bricht daran die CI („window is not defined“).
 *
 * Je unabhängigem Hinweis eine eigene Instanz: Erneutes Auslösen ersetzt nur den eigenen Zeitgeber. Nach dem Schließen
 * ausgelöst (die Antwort kam später), passiert nichts. `abbrechen` verwirft den offenen Zeitgeber vorzeitig.
 *
 * `useDebouncedCallback` passt nicht: feste Dauer, und ein Aufruf nach dem Schließen legt dort trotzdem einen Zeitgeber an.
 */
import { useCallback, useEffect, useMemo, useRef } from 'react';

export type Zeitgeber = ((aktion: () => void, ms: number) => void) & { abbrechen: () => void };

export function useZeitgeber(): Zeitgeber {
  const zeitgeber = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const offen = useRef(true);

  useEffect(() => {
    offen.current = true;
    return () => {
      offen.current = false;
      clearTimeout(zeitgeber.current);
    };
  }, []);

  const starte = useCallback((aktion: () => void, ms: number) => {
    if (!offen.current) { return; }
    clearTimeout(zeitgeber.current);
    zeitgeber.current = setTimeout(aktion, ms);
  }, []);

  return useMemo(() => Object.assign(starte, { abbrechen: () => clearTimeout(zeitgeber.current) }), [starte]);
}
