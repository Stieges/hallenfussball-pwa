/**
 * Speichern der K.-o.-Besetzung für `useKoResolutionAfterAck` und das Nachtragen beim Öffnen (aus `useTournamentManager`):
 * am Gerät (ohne Konto) oder, im Konto, über den Serverstand.
 * @TM-250: erst speichern, dann zeigen; der Fehler geht an den Aufrufer, der den Eintrag vorgemerkt lässt.
 * @TM-252: Am Gerät meldet ein Fehlschlag den Hinweis `saveFailure`, ein Erfolg nimmt ihn zurück. Dort wartet kein Schritt
 * länger als ein Abruf beim Konto (Review PR #858, V5): antwortet der Gerätespeicher nicht, läuft es später neu.
 */
import { useCallback, type Dispatch, type RefObject, type SetStateAction } from 'react';
import type { Tournament } from '../types/tournament';
import type { MatchUpdate } from '../core/models/types';
import type { ITournamentRepository } from '../core/repositories/ITournamentRepository';
import { withCloudReadTimeout } from '../core/repositories/cloudAdoption';
import type { ScheduleService } from '../core/services/ScheduleService';
import { applySlotUpdates, hasSlots } from './koSlotResolution';
import { reportSaveFailed, reportSaveSucceeded } from './saveFailure';

interface Options {
  scheduleService: ScheduleService;
  repository: ITournamentRepository;
  tournamentId: string;
  /** Das Turnier liegt nur auf diesem Gerät. */
  onDevice: boolean;
  closed: boolean;
  activeIdRef: RefObject<string>;
  setTournament: Dispatch<SetStateAction<Tournament | null>>;
  setError: (message: string) => void;
  refresh: () => void;
}

export function useKoSlotSaving(options: Options) {
  const { scheduleService, repository, tournamentId, onDevice, closed, activeIdRef, setTournament, setError, refresh } = options;

  const applyKoSlots = useCallback(async (updates: MatchUpdate[]): Promise<Tournament | undefined> => {
    if (closed) { return undefined; } // R3-3: nach dem Abschluss besetzt niemand mehr K.-o.-Plätze (der Server lehnte ab)
    const limited = <T,>(request: Promise<T>): Promise<T> => (onDevice ? withCloudReadTimeout(request) : request);
    try {
      await limited(scheduleService.updateMatches(tournamentId, updates));
    } catch (err) {
      if (onDevice) { reportSaveFailed(tournamentId, 'slots', err); } else { setError('Speichern fehlgeschlagen'); }
      throw err;
    }
    if (onDevice) { reportSaveSucceeded(tournamentId, 'slots'); }
    if (activeIdRef.current === tournamentId) { setTournament((current) => (current ? applySlotUpdates(current, updates) : current)); } // @HE-086
    // @TM-250: ein Voll-Speichern aus dem Stand davor kann die Besetzung überschrieben haben -- dann der gespeicherte Stand zurück
    const pending = repository.getAfterWrites?.(tournamentId);
    const stored = pending === undefined ? undefined : await limited(pending);
    return stored && !hasSlots(stored, updates) ? stored : undefined;
  }, [scheduleService, repository, tournamentId, onDevice, closed, activeIdRef, setTournament, setError]);

  // @TM-166/@TM-167: im Konto prüft und schreibt nur der Weg über den Serverstand; danach liest die Anzeige frisch (auch ohne Push)
  const fillKoOnServer = useCallback(async () => {
    if (closed) { return; }
    await repository.fillMissingKoSides?.(tournamentId);
    refresh();
  }, [repository, tournamentId, closed, refresh]);

  return { applyKoSlots, fillKoOnServer };
}
