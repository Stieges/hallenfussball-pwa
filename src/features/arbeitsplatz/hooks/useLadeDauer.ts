/**
 * useLadeDauer – wird `true`, wenn das Laden länger als `grenzeMs` dauert (@AB-062 Zeile 1: nach 10 Sekunden „Laden dauert länger“).
 * Endet das Laden, ist es sofort wieder `false`.
 */
import { useEffect, useState } from 'react';

export const LADEN_LANGE_MS = 10_000;

export function useLadeDauer(laedt: boolean, grenzeMs: number = LADEN_LANGE_MS): boolean {
  const [lang, setLang] = useState(false);
  useEffect(() => {
    if (!laedt) { setLang(false); return undefined; }
    const timer = setTimeout(() => { setLang(true); }, grenzeMs);
    return () => { clearTimeout(timer); };
  }, [laedt, grenzeMs]);
  return laedt && lang;
}
