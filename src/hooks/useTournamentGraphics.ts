/**
 * useTournamentGraphics – Turnierlogo und zweite Grafik eines Turniers aus dem Gerätespeicher (@W3-030, PDF-Paket T3).
 *
 * Dünner Controller über `tournamentGraphicsStore`: laden, speichern, entfernen. Ein Fehler beim Speichern (etwa die
 * Quote) steht in `error` und wird vom Aufrufer gezeigt; der gezeigte Stand bleibt dann der gespeicherte.
 * Ohne Turnier-ID oder ohne Eintrag (anderes Gerät) sind die Grafiken leer, ohne Fehler (@DR-024).
 *
 * Änderungen warten nicht auf das erste Lesen (@DR-056): jede liest den gespeicherten Stand selbst, baut darauf auf und
 * läuft in einer Reihe nacheinander. So geht die andere Grafik nicht verloren, und ein Lesen, das erst nach einer Änderung
 * fertig wird, ersetzt die Anzeige nicht mehr.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { tournamentGraphicsStore, type TournamentGraphics, type TournamentGraphicsStore } from '../core/storage/tournamentGraphicsStore';

export type GraphicsChange = (stored: TournamentGraphics) => Promise<TournamentGraphics | null>;
export type UpdateOutcome = 'saved' | 'unchanged' | 'load' | 'save';

export interface UseTournamentGraphics {
  graphics: TournamentGraphics;
  loading: boolean;
  /** Letzter Fehler beim Laden, Speichern oder Entfernen. */
  error: Error | null;
  clearError: () => void;
  /**
   * Ändert auf dem gespeicherten Stand: `change` bekommt ihn und liefert den neuen, oder `null` für „nichts speichern“.
   * `load` / `save`: Lesen bzw. Speichern ist gescheitert (`error` gesetzt), gespeichert wurde nichts.
   */
  update: (change: GraphicsChange) => Promise<UpdateOutcome>;
  /** Ersetzt die gespeicherten Grafiken. `true`, wenn gespeichert; bei Fehler `false` und `error` gesetzt. */
  save: (next: TournamentGraphics) => Promise<boolean>;
  /** Entfernt alle Grafiken dieses Turniers. */
  remove: () => Promise<boolean>;
}

const EMPTY: TournamentGraphics = {};

function asError(cause: unknown): Error {
  return cause instanceof Error ? cause : new Error(String(cause));
}

// Je Speicher eine Reihe, über alle Hook-Instanzen: auch nach erneutem Einhängen überholt keine Änderung eine frühere.
const queues = new WeakMap<TournamentGraphicsStore, Promise<unknown>>();

function enqueue<T>(store: TournamentGraphicsStore, task: () => Promise<T>): Promise<T> {
  const result = (queues.get(store) ?? Promise.resolve()).then(task);
  queues.set(store, result.catch(() => undefined)); // ein Fehler hält die Reihe nicht an
  return result;
}

export function useTournamentGraphics(
  tournamentId: string | undefined,
  store: TournamentGraphicsStore = tournamentGraphicsStore,
): UseTournamentGraphics {
  const [graphics, setGraphics] = useState<TournamentGraphics>(EMPTY);
  const [loading, setLoading] = useState(tournamentId !== undefined);
  const [error, setError] = useState<Error | null>(null);
  const shownId = useRef(tournamentId);
  const writes = useRef(0); // zählt gelungene Änderungen; ein älteres Lesen ist danach überholt

  useEffect(() => {
    shownId.current = tournamentId;
    if (tournamentId === undefined) {
      setGraphics(EMPTY);
      setError(null);
      setLoading(false);
      return undefined;
    }
    let current = true;
    const writesBefore = writes.current;
    const fresh = (): boolean => current && writes.current === writesBefore;
    setLoading(true);
    setError(null); // ein Fehler gehört zum Turnier, bei dem er auftrat
    store.load(tournamentId)
      .then((loaded) => { if (fresh()) { setGraphics(loaded); } })
      .catch((cause: unknown) => { if (fresh()) { setGraphics(EMPTY); setError(asError(cause)); } })
      .finally(() => { if (current) { setLoading(false); } });
    return () => { current = false; };
  }, [tournamentId, store]);

  /** Meldet einen Fehler, sofern das Turnier noch gezeigt wird. */
  const report = useCallback((cause: unknown): void => {
    if (shownId.current === tournamentId) { setError(asError(cause)); }
  }, [tournamentId]);

  /** Schreibt und zeigt den neuen Stand; nur innerhalb der Reihe aufrufen. */
  const commit = useCallback(async (next: TournamentGraphics, write: () => Promise<void>): Promise<boolean> => {
    try {
      await write();
    } catch (cause) {
      report(cause);
      return false;
    }
    if (shownId.current === tournamentId) {
      writes.current += 1;
      setGraphics(next);
      setError(null);
      setLoading(false); // der Stand ist jetzt bekannt, auch wenn das erste Lesen noch läuft
    }
    return true;
  }, [tournamentId, report]);

  const save = useCallback((next: TournamentGraphics): Promise<boolean> => {
    if (tournamentId === undefined) { return Promise.resolve(false); }
    return enqueue(store, () => commit(next, () => store.save(tournamentId, next)));
  }, [tournamentId, store, commit]);

  const remove = useCallback((): Promise<boolean> => {
    if (tournamentId === undefined) { return Promise.resolve(false); }
    return enqueue(store, () => commit(EMPTY, () => store.remove(tournamentId)));
  }, [tournamentId, store, commit]);

  const update = useCallback(async (change: GraphicsChange): Promise<UpdateOutcome> => {
    if (tournamentId === undefined) { return (await change(EMPTY)) === null ? 'unchanged' : 'save'; }
    return enqueue(store, async (): Promise<UpdateOutcome> => {
      let stored: TournamentGraphics;
      try {
        stored = await store.load(tournamentId);
      } catch (cause) {
        report(cause);
        return 'load';
      }
      const next = await change(stored);
      if (next === null) { return 'unchanged'; }
      return (await commit(next, () => store.save(tournamentId, next))) ? 'saved' : 'save';
    });
  }, [tournamentId, store, commit, report]);

  const clearError = useCallback(() => setError(null), []);

  return { graphics, loading, error, clearError, update, save, remove };
}
