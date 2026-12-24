/**
 * koSlotResolution (A-08f3e2, H-2): K.-o.-Auflösung nach einem Ergebnis als reine Funktionen -- nur Slots,
 * nie ein Spielstand (die Cloud übernimmt Seiten nur aus den Slots, A-02/A-03). Die Resolver besetzen nur offene
 * Seiten und sind damit wiederholbar (ein zweiter Lauf liefert nichts).
 */
import type { Tournament } from '../types/tournament';
import { applyEngineOverlay, engineOverlayFields, type MatchEngineView } from '../core/match/client';
import type { ValidMatchEntry } from './engineMatchModel';

/** Turnier mit der aktuellen Engine-Ansicht EINES Spiels überlagert (React hat evtl. noch nicht neu gerendert). */
export function withEngineResult(tournament: Tournament, entry: ValidMatchEntry, view: MatchEngineView | null): Tournament {
  if (!view) {
    return tournament;
  }
  return applyEngineOverlay(tournament, new Map([[entry.externalId, engineOverlayFields(view, entry.ctx)]]));
}

export { applySlotUpdates, slotUpdatesAfterResult } from '../core/services/koSlotUpdates';
