/**
 * F3b2 (M8/U1): EIN frischer Lauf beim Klick auf „Exportieren“ (ensureMatch/Sammelabfrage/catchUpLoaded/Lesen, s.
 * loadEngineEventsForExport) statt eines Dauer-Abos. Wirft der Lauf, fängt der Aufrufer das selbst -- kein stiller Teil-Export.
 */
import { useCallback } from 'react';
import { useMatchEngineContextOptional } from '../../../../features/match-engine/useMatchEngineContext';
import { loadEngineEventsForExport } from '../../../../features/match-engine/loadEngineEventsForExport';
import { captureFeatureError } from '../../../../lib/sentry';
import type { Tournament } from '../../../../types/tournament';
import type { EngineEventsById } from '../../../../utils/calculations';

export function useExportEngineEvents(tournament: Tournament): () => Promise<EngineEventsById> {
  const matchEngineContext = useMatchEngineContextOptional();
  return useCallback(async (): Promise<EngineEventsById> => {
    try {
      if (!matchEngineContext) {
        throw new Error('Kein Engine-Kontext verfügbar.');
      }
      return await loadEngineEventsForExport(tournament, matchEngineContext);
    } catch (error) {
      const normalizedError = error instanceof Error ? error : new Error(String(error));
      captureFeatureError(normalizedError, 'tournament', 'loadEngineEventsForExport');
      throw normalizedError;
    }
  }, [matchEngineContext, tournament]);
}
