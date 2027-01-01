/** Merkt sich, für welche Eingaben ein Ergebnis berechnet wurde, und sagt, ob es überholt ist (@W4-056). */
import { useCallback, useEffect, useRef, useState } from 'react';

/** Nie gleich einem Vergleichswert: die Rechnung wurde verworfen, auch bei zurückgestellten Eingaben neu berechnen. */
const DISCARDED = '';

export function useResultFreshness(currentKey: string) {
  // undefined: kein Ergebnis; null: das Ergebnis gilt für den nächsten Stand (nach dem eigenen „Übernehmen“)
  const [resultKey, setResultKey] = useState<string | null | undefined>(undefined);
  if (resultKey === null) { setResultKey(currentKey); }

  const latestKey = useRef(currentKey);
  useEffect(() => { latestKey.current = currentKey; }, [currentKey]);

  /** Für eine wartende Rechnung: merkt ihre Eingaben bzw. dass sie verworfen ist, und sagt, ob gerechnet wird. */
  const claim = useCallback((key: string): boolean => {
    const current = latestKey.current === key;
    setResultKey(current ? key : DISCARDED);
    return current;
  }, []);
  const clear = useCallback(() => { setResultKey(undefined); }, []);
  const adoptNext = useCallback(() => { setResultKey(null); }, []);

  return { stale: typeof resultKey === 'string' && resultKey !== currentKey, claim, clear, adoptNext };
}
