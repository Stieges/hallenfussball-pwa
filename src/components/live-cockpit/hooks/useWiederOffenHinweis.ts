/**
 * useWiederOffenHinweis (@AP-045): steht der Hinweis „Spiel wieder offen – Halle informieren“ für dieses Spiel gerade (10 Sekunden nach einem angenommenen Fortsetzen)?
 * Meldet sich bei einem neuen Merker und genau am Ende der 10 Sekunden neu. Gilt für die Lebensdauer von `matchId`: wechselt das Spiel, setzt der Aufrufer den Baustein
 * mit neuem `key` neu auf (`WiederOffenHinweis`).
 */
import { useEffect, useState } from 'react';
import { abonniereWiederOffen, wiederOffenBis } from '../model/wiederOffenMerker';

export function useWiederOffenHinweis(matchId: string): boolean {
  const [ende, setEnde] = useState<number | null>(() => wiederOffenBis(matchId, Date.now()));
  useEffect(() => abonniereWiederOffen(() => { setEnde(wiederOffenBis(matchId, Date.now())); }), [matchId]);
  useEffect(() => {
    if (ende === null) { return undefined; }
    const timer = setTimeout(() => { setEnde(null); }, Math.max(0, ende - Date.now()));
    return () => { clearTimeout(timer); };
  }, [ende]);
  return ende !== null;
}
