/**
 * Grund eines abgelegten Eintrags (@FU-108, @FU-109, @FU-126): für die Liste (`SyncFailedList`) und die Zeile im Kopf
 * der Turnierverwaltung – eine Zuordnung für beide. Aus `SyncFailedList.tsx` herausgelöst.
 */
import type { CompleteGroupMutation, FailedMutationItem } from '../../../core/services/MutationQueue';
import { carriesNewDecision } from '../../../core/repositories/groupCompletionCloud';
import type { StoredRejectionReason } from '../../../core/errors';

/** @FU-108/@FU-109/@FU-126: ein neuer Versuch schickte denselben Stand und scheiterte erneut – nur Verwerfen hilft. */
export const retryUseless = (item: FailedMutationItem): boolean => item.conflict === true || item.discardedCopy === true || item.rejection !== undefined;

type ReasonKey = 'syncStatus.discardedCopyReason' | 'syncStatus.conflictReason' | 'syncStatus.ownDecisionConflictReason'
    | 'syncStatus.invalidValueReason' | 'syncStatus.tournamentGoneReason' | 'syncStatus.tournamentFinishedReason'
    | 'syncStatus.clarificationGroupReason' | 'syncStatus.clarificationGroupDecisionReason';

/** Text je abgelegtem Grund (@FU-126, @FU-123, R3-2a @HE-070) – ein neuer Grund ohne Text ist ein Typfehler (Nachblick #344 A3). */
const REJECTION_REASON_KEYS: Record<StoredRejectionReason, ReasonKey> = {
    invalidValue: 'syncStatus.invalidValueReason',
    tournamentGone: 'syncStatus.tournamentGoneReason',
    tournamentFinished: 'syncStatus.tournamentFinishedReason',
};

/** A-15c (@TM-146, @TM-147): trug der ohne Netz nachgereichte Abschluss eine neue Gleichstands-Entscheidung? */
function itemCarriesNewDecision(item: FailedMutationItem): boolean {
    const request = (item.payload as Partial<CompleteGroupMutation> | null)?.request;
    return carriesNewDecision({ tieDecisions: request?.tieDecisions ?? [], knownDecisionIds: request?.knownDecisionIds ?? [] });
}

/** Grund je Eintrag: Konflikt, verworfener Stand, eindeutige Ablehnung (@FU-126) – je eigener Text; `null` = unklar. */
export function syncFailedReasonKey(item: FailedMutationItem): ReasonKey | null {
    if (item.discardedCopy) { return 'syncStatus.discardedCopyReason'; }
    // A-15c (@TM-116, @TM-146, @TM-147): ein nachgereichter Abschluss im Konflikt steht hier als „Klärung nötig“, mit Entscheidung
    if (item.type === 'COMPLETE_GROUP' && item.conflict) {
        return itemCarriesNewDecision(item) ? 'syncStatus.clarificationGroupDecisionReason' : 'syncStatus.clarificationGroupReason';
    }
    if (item.rejection !== undefined) { return REJECTION_REASON_KEYS[item.rejection]; }
    if (item.conflict && item.ownDecision) { return 'syncStatus.ownDecisionConflictReason'; } // @W2A-077: kein anderes Gerät
    return item.conflict ? 'syncStatus.conflictReason' : null;
}
