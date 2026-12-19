/**
 * useAngehaltenSeit – ganze Sekunden seit dem Anhalten der Uhr (@AP-018, @AP-020), solange `aktiv` (Spiel pausiert im laufenden Abschnitt).
 * Der Zeitpunkt kommt aus dem letzten PAUSE-Ereignis (`angehaltenAtOf`), gerechnet gegen die Serverzeit der Engine: zwei Geräte mit demselben
 * Ereignis zeigen dieselbe Zahl (höchstens eine Sekunde Abweichung durch den Takt), auch nach dem Neuladen. `null`: unbekannt (keine Engine-Kopie).
 * Die Engine selbst taktet bei stehender Uhr nicht; dieser Takt gehört nur dieser Zeile.
 */
import { useEffect, useState } from 'react';
import type { MatchEngine } from '../../../core/match/client';
import { useMatchEngineContextOptional } from '../../../features/match-engine/useMatchEngineContext';
import { angehaltenAtOf, angehaltenSekunden } from '../model/angehaltenSeit';

const TICK_MS = 250;

function lese(engine: MatchEngine, matchId: string): number | null {
  const state = engine.view(matchId)?.result.state;
  const pauseAt = state ? angehaltenAtOf(state) : null;
  return pauseAt === null ? null : angehaltenSekunden(pauseAt, engine.serverNow());
}

export function useAngehaltenSeit(matchId: string | undefined, aktiv: boolean): number | null {
  const engine = useMatchEngineContextOptional()?.engine ?? null;
  const [sekunden, setSekunden] = useState<number | null>(() => (aktiv && engine && matchId ? lese(engine, matchId) : null));
  useEffect(() => {
    if (!aktiv || !engine || !matchId) {
      setSekunden(null);
      return undefined;
    }
    const aktualisiere = (): void => { setSekunden(lese(engine, matchId)); };
    aktualisiere();
    const abmelden = engine.subscribe(aktualisiere);
    const timer = setInterval(aktualisiere, TICK_MS);
    return () => { abmelden(); clearInterval(timer); };
  }, [engine, matchId, aktiv]);
  return aktiv ? sekunden : null;
}
