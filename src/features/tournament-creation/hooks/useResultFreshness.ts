/** Merkt sich, für welche Eingaben ein Ergebnis berechnet wurde, und sagt, ob es überholt ist (@W4-056). */
import { useCallback, useEffect, useRef, useState } from 'react';

export function useResultFreshness(currentKey: string) {
  // undefined: kein Ergebnis; null: das Ergebnis gilt für den nächsten Stand (nach dem eigenen „Übernehmen“)
  const [resultKey, setResultKey] = useState<string | null | undefined>(undefined);
  if (resultKey === null) { setResultKey(currentKey); }

  const latestKey = useRef(currentKey);
  useEffect(() => { latestKey.current = currentKey; }, [currentKey]);

  /** Für eine wartende Rechnung: merkt ihre Eingaben und sagt, ob sie noch gelten. */
  const claim = useCallback((key: string): boolean => {
    setResultKey(key);
    return latestKey.current === key;
  }, []);
  const clear = useCallback(() => { setResultKey(undefined); }, []);
  const adoptNext = useCallback(() => { setResultKey(null); }, []);

  return { stale: typeof resultKey === 'string' && resultKey !== currentKey, claim, clear, adoptNext };
}
