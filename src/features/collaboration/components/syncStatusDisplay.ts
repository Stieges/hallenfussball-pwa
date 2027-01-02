/**
 * Anzeige-Konfiguration und Wartegrund fuer SyncStatusBar (A-06i, Brief A10).
 *
 * STATUS_CONFIG / LABEL_KEY_BY_STATUS wurden aus SyncStatusBar.tsx hierher verschoben,
 * damit die Bar schlank bleibt (Obergrenze 430 Zeilen).
 */

import { cssVars } from '../../../design-tokens';
import type { SyncStatus } from '../../../core/repositories/OfflineRepository';
import type { OutboxStatus } from '../../../core/match/client/outboxTypes';
import type { QueueFailureKind } from '../../../core/services/GenericMutationQueue';

// =============================================================================
// TYPES
// =============================================================================

export interface StatusConfig {
    icon: string;
    color: string;
    bgColor: string;
}

/** Wartegrund: 'authExpired' = Anmeldung abgelaufen (@FU-158), 'noInternet' = Verbindung fehlt/voruebergehend, 'disturbed' = Server-Problem, 'storageFull' = Geraetespeicher voll (A-07i). */
export type WaitReason = 'authExpired' | 'noInternet' | 'disturbed' | 'storageFull' | 'storageBlocked';

/** Fehlerklasse des letzten Versuchs der MutationQueue (`getLastFailure()`). */
export type QueueFailure = QueueFailureKind | null | undefined;

/** i18n-Schluessel je Wartegrund (Plural ueber count: _one/_other). */
export const WAITING_KEY_BY_REASON = {
    authExpired: 'syncStatus.waitingAuthExpired',
    noInternet: 'syncStatus.waitingNoInternet',
    disturbed: 'syncStatus.waitingDisturbed',
    storageFull: 'syncStatus.waitingStorageFull',
    storageBlocked: 'syncStatus.waitingStorageBlocked',
} as const satisfies Record<WaitReason, string>;

// =============================================================================
// CONFIG
// =============================================================================

// Fixrunde 1 (Review I2): nur Icon/Farbe sind statisch (React-Hook-frei, module-level) --
// der Label-TEXT kommt aus i18n (LABEL_KEY_BY_STATUS, im Component-Body ueber useTranslation).
export const STATUS_CONFIG: Record<SyncStatus, StatusConfig> = {
    synced: {
        icon: '✓',
        color: cssVars.colors.success,
        bgColor: 'transparent',
    },
    updated: {
        icon: '↓',
        color: cssVars.colors.primary,
        bgColor: 'transparent',
    },
    conflict: {
        icon: '⚠',
        color: cssVars.colors.warning,
        bgColor: cssVars.colors.warningLight,
    },
    error: {
        icon: '✕',
        color: cssVars.colors.error,
        bgColor: cssVars.colors.errorLight,
    },
    offline: {
        icon: '○',
        color: cssVars.colors.textMuted,
        bgColor: cssVars.colors.surfaceElevated,
    },
    // A-08f3c2 (M-3): Cloud-Stand nicht übernommen, weil eigene Änderungen warten oder gescheitert sind
    blocked: {
        icon: '↑',
        color: cssVars.colors.warning,
        bgColor: cssVars.colors.warningLight,
    },
};

export const LABEL_KEY_BY_STATUS: Record<SyncStatus, string> = {
    synced: 'syncStatus.label.synced',
    updated: 'syncStatus.label.updated',
    conflict: 'syncStatus.label.conflict',
    error: 'syncStatus.label.error',
    offline: 'syncStatus.label.offline',
    blocked: 'syncStatus.label.blocked',
};

/** Darstellung fuer noch wartende Eintraege ohne Konflikt/Fehler (A-06i). */
export const WAITING_CONFIG: StatusConfig = {
    icon: '↑',
    color: cssVars.colors.warning,
    bgColor: cssVars.colors.warningLight,
};

// =============================================================================
// WARTEGRUND
// =============================================================================

/**
 * Leitet aus Status, Outbox-Fehlerklasse und Queue-Fehlerklasse ab, warum Eintraege warten.
 * Reihenfolge der Regeln ist verbindlich (Brief A10):
 * 1. keine wartenden Eintraege -> null
 * 2. queueFailure 'storage' (A-07i, Geraetespeicher voll: Eintraege nicht dauerhaft gespeichert) -> 'storageFull'
 * 3. queueFailure 'auth' bei Netz -> 'authExpired' (@FU-158: nie „gestört“)
 * 4. status offline oder irgendein 'transient' (auch gemischt mit 'permanent') -> 'noInternet'
 * 5. outboxKind 'permanent' oder queueFailure 'permanent' -> 'disturbed'
 * 6. sonst null
 */
export function deriveWaitReason(input: {
    pendingCount: number;
    status: SyncStatus;
    outboxKind: OutboxStatus['lastFailureKind'];
    queueFailure: QueueFailure;
}): WaitReason | null {
    const { pendingCount, status, outboxKind, queueFailure } = input;
    if (pendingCount === 0) {
        return null;
    }
    if (queueFailure === 'storage') {
        return 'storageFull';
    }
    if (queueFailure === 'storageBlocked') {
        return 'storageBlocked';
    }
    if (queueFailure === 'auth' && status !== 'offline') {
        return 'authExpired';
    }
    if (status === 'offline' || outboxKind === 'transient' || queueFailure === 'transient') {
        return 'noInternet';
    }
    if (outboxKind === 'permanent' || queueFailure === 'permanent') {
        return 'disturbed';
    }
    return null;
}
