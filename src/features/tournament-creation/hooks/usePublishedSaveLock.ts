/**
 * @GB-026: Ein veröffentlichtes Turnier speichert nichts Halbfertiges. Solange sich die Struktur vom veröffentlichten
 * Stand unterscheidet, schreibt nur „Neuplanung prüfen“ → „Bestätigen“; reine Angaben (Ort, Name) speichern weiter.
 */
import { useCallback, useRef } from 'react';
import type { Tournament } from '../../../types/tournament';
import { TournamentCreationService } from '../../../core/services/TournamentCreationService';
import { hasStructuralChanges } from '../utils/structuralChanges';

export function usePublishedSaveLock(existing: Tournament | undefined, createDraft: () => Tournament) {
  /** Zuletzt gespeicherter Stand mit veröffentlichtem Plan; `undefined` beim Entwurf. */
  const baseline = useRef(existing && (existing.publishedAt ?? existing.status === 'published') ? existing : undefined);
  const holdsBackSave = useCallback((): boolean =>
    baseline.current !== undefined
    && hasStructuralChanges(TournamentCreationService.draftFrom(baseline.current), createDraft()), [createDraft]);
  const rememberSaved = useCallback((saved: Tournament): void => {
    if (baseline.current) { baseline.current = saved; }
  }, []);
  /** Stand, auf den „Abbrechen“ der Neuplanung zurückgeht. */
  const lastSaved = useCallback((): Tournament | undefined => baseline.current ?? existing, [existing]);
  return { holdsBackSave, rememberSaved, lastSaved };
}
