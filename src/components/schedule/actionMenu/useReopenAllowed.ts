/**
 * useReopenAllowed (@SL-292): für die Aktionsauswahl im Spielplan – darf die Turnierleitung dieses beendete Spiel wieder öffnen? Verdrahtet die reine
 * Regel `reopenAllowedOf` mit der Engine dieses Geräts (ohne Engine-Anbieter: nie). Der Aufruf rechnet beim Öffnen der Auswahl, nicht auf Vorrat.
 */
import { useCallback } from 'react';
import type { ScheduledMatch } from '../../../core/generators';
import type { TurnierSpielKopie } from '../../../features/tournament-management/hooks/useFolgespielAmFeld';
import { useMatchEngineContextOptional } from '../../../features/match-engine/useMatchEngineContext';
import type { LiveMatch } from '../../live-cockpit/types';
import { reopenAllowedOf } from './reopenAllowed';

export function useReopenAllowed(
  matches: readonly ScheduledMatch[],
  liveMatches: ReadonlyMap<string, LiveMatch>,
  turnierSpiele: readonly TurnierSpielKopie[] | undefined,
): (matchId: string) => boolean {
  const engine = useMatchEngineContextOptional()?.engine ?? null;
  return useCallback(
    (matchId: string) => reopenAllowedOf(matchId, { matches, liveMatches, engine, turnierSpiele: turnierSpiele ?? [] }),
    [matches, liveMatches, engine, turnierSpiele],
  );
}
