/**
 * koSlotResolution (A-08f3e2, H-2): K.-o.-Auflösung nach einem Ergebnis als reine Funktionen -- nur Slots,
 * nie ein Spielstand (die Cloud übernimmt Seiten nur aus den Slots, A-02/A-03). Die Resolver besetzen nur offene
 * Seiten und sind damit wiederholbar (ein zweiter Lauf liefert nichts).
 */
import type { Tournament } from '../types/tournament';
import { applyEngineOverlay, engineOverlayFields, withAdvancement, type MatchEngineView } from '../core/match/client';
import { GUEST_ACCOUNT_ID } from '../core/match/client/guestEngineEntries';
import type { ValidMatchEntry } from './engineMatchModel';

/** Turnier mit der aktuellen Engine-Ansicht EINES Spiels überlagert (React hat evtl. noch nicht neu gerendert). */
export function withEngineResult(tournament: Tournament, entry: ValidMatchEntry, view: MatchEngineView | null, accountId: string): Tournament {
  const match = tournament.matches.find((m) => m.id === entry.externalId);
  if (!view || !match) {
    return tournament;
  }
  const fields = withAdvancement(engineOverlayFields(view, entry.ctx), match, accountId === GUEST_ACCOUNT_ID);
  return applyEngineOverlay(tournament, new Map([[entry.externalId, fields]]));
}

export { applySlotUpdates, hasSlots, slotUpdatesAfterResult } from '../core/services/koSlotUpdates';
