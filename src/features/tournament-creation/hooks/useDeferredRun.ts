/**
 * Eine Rechnung, die die Seite kurz blockiert: erst den Zustand „wird berechnet“ zeichnen, dann rechnen. Ein neuer
 * Start, `cancel` oder das Verlassen räumen die wartende Rechnung ab.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

export function useDeferredRun(): { pending: boolean; run: (task: () => void) => void; cancel: () => void } {
  const [pending, setPending] = useState(false);
  const clearRef = useRef<() => void>(() => undefined);

  const cancel = useCallback(() => {
    clearRef.current();
    setPending(false);
  }, []);

  const run = useCallback((task: () => void) => {
    clearRef.current();
    setPending(true);
    let timer: ReturnType<typeof setTimeout> | undefined;
    // requestAnimationFrame + setTimeout: die Rechnung beginnt erst, nachdem der Zustand auf dem Bildschirm ist
    const frame = requestAnimationFrame(() => {
      timer = setTimeout(() => {
        setPending(false);
        task();
      }, 0);
    });
    clearRef.current = () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
    };
  }, []);

  useEffect(() => () => { clearRef.current(); }, []);

  return { pending, run, cancel };
}
