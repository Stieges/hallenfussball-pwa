/**
 * useMatchProtocol (@SL-288, Befund C-PROTOKOLL-SPIELPLAN-ROH): das Protokoll EINES Spiels für „Protokoll ansehen“ im Spielplan.
 * Mit Cloud-Anmeldung wird beim Öffnen gezielt die Ereignisliste des Spiels geholt (auch nach dem Neuladen, auch beendet) und
 * durch dieselbe Abbildung wie im Cockpit geschickt (`protocolViewFromRows`). Kein Dauer-Abo, kein Eintrag im Live-Speicher.
 * Ohne Cloud-Anmeldung (lokales Turnier) oder ohne Engine-Zeilen gilt der Stand aus `useLiveMatches` wie bisher.
 * Ohne Netz: `error` – die Anzeige sagt das, statt eine leere Liste zu zeigen.
 */
import { useCallback, useEffect, useState } from 'react';
import { useRepositories } from '../core/contexts/RepositoryContext';
import { protocolViewFromRows } from '../core/match/client/protocolView';
import type { ShootoutKickEntry } from '../core/models/LiveMatch';
import type { MinutenRegeln } from '../core/match/spielminute';
import type { RuntimeMatchEvent } from '../types/tournament';

/** Was die Protokoll-Liste braucht – der Cockpit-Ansicht (`LiveMatch`) wie dem Live-Stand des Spielplans gemeinsam. */
export interface ProtocolMatchData {
  events: RuntimeMatchEvent[];
  retractedEvents?: RuntimeMatchEvent[];
  shootoutKicks?: ShootoutKickEntry[];
  minutenRegeln?: MinutenRegeln;
  homeTeam: { id: string; name: string };
  awayTeam: { id: string; name: string };
}

export type MatchProtocolState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; match: ProtocolMatchData | undefined };

export interface UseMatchProtocolArgs {
  matchId: string;
  home: { id: string; name: string };
  away: { id: string; name: string };
  /** Stand aus `useLiveMatches` (lokale Turniere, laufende Spiele ohne Engine-Zeilen) */
  fallback: ProtocolMatchData | undefined;
}

export function useMatchProtocol({ matchId, home, away, fallback }: UseMatchProtocolArgs): { state: MatchProtocolState; retry: () => void } {
  const { supabaseLiveMatchRepo } = useRepositories();
  const [state, setState] = useState<MatchProtocolState>(supabaseLiveMatchRepo === null ? { status: 'ready', match: fallback } : { status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => { setState({ status: 'loading' }); setAttempt((n) => n + 1); }, []);

  const homeId = home.id;
  const homeName = home.name;
  const awayId = away.id;
  const awayName = away.name;
  useEffect(() => {
    if (supabaseLiveMatchRepo === null) { return undefined; }
    let cancelled = false;
    supabaseLiveMatchRepo.getProtocolRows(matchId).then(
      (rows) => {
        if (cancelled) { return; }
        const view = protocolViewFromRows(rows, { id: matchId, homeTeam: { id: homeId, name: homeName }, awayTeam: { id: awayId, name: awayName } });
        setState({ status: 'ready', match: view ?? fallback });
      },
      () => { if (!cancelled) { setState({ status: 'error' }); } },
    );
    return () => { cancelled = true; };
    // `fallback` bewusst nicht in den Abhängigkeiten: ein Live-Update während das Protokoll offen ist soll keinen neuen Abruf auslösen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supabaseLiveMatchRepo, matchId, homeId, homeName, awayId, awayName, attempt]);

  if (supabaseLiveMatchRepo === null) { return { state: { status: 'ready', match: fallback }, retry }; }
  return { state, retry };
}
