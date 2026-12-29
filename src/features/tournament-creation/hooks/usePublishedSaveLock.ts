/**
 * @GB-026: Ein veröffentlichtes Turnier speichert nichts Halbfertiges. Solange sich die Struktur vom veröffentlichten
 * Stand unterscheidet, schreibt nur „Neuplanung prüfen“ → „Bestätigen“; reine Angaben (Ort, Namen) speichern weiter.
 */
import { useCallback, useState } from 'react';
import type { Tournament } from '../../../types/tournament';
import { TournamentCreationService } from '../../../core/services/TournamentCreationService';
import { hasStructuralChanges } from '../utils/structuralChanges';

const isPublished = (tournament: Tournament): boolean => Boolean(tournament.publishedAt) || tournament.status === 'published';

export function usePublishedSaveLock(existing: Tournament | undefined, createDraft: () => Tournament) {
  /** Zuletzt gespeicherter veröffentlichter Stand; `undefined`, solange nichts veröffentlicht ist. */
  const [baseline, setBaseline] = useState(() => (existing && isPublished(existing) ? existing : undefined));
  const holdsBackSave = useCallback((): boolean =>
    baseline !== undefined
    && hasStructuralChanges(TournamentCreationService.draftFrom(baseline), createDraft()), [baseline, createDraft]);
  /** Nach jedem Speichern; das erste Veröffentlichen schaltet die Sperre sofort ein. */
  const rememberSaved = useCallback((saved: Tournament): void => {
    setBaseline((current) => (current !== undefined || isPublished(saved) ? saved : undefined));
  }, []);
  /** Stand, gegen den die Neuplanung prüft und auf den „Verwerfen“ zurückgeht. */
  return { holdsBackSave, rememberSaved, lastSaved: baseline ?? existing };
}
