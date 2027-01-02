
import { z } from 'zod';
import { generateUniqueId } from '../../utils/idGenerator';
import { safeLocalStorage } from '../utils/safeStorage';
import { captureFeatureError } from '../../lib/sentry';
import { definitiveRejectionReason, isTransientMutationError, isVersionConflict, OwnDecisionConflictError, type DefinitiveRejectionReason, type StoredRejectionReason } from '../errors';
import { StorageError } from '../storage/StorageError';
import { QueueInFlight, QueueRetryTimer, globalQueueTimers, HOLD_RETRY_MS, isAuthExpired, type QueueTimers } from './mutationQueueRetry';
import { REQUEST_TIMEOUT_MS } from '../utils/syncRetryTiming';

/**
 * Structural (not enum-restricted) validation for a queued mutation item.
 *
 * The tournament queue's original schema (MutationItemSchema) restricted
 * `type` to a fixed enum of tournament mutation types. That restriction is
 * tournament-specific business logic, not shared machinery, so it does not
 * belong here — hard-coding it into the generic class would silently drop
 * every item for any other TType union (e.g. a future Tournament-Series
 * queue) at load time. This schema validates the same shape without
 * constraining `type` to a specific set of literals; for every value that
 * was ever valid under the old enum-restricted schema, validation outcome
 * is unchanged.
 */
const GenericMutationItemSchema = z.object({
    id: z.string(),
    type: z.string(),
    payload: z.unknown(),
    timestamp: z.number(),
    retryCount: z.number(),
    // Weg 3 PR 3 (@FU-140): fehlt bei Einträgen im alten Format – sie gelten als unversucht
    attempted: z.boolean().optional(),
    // @FU-160: Zeitpunkt der ersten Eingabe – bleibt bei „Erneut versuchen“ erhalten (fehlt: `timestamp`)
    firstTimestamp: z.number().optional(),
});

const GenericFailedMutationItemSchema = GenericMutationItemSchema.extend({
    failedAt: z.number(),
    lastError: z.string().optional(),
    conflict: z.boolean().optional(),
    ownDecision: z.boolean().optional(),
    discardedCopy: z.boolean().optional(),
    // Review A3: tolerant – ein Grund einer neueren App-Version macht den Eintrag nicht ungültig (siehe knownRejection)
    rejection: z.unknown().optional(),
    superseded: z.boolean().optional(),
});

/** Nachblick #344 A3: jede abgelegte Ablehnung ist hier bekannt – ein neuer Grund ohne Eintrag ist ein Typfehler. */
const STORED_REJECTIONS: Record<StoredRejectionReason, true> = { invalidValue: true, tournamentGone: true, tournamentFinished: true };
const KNOWN_REJECTIONS = Object.keys(STORED_REJECTIONS) as StoredRejectionReason[];

/**
 * BP-1 Review A3 (@FU-004, @FU-126): Grund beim Laden. Unbekannte Werte (z. B. von einer neueren App-Version) gelten als
 * „unklar“ (kein eigener Grund) – der Eintrag bleibt erhalten und wird nie still verworfen.
 */
function knownRejection(value: unknown): FailedMutationItem['rejection'] {
    return KNOWN_REJECTIONS.find((known) => known === value);
}

/**
 * Merkmale eines abgelegten Eintrags je Grund. Die Fallunterscheidung ist vollständig (`never`): ein neuer Grund in
 * `DefinitiveRejectionReason` ohne Zuordnung hier ist ein Typfehler, statt still „ohne Grund, mit Erneut versuchen“ zu landen.
 */
function deadLetterMarks(reason: DefinitiveRejectionReason | 'discardedCopy' | undefined, ownDecision: boolean): Pick<FailedMutationItem, 'conflict' | 'ownDecision' | 'discardedCopy' | 'rejection'> {
    switch (reason) {
        case undefined:
            return {};
        case 'conflict':
            return ownDecision ? { conflict: true, ownDecision: true } : { conflict: true };
        case 'discardedCopy':
            return { discardedCopy: true };
        case 'invalidValue':
        case 'tournamentGone':
        case 'tournamentFinished':
            return { rejection: reason };
        default: {
            const unhandled: never = reason;
            return unhandled;
        }
    }
}

/**
 * A requested change to be persisted to the cloud, generic over the
 * consumer's mutation-type union.
 */
export interface GenericMutationItem<TType extends string> {
    id: string;
    type: TType;
    payload: unknown;
    timestamp: number;
    retryCount: number;
    /** Weg 3 PR 3 (@FU-140): vor dem ersten Senden gesetzt, bleibt bis zum Ende des Eintrags (auch über den Neustart). */
    attempted?: boolean;
    /** @FU-160: nach „Erneut versuchen“ der Zeitpunkt der ursprünglichen Eingabe; sonst gilt `timestamp`. */
    firstTimestamp?: number;
}

export const MAX_RETRIES = 5;

/** @FU-106 (Auflage A1): Grund im Dead-Letter, wenn ein Eintrag aus einer verworfenen Kopie nicht gesendet wurde. */
export const DISCARDED_COPY_ERROR = 'Dieser Stand beruht auf einer verworfenen Änderung und wurde nicht gesendet.';

/**
 * A mutation that failed permanently (exceeded max retries)
 */
export interface FailedMutationItem<TType extends string = string> extends GenericMutationItem<TType> {
    failedAt: number;
    lastError?: string;
    /** @FU-106: abgelehnt, weil ein anderes Gerät inzwischen gespeichert hat (Versionskonflikt). */
    conflict?: boolean;
    /** @W2A-077: der Konflikt geht auf eine eigene Gleichstands-Entscheidung dieses Geräts zurück, nicht auf ein anderes Gerät. */
    ownDecision?: boolean;
    /**
     * @FU-109 (Befund C-VERWORFEN-FALSCHER-GRUND): nicht gesendet, weil die Kopie nach „Verwerfen“ noch auf den Stand des
     * Servers wartet (z. B. Server nicht erreichbar). Kein Konflikt mit einem anderen Gerät; „Erneut versuchen“ hilft nicht.
     */
    discardedCopy?: boolean;
    /**
     * BP-1 (@FU-126, Befund C-ENDGUELTIG-SOFORT-MELDEN): vom Server eindeutig abgelehnt, ohne Wiederholung abgelegt.
     * `invalidValue`: ungültiger Wert; `tournamentGone`: Turnier gibt es nicht mehr (@FU-123); `tournamentFinished`: Turnier ist
     * abgeschlossen (R3-2a, 55000). Ein Konflikt trägt weiter `conflict`.
     */
    rejection?: StoredRejectionReason;
    /** @FU-160: Der Server hat inzwischen eine neuere Eingabe bestätigt, die diese ersetzt. Der Eintrag bleibt in der Liste (@FU-004). */
    superseded?: boolean;
}

/** Letzter Fehlerabschluss; 'auth' = Anmeldung abgelaufen, die Einträge warten (@FU-158). */
export type QueueFailureKind = 'transient' | 'permanent' | 'auth' | 'storage' | 'storageBlocked';

/**
 * Status info for subscribers
 */
export interface MutationQueueStatus {
    pendingCount: number;
    failedCount: number;
}

/**
 * Configuration for a GenericMutationQueue instance. Everything that used to
 * be hard-wired to tournaments (storage keys, the executor switch, the
 * coalesce rules, the Sentry feature tag) is injected here.
 */
export interface MutationQueueConfig<TType extends string> {
    storageKey: string;
    failedStorageKey: string;
    /** Führt eine Mutation gegen das Remote aus; wirft bei Fehler (Retry-Semantik der Queue). */
    execute: (item: GenericMutationItem<TType>) => Promise<void>;
    /** Coalesce-Schlüssel oder null (kein Coalescing) — Semantik wie Bestand. */
    coalesceKey: (type: TType, payload: unknown) => string | null;
    /**
     * BP-1 (@FU-125, @BM-072; Befunde C-METADATEN-ZUSAMMENFASSEN-VERLIERT-FELDER, -VERDRAENGT-TEILEN): Nutzlast nach dem Zusammenfassen mit dem letzten
     * wartenden Eintrag gleichen Schlüssels, oder `null` = nicht zusammenfassbar (der neue Eintrag wird angehängt, die
     * Reihenfolge bleibt). Ohne Angabe ersetzt die neue Nutzlast die alte (Bestand).
     */
    coalescePayload?: (type: TType, existing: unknown, incoming: unknown) => unknown;
    /** Sentry-Feature-Tag (Bestand: 'sync'). */
    sentryFeature: string;
    /**
     * Optional guard restricting which `type` values are accepted at load.
     * An item whose type fails this check is rejected exactly like a
     * schema-invalid item (filtered out, same Sentry/logging path) — it
     * never enters the queue. This exists because an unrecognized type that
     * *does* enter the queue can sit at the head and head-of-line-block
     * every mutation behind it: transient failures retry via timer 1/2/5/5/5 s
     * without counting, real ones count and pause 30 s (nudges via
     * `processIfDue`, `enqueue` and `online` wait that out), from MAX_RETRIES on the head is
     * dead-lettered (process() intentionally `break`s, not `continue`s).
     *
     * When omitted, every structurally-valid item is accepted (today's
     * default for a consumer that doesn't need this — e.g. a future
     * Tournament-Series queue that hasn't opted in yet).
     */
    isKnownType?: (type: string) => boolean;
    /** Injizierbare Timer (Standard: globale Wrapper wie MatchEngineProvider.tsx:72-75). */
    timers?: QueueTimers;
    /** A-08f3c2 (Regel Q): Bereich eines Eintrags (Turnier-ID) für `completedCount`/`hasPending`/`hasFailed`. */
    scopeOf?: (type: TType, payload: unknown) => string | null;
    /**
     * @FU-106 (Auflage A1, review-ca67): Typen, die den ganzen Inhalt des Bereichs tragen. Ist der Bereich nach „Verwerfen“
     * eines Konflikts gemerkt, gehen sie nicht zum Server, sondern sofort als Konflikt in den Dead-Letter.
     */
    wholeCopyTypes?: readonly TType[];
    /**
     * @FU-110: nach einem erfolgreich gesendeten Eintrag neue Nutzlasten für wartende Einträge (id → payload), z. B. eine
     * gestiegene Prüf-Version. Ohne Angabe bleiben wartende Einträge unverändert.
     */
    rebasePending?: (done: GenericMutationItem<TType>, pending: readonly GenericMutationItem<TType>[]) => ReadonlyArray<{ id: string; payload: unknown }> | undefined;
    /**
     * A-15c (@TM-117): Typen, nach deren Konflikt der Bereich sofort den Cloud-Stand braucht (wie nach „Verwerfen“, @FU-106) –
     * die lokale Kopie trägt dann eine Wirkung, die der Server nicht übernommen hat. Ohne Angabe: keine.
     */
    cloudCopyOnConflict?: readonly TType[];
    /**
     * Weg 3 PR 3 (@FU-140, Auflage A1): Typen, deren Eintrag vor dem ersten Senden die dauerhafte Marke „versucht“ bekommt.
     * Ein versuchter Eintrag wird nie mehr mit einer neuen Änderung zusammengefasst – der Server hat ihn womöglich schon
     * übernommen, eine geänderte Nutzlast träfe dort auf Version n+1 und gälte fälschlich als fremde Änderung.
     */
    attemptMarkTypes?: readonly TType[];
    /**
     * @FU-122 (Befund C-DOPPELTE-SENDUNG-NACH-NEULADEN): Standard `true` – der Konstruktor startet die Queue (`online`-Zuhörer,
     * erster Durchgang). `false`: erst `start()` startet sie. Für Besitzer, die die Queue in der Render-Phase bauen
     * (`RepositoryProvider`, `useMemo`): React ruft die Fabrik dort mehrfach auf und verwirft Ergebnisse (StrictMode); eine
     * verworfene, schon gestartete Instanz sendet die gespeicherten Einträge ein zweites Mal.
     */
    autoStart?: boolean;
    /** @FU-160: Ersetzt ein bestätigter Eintrag dieses Typs einen abgelegten jenes Typs desselben Bereichs? Ohne Angabe: nie. */
    supersedes?: (done: TType, failed: TType) => boolean;
}

/**
 * Offline-first mutation queue machinery: persists to localStorage, retries
 * transient failures via timer 1/2/5/5/5 s without counting; real failures
 * count and pause 30 s (nudges via `processIfDue`, `enqueue` and `online`
 * wait that out); from MAX_RETRIES on the item is dead-lettered. Coalesces duplicate mutations,
 * validates on load with Zod, and notifies subscribers of status changes.
 *
 * Tournament-specific behaviour (mutation types, executor, coalesce rules,
 * storage keys) is injected via MutationQueueConfig — see MutationQueue.ts
 * for the tournament specialization.
 */
export class GenericMutationQueue<TType extends string> {
    private queue: GenericMutationItem<TType>[] = [];
    private failedQueue: FailedMutationItem<TType>[] = [];
    private isProcessing = false;
    private disposed = false;
    private started = false;
    private retryTimer: QueueRetryTimer;
    private inFlight: QueueInFlight;
    private lastFailure: QueueFailureKind | null = null;
    private listeners: ((status: MutationQueueStatus) => void)[] = [];
    private readonly storageReported = new Set<string>(); // A-07i Fixrunde 1: Sentry je Ursache nur einmal
    private readonly completed = new Map<string, number>(); // A-08f3c2: erledigte Einträge je Bereich (H1)
    /** @FU-106: Bereiche, deren Kopie nach „Verwerfen“ den Cloud-Stand braucht (dauerhaft gespeichert). */
    private cloudCopyNeeded = new Set<string>();

    constructor(private config: MutationQueueConfig<TType>) {
        const timers = config.timers ?? globalQueueTimers();
        this.retryTimer = new QueueRetryTimer(timers, () => {
            void this.process();
        });
        this.inFlight = new QueueInFlight(timers);
        this.load();
        this.loadFailed();
        this.loadCloudCopyNeeded();
        if (config.autoStart !== false) { this.start(); }
    }

    /**
     * Startet die Queue: `online`-Zuhörer anmelden und mit Netz den ersten Durchgang anstoßen. Wirkt je Instanz einmal; nach
     * `dispose()` nicht mehr (@FU-122: eine entsorgte oder nie übernommene Instanz sendet nichts von selbst).
     */
    public start(): void {
        if (this.started || this.disposed) { return; }
        this.started = true;
        if (typeof window !== 'undefined') {
            window.addEventListener('online', this.handleOnline);
            if (navigator.onLine) {
                void this.process();
            }
        }
    }

    private readonly handleOnline = (): void => {
        // @FU-109: wartet ein verworfenes Turnier auf den Stand des Servers, melden – die Zuhörer laden ihn sofort nach
        if (this.cloudCopyNeeded.size > 0) { this.notifyListeners(); }
        if (this.retryTimer.inPause) { return; } // A-06d2: während der 30-s-Pause kein Versuch
        // eslint-disable-next-line no-console
        if (import.meta.env.DEV) { console.log('MutationQueue: Online detected, processing queue...'); }
        void this.process();
    };

    /**
     * Add a mutation to the queue and persist it.
     * Triggers processing immediately if online.
     *
     * COALESCING: For certain mutation types, existing pending mutations
     * for the same entity will be replaced instead of duplicated.
     * This prevents queue bloat during rapid updates (e.g., team renaming).
     */
    public enqueue(type: TType, payload: unknown): void {
        // Try to coalesce with existing mutation
        const coalesceKey = this.config.coalesceKey(type, payload);
        if (coalesceKey) {
            // Kopf-Schutz (A-06e): solange ein Durchgang läuft oder ein Versuch
            // gemerkt ist, ist Index 0 gesperrt; Zusammenfassen immer in den
            // LETZTEN Treffer (Rückwärtsschleife, kein findLastIndex/ES2023).
            const headLocked = this.isProcessing || this.inFlight.isActive;
            let existingIndex = -1;
            for (let i = this.queue.length - 1; i >= 0; i--) {
                if (i === 0 && headLocked) { continue; }
                if (this.queue[i].attempted) { continue; } // @FU-140 (A1): in einen versuchten Eintrag wandert nichts mehr hinein
                if (this.config.coalesceKey(this.queue[i].type, this.queue[i].payload) === coalesceKey) { existingIndex = i; break; }
            }

            const merged = existingIndex === -1 ? null
                : this.config.coalescePayload ? this.config.coalescePayload(type, this.queue[existingIndex].payload, payload) : payload;
            if (existingIndex !== -1 && merged !== null) {
                // Replace existing mutation with newer (or merged) payload
                this.queue[existingIndex] = {
                    ...this.queue[existingIndex],
                    payload: merged,
                    timestamp: Date.now(),
                    // Keep retryCount from existing item (don't reset on coalesce)
                };
                this.save();
                this.notifyListeners();

                if (import.meta.env.DEV) {
                    // eslint-disable-next-line no-console
                    console.log(`MutationQueue: Coalesced ${type} for ${coalesceKey}`);
                }

                // Still trigger processing (A-06d2: nicht während der 30-s-Pause)
                if (navigator.onLine && !this.retryTimer.inPause) {
                    void this.process();
                }
                return;
            }
        }

        // No coalescing possible - add new item
        const item: GenericMutationItem<TType> = {
            id: generateUniqueId(),
            type,
            payload,
            timestamp: Date.now(),
            retryCount: 0
        };

        this.queue.push(item);
        this.save();
        this.notifyListeners();

        // Optimistic processing (A-06d2: nicht während der 30-s-Pause)
        if (navigator.onLine && !this.retryTimer.inPause) {
            void this.process();
        }
    }

    public getPendingCount(): number { return this.queue.length; }

    public getFailedCount(): number { return this.failedQueue.length; }

    public getFailedMutations(): FailedMutationItem<TType>[] { return [...this.failedQueue]; }

    public getStatus(): MutationQueueStatus {
        return { pendingCount: this.queue.length, failedCount: this.failedQueue.length };
    }

    private inScope(item: GenericMutationItem<TType>, scope: string): boolean { return this.config.scopeOf?.(item.type, item.payload) === scope; }
    /** A-08f3c2 (Regel Q, H1): erfolgreich gesendete Einträge des Bereichs seit dem Start der Instanz. */
    public completedCount(scope: string): number { return this.completed.get(scope) ?? 0; }
    /** A-08f3c2: wartet ein Eintrag des Bereichs? */
    public hasPending(scope: string): boolean { return this.queue.some((item) => this.inScope(item, scope)); }
    /** Wartende Einträge des Bereichs (Kopf der Turnierverwaltung). */
    public pendingItems(scope: string): GenericMutationItem<TType>[] { return this.queue.filter((item) => this.inScope(item, scope)); }
    /** Abgelegte Einträge des Bereichs. */
    public failedItems(scope: string): FailedMutationItem<TType>[] { return this.failedQueue.filter((item) => this.inScope(item, scope)); }
    /** A-15c: wartet ein Eintrag des Bereichs mit einem dieser Typen? */
    public hasPendingOf(scope: string, types: readonly TType[]): boolean {
        return this.queue.some((item) => types.includes(item.type) && this.inScope(item, scope));
    }
    /** A-08f3c2 (H2): liegt ein Eintrag des Bereichs mit einem dieser Typen im Dead-Letter? */
    public hasFailed(scope: string, types: readonly TType[]): boolean {
        return this.failedQueue.some((item) => types.includes(item.type) && this.inScope(item, scope));
    }

    /** Letzter Fehlerabschluss (A-06e): 'transient' | 'permanent' | null nach Erfolg; 'storage' = Gerätespeicher voll (A-07i). */
    public getLastFailure(): QueueFailureKind | null {
        // @FU-160: ein echter Fehler gehört zu einem Versuch – warten nur noch nicht versuchte Einträge, gilt er für sie nicht.
        const stale = this.lastFailure === 'permanent' && this.queue.length > 0 && this.queue.every((item) => item.retryCount === 0);
        return stale ? null : this.lastFailure;
    }

    public subscribe(listener: (status: MutationQueueStatus) => void): () => void {
        this.listeners.push(listener);
        return () => { this.listeners = this.listeners.filter(l => l !== listener); };
    }

    private notifyListeners() { this.listeners.forEach(l => l(this.getStatus())); }

    /**
     * Move a failed mutation to the dead-letter queue
     */
    private moveToDeadLetter(item: GenericMutationItem<TType>, error?: string, reason?: DefinitiveRejectionReason | 'discardedCopy', ownDecision = false): void {
        const failedItem: FailedMutationItem<TType> = {
            ...item,
            failedAt: Date.now(),
            lastError: error,
            ...deadLetterMarks(reason, ownDecision),
        };
        this.failedQueue.push(failedItem);
        this.saveFailed();
        // eslint-disable-next-line no-console
        if (import.meta.env.DEV) { console.log(`MutationQueue: Moved ${item.id} to dead-letter queue`); }
    }

    /** Kopf der Warteschlange in den Dead-Letter (Sentry wie bisher) – nach MAX_RETRIES oder bei eindeutiger Ablehnung. */
    private deadLetterHead(item: GenericMutationItem<TType>, error: unknown, reason?: DefinitiveRejectionReason): void {
        const errorMessage = error instanceof Error ? error.message : 'Unknown error';
        if (error instanceof Error) { captureFeatureError(error, this.config.sentryFeature, 'deadLetter', { mutationType: item.type, mutationId: item.id }); }
        this.queue.shift();
        this.moveToDeadLetter(item, errorMessage, reason, error instanceof OwnDecisionConflictError);
        // A-15c (@TM-117): nach einem Konflikt zeigt das Gerät wieder den Stand des Servers (nur für die gewählten Typen)
        if (reason === 'conflict' && this.config.cloudCopyOnConflict?.includes(item.type)) { this.markCloudCopyNeeded([{ ...item, failedAt: Date.now() }]); }
        this.lastFailure = 'permanent';
        this.save();
        this.notifyListeners();
    }

    /**
     * Retry a specific failed mutation
     * Moves it back to the regular queue for processing
     */
    public retryFailedMutation(id: string): boolean {
        const index = this.failedQueue.findIndex(item => item.id === id);
        if (index === -1) {
            return false;
        }

        const [failedItem] = this.failedQueue.splice(index, 1);
        this.saveFailed();

        // @FU-140: „Erneut senden“ nimmt die Marke bewusst nicht mit. Der Eintrag lag erst nach einer eindeutigen Antwort des
        // Servers (Ablehnung, Konflikt, erschöpfte Versuche) in der Fehlerliste; dies ist ein neuer Wunsch der Leitung und gilt
        // wieder als unversucht (er bekommt die Marke vor dem Senden erneut).
        // Reset retry count and re-enqueue
        const retriedItem: GenericMutationItem<TType> = {
            id: failedItem.id,
            type: failedItem.type,
            payload: failedItem.payload,
            timestamp: Date.now(),
            retryCount: 0,
            firstTimestamp: failedItem.firstTimestamp ?? failedItem.timestamp,
        };

        this.queue.push(retriedItem);
        this.save();
        this.notifyListeners();

        // eslint-disable-next-line no-console
        if (import.meta.env.DEV) { console.log(`MutationQueue: Retrying failed mutation ${id}`); }

        // Try to process immediately
        if (navigator.onLine) {
            void this.process();
        }

        return true;
    }

    /**
     * Retry all failed mutations
     */
    public retryAllFailed(): number {
        const count = this.failedQueue.length;
        if (count === 0) {
            return 0;
        }

        // Move all failed items back to main queue (ohne Marke „versucht“, Begründung bei retryFailedMutation)
        for (const failedItem of this.failedQueue) {
            const retriedItem: GenericMutationItem<TType> = {
                id: failedItem.id,
                type: failedItem.type,
                payload: failedItem.payload,
                timestamp: Date.now(),
                retryCount: 0,
                firstTimestamp: failedItem.firstTimestamp ?? failedItem.timestamp,
            };
            this.queue.push(retriedItem);
        }

        this.failedQueue = [];
        this.saveFailed();
        this.save();
        this.notifyListeners();

        // eslint-disable-next-line no-console
        if (import.meta.env.DEV) { console.log(`MutationQueue: Retrying ${count} failed mutations`); }

        // Try to process immediately
        if (navigator.onLine) {
            void this.process();
        }

        return count;
    }

    /**
     * Clear a specific failed mutation (discard it permanently)
     */
    public clearFailedMutation(id: string): boolean {
        const index = this.failedQueue.findIndex(item => item.id === id);
        if (index === -1) { return false; }

        const discarded = this.failedQueue.splice(index, 1);
        this.saveFailed();
        this.markCloudCopyNeeded(discarded);
        this.notifyListeners();
        return true;
    }

    /**
     * Clear all failed mutations
     */
    public clearAllFailed(): number {
        const discarded = this.failedQueue;
        this.failedQueue = [];
        this.saveFailed();
        this.markCloudCopyNeeded(discarded);
        this.notifyListeners();
        return discarded.length;
    }

    /**
     * @FU-106 (Befund C-VERWERFEN-BEHAELT-VERALTETEN-STAND; Entscheidung Daniel 20.10.: „Verwerfen = immer Server-Stand“,
     * mit und ohne Konflikt): die lokale Kopie trägt nach dem Verwerfen einen Inhalt, den der Server nie bekommt. Der
     * Bereich (Turnier) wird gemerkt, bis die Kopie den Cloud-Stand übernommen hat oder der Server das Turnier nicht kennt
     * (@FU-107: dann bleibt die Kopie); bis dahin geht aus ihr nichts zum Server.
     */
    private markCloudCopyNeeded(discarded: readonly FailedMutationItem<TType>[]): void {
        const scopes = discarded.map((item) => this.config.scopeOf?.(item.type, item.payload));
        const added = scopes.filter((scope): scope is string => !!scope && !this.cloudCopyNeeded.has(scope));
        if (added.length === 0) { return; }
        added.forEach((scope) => this.cloudCopyNeeded.add(scope));
        this.saveCloudCopyNeeded();
    }

    /** @FU-106: braucht die Kopie des Bereichs den Cloud-Stand (nach „Verwerfen“ eines Konflikts)? */
    public needsCloudCopy(scope: string): boolean { return this.cloudCopyNeeded.has(scope); }
    public scopesNeedingCloudCopy(): string[] { return [...this.cloudCopyNeeded]; }
    /** @FU-106: Merkung erledigt (Cloud-Stand übernommen, Turnier am Server weg oder gelöscht). */
    public forgetCloudCopy(scope: string): void {
        if (this.cloudCopyNeeded.delete(scope)) { this.saveCloudCopyNeeded(); this.notifyListeners(); }
    }

    private carriesDiscardedCopy(item: GenericMutationItem<TType>): boolean {
        if (!this.config.wholeCopyTypes?.includes(item.type)) { return false; }
        const scope = this.config.scopeOf?.(item.type, item.payload);
        return !!scope && this.cloudCopyNeeded.has(scope);
    }

    private get cloudCopyKey(): string { return `${this.config.failedStorageKey}:cloud-copy`; }
    private saveCloudCopyNeeded(): void { this.persist(this.cloudCopyKey, [...this.cloudCopyNeeded], 'saveCloudCopyNeeded'); }
    private loadCloudCopyNeeded(): void {
        try {
            const parsed: unknown = JSON.parse(safeLocalStorage.getItem(this.cloudCopyKey) ?? '[]');
            this.cloudCopyNeeded = new Set(Array.isArray(parsed) ? parsed.filter((scope): scope is string => typeof scope === 'string') : []);
        } catch {
            this.cloudCopyNeeded = new Set();
        }
    }

    private load() {
        try {
            const raw = safeLocalStorage.getItem(this.config.storageKey);
            if (raw) {
                const parsed: unknown[] = JSON.parse(raw) as unknown[];
                this.queue = parsed.filter((item) => {
                    const result = GenericMutationItemSchema.safeParse(item);
                    if (!result.success) {
                        captureFeatureError(
                            new Error(`Invalid mutation item in queue: ${result.error.message}`),
                            this.config.sentryFeature, 'loadQueue:validation'
                        );
                        return false;
                    }
                    if (this.config.isKnownType && !this.config.isKnownType(result.data.type)) {
                        captureFeatureError(
                            new Error(`Invalid mutation item in queue: unknown type "${result.data.type}"`),
                            this.config.sentryFeature, 'loadQueue:validation'
                        );
                        return false;
                    }
                    return true;
                }) as GenericMutationItem<TType>[];
            }
        } catch (e) {
            if (import.meta.env.DEV) { console.error('MutationQueue: Failed to load queue', e); }
            if (e instanceof Error) { captureFeatureError(e, this.config.sentryFeature, 'loadQueue'); }
            this.queue = [];
        }
    }

    private save() { this.persist(this.config.storageKey, this.queue, 'saveQueue'); }

    /** A-07i (@FU-004): nur ein im echten Speicher angekommener Stand gilt als gespeichert. */
    private persist(key: string, value: unknown, action: string): void {
        if (safeLocalStorage.setItemPersisted(key, JSON.stringify(value))) { return; }
        if (Array.isArray(value) && value.length === 0) { safeLocalStorage.removeItem(key); } // A-07i Fixrunde 1 (2): leerer Stand -> veralteten Schluessel entfernen (Doppelversand)
        else if (Array.isArray(value) && this.replaceStaleList(key, value as ReadonlyArray<{ id?: unknown }>)) { return; }
        this.reportStorageFailure(action);
    }

    /**
     * BP-1 (@FU-121, @FU-122, Befunde C-QUEUE-SPEICHER-VOLL, -REST): Der Speicher hat den neuen Stand nicht genommen. Enthält
     * der abgelegte Stand Einträge, die nicht mehr warten (gesendet oder abgelegt), würde ein Neustart sie noch einmal
     * senden – ein alter Stand überschriebe dann neuere Daten. Stufen (Review A2: nie alles entfernen, solange ein vorher
     * dauerhaft abgelegter, noch wartender Eintrag existiert):
     * 1. sicherer Stand: der abgelegte Stand, gekürzt auf die noch wartenden Einträge (alte Nutzlasten) – eine echte
     *    Teilmenge des Abgelegten, passt bei Kontingent mit Gutschrift immer und sendet nichts doppelt;
     *    nimmt der Speicher nicht einmal das, wird der alte Stand entfernt (Controller F1, Störung ist gemeldet);
     * 2. nachbessern: der neue Stand vollständig, sonst die noch wartenden Einträge mit ihren aktuellen Nutzlasten.
     * Liefert `true`, wenn der neue Stand vollständig abgelegt ist.
     */
    private replaceStaleList(key: string, value: ReadonlyArray<{ id?: unknown }>): boolean {
        let stored: Array<{ id?: unknown }>;
        try {
            const parsed: unknown = JSON.parse(safeLocalStorage.getItem(key) ?? '[]');
            stored = Array.isArray(parsed) ? (parsed as Array<{ id?: unknown }>) : [];
        } catch {
            stored = [];
        }
        const current = new Set(value.map((item) => item.id));
        if (stored.every((item) => current.has(item.id))) { return false; } // nichts Veraltetes: der abgelegte Stand bleibt
        const storedWaiting = stored.filter((item) => current.has(item.id));
        if (storedWaiting.length === 0) {
            safeLocalStorage.removeItem(key);
        } else if (!safeLocalStorage.setItemPersisted(key, JSON.stringify(storedWaiting))) {
            safeLocalStorage.removeItem(key); // Speicher nimmt nichts: lieber nichts abgelegt als Gesendetes erneut senden
            return false;
        }
        if (safeLocalStorage.setItemPersisted(key, JSON.stringify(value))) { return true; }
        const storedIds = new Set(stored.map((item) => item.id));
        const stillWaiting = value.filter((item) => storedIds.has(item.id));
        if (stillWaiting.length > 0) { safeLocalStorage.setItemPersisted(key, JSON.stringify(stillWaiting)); } // sonst bleibt Stufe 1
        return false;
    }

    /** A-07i: Speichern fehlgeschlagen → Störungsanzeige „Gerätespeicher voll“ (lastFailure 'storage') + Sentry (1× je Ursache). */
    protected reportStorageFailure(action: string): void {
        this.lastFailure = safeLocalStorage.getIsAvailable() ? 'storage' : 'storageBlocked'; this.notifyListeners(); // 1b: gesperrt vs. voll
        if (!this.storageReported.has(action)) { this.storageReported.add(action); captureFeatureError(new StorageError('Warteschlange nicht dauerhaft gespeichert'), this.config.sentryFeature, action); }
    }

    private loadFailed() {
        try {
            const raw = safeLocalStorage.getItem(this.config.failedStorageKey);
            if (raw) {
                const parsed: unknown[] = JSON.parse(raw) as unknown[];
                this.failedQueue = parsed.filter((item) => {
                    const result = GenericFailedMutationItemSchema.safeParse(item);
                    if (!result.success) {
                        captureFeatureError(
                            new Error(`Invalid failed mutation item: ${result.error.message}`),
                            this.config.sentryFeature, 'loadFailedQueue:validation'
                        );
                        return false;
                    }
                    if (this.config.isKnownType && !this.config.isKnownType(result.data.type)) {
                        captureFeatureError(
                            new Error(`Invalid failed mutation item: unknown type "${result.data.type}"`),
                            this.config.sentryFeature, 'loadFailedQueue:validation'
                        );
                        return false;
                    }
                    return true;
                }).map((item) => {
                    const { rejection, ...rest } = item as FailedMutationItem<TType> & { rejection?: unknown };
                    const known = knownRejection(rejection);
                    return known ? { ...rest, rejection: known } : rest;
                });
            }
        } catch (e) {
            if (import.meta.env.DEV) { console.error('MutationQueue: Failed to load failed queue', e); }
            if (e instanceof Error) { captureFeatureError(e, this.config.sentryFeature, 'loadFailedQueue'); }
            this.failedQueue = [];
        }
    }

    private saveFailed() { this.persist(this.config.failedStorageKey, this.failedQueue, 'saveFailedQueue'); }

    /** @FU-160: abgelegte Einträge, die die bestätigte, neuere Eingabe ersetzt, bekommen die Marke `superseded`. */
    private markSuperseded(done: GenericMutationItem<TType>, scope: string): void {
        const enteredAt = (item: GenericMutationItem<TType>): number => item.firstTimestamp ?? item.timestamp;
        const replaced = this.failedQueue.filter((failed) => !failed.superseded && this.inScope(failed, scope)
            && this.config.supersedes?.(done.type, failed.type) && enteredAt(failed) <= enteredAt(done));
        if (replaced.length === 0) { return; }
        for (const failed of replaced) { failed.superseded = true; }
        this.saveFailed();
    }

    /**
     * Process the queue sequentially.
     * Stops on error (preserving order) unless max retries exceeded.
     */
    public async process(): Promise<void> {
        // A-06f: solange die Anmeldung abgelaufen ist, startet kein Lauf (auch nicht über Timer/online/enqueue).
        if (this.isProcessing || this.queue.length === 0 || this.retryTimer.authHold) { return; }
        // A-07b Fixrunde 1: eine entsorgte Instanz startet keinen Lauf mehr (Konto-/Token-Wechsel).
        if (this.disposed) { return; }
        if (!(navigator.onLine)) { return; }

        // Ein Lauf ersetzt einen anstehenden Wiederholungs-Zeitgeber.
        this.retryTimer.clear();
        this.isProcessing = true;
        let scheduleMs: number | null = null;

        try {
            // Process head of queue
            while (this.queue.length > 0) {
                // A-07b Fixrunde 1: nach dispose() kein weiterer Versuch, kein Speichern durch die alte Instanz.
                if (this.disposed || !(navigator.onLine)) { break; }

                const item = this.queue[0]; // Peek

                // @FU-106 (Auflage A1): die gemerkte Kopie trägt einen Stand, den der Server nie bekam – nicht senden, sichtbar ablegen
                if (this.carriesDiscardedCopy(item)) {
                    this.queue.shift();
                    this.moveToDeadLetter(item, DISCARDED_COPY_ERROR, 'discardedCopy'); // @FU-109: eigener Grund, kein Konflikt
                    this.save();
                    this.lastFailure = 'permanent';
                    this.notifyListeners();
                    continue;
                }

                // @FU-140 (A1): Marke „versucht“ dauerhaft VOR dem Senden speichern (der Server kann übernehmen, bevor die Antwort kommt).
                // Bewusste Grenze (voller Speicher): Nimmt der Speicher die Marke nicht, wird trotzdem gesendet – `persist` meldet
                // „Gerätespeicher voll“ (A-07i), und @FU-122 verlangt, dass Ungesendetes auch dann rausgeht. Im Arbeitsspeicher gilt
                // die Marke weiter; nur nach einem Neustart wäre der Eintrag wieder zusammenfassbar (Zustand wie vor PR 3).
                if (!item.attempted && this.config.attemptMarkTypes?.includes(item.type)) {
                    item.attempted = true;
                    this.save();
                }

                try {
                    // A-06e: gemerkter Versuch + Race gegen REQUEST_TIMEOUT_MS; A-06f Fixrunde 2: Generation am Versuch
                    await this.inFlight.attempt(item.id, () => this.config.execute(item), REQUEST_TIMEOUT_MS, this.retryTimer.authEpoch);
                } catch (error) {
                    // A-07b Fixrunde 1: entsorgte Instanz schreibt nach einem Fehler nichts mehr.
                    if (this.disposed) { break; }
                    if (import.meta.env.DEV) { console.warn(`MutationQueue: Error processing ${item.type} (${item.id})`, error); }

                    const authFailure = isAuthExpired(error);
                    if (authFailure && this.retryTimer.holdForAuth(this.inFlight.lastEpoch)) {
                        // A-06f (@FU-009): Anmeldung abgelaufen – zählt nicht, kein Zeitgeber; nur resumeAfterAuth() hebt auf.
                        this.lastFailure = 'auth'; this.notifyListeners();
                        break;
                    }

                    // Veralteter Anmeldefehler (Versuch vor resumeAfterAuth) läuft hier durch.
                    if (authFailure || isTransientMutationError(error)) {
                        // Vorübergehender Fehler (z. B. kein echtes Internet trotz
                        // navigator.onLine — Hallen-WLAN-Anmeldeseite, Server-Überlastung):
                        // zählt nicht als Fehlversuch. Item bleibt unverändert an erster
                        // Stelle stehen und wird beim nächsten Anstoß erneut versucht.
                        this.lastFailure = 'transient'; this.notifyListeners();
                        this.retryTimer.hold = false;
                        scheduleMs = this.retryTimer.takeBackoffMs();
                        break;
                    }

                    // BP-1 (@FU-126): eindeutig endgültige Ablehnung – sofort mit Grund ablegen, kein neuer Versuch
                    const rejection = definitiveRejectionReason(error);
                    if (rejection) {
                        this.deadLetterHead(item, error, rejection);
                        continue;
                    }

                    item.retryCount++;
                    this.lastFailure = 'permanent'; this.notifyListeners();

                    if (item.retryCount >= MAX_RETRIES) {
                        if (import.meta.env.DEV) { console.error(`MutationQueue: Max retries exceeded for ${item.id}. Moving to dead-letter queue.`); }
                        this.deadLetterHead(item, error, isVersionConflict(error) ? 'conflict' : undefined);
                        continue; // Continue to next item
                    } else {
                        // Keep in queue, stop processing for now (retry later)
                        this.save();
                        // Echter Fehler: feste 30-s-Sperre, bis der Zeitgeber ruft.
                        this.retryTimer.hold = true;
                        scheduleMs = HOLD_RETRY_MS;
                        // break loop to retry later
                        break;
                    }
                }

                // A-07b Fixrunde 1: Versand ist während des Laufs durch dispose() entsorgt – Eintrag nicht entfernen, nicht speichern.
                if (this.disposed) { break; }
                this.lastFailure = null;
                this.queue.shift(); // Remove handled item
                for (const next of this.config.rebasePending?.(item, this.queue) ?? []) {
                    this.queue = this.queue.map((p) => (p.id === next.id ? { ...p, payload: next.payload } : p));
                }
                const scope = this.config.scopeOf?.(item.type, item.payload);
                if (scope) { this.completed.set(scope, this.completedCount(scope) + 1); this.markSuperseded(item, scope); }
                this.retryTimer.reset();
                this.retryTimer.hold = false;
                this.save();
                this.notifyListeners();
            }
        } finally {
            this.isProcessing = false;
        }

        // Genau eine Planungsstelle (A-06d): kein Zeitgeber offline, disposed oder ohne Bedarf.
        if (this.queue.length === 0) {
            this.retryTimer.reset();
            this.retryTimer.clear();
            this.retryTimer.hold = false;
            return;
        }
        if (scheduleMs !== null && navigator.onLine && !this.disposed) {
            this.retryTimer.schedule(scheduleMs);
        }
    }

    /**
     * Anstoß von außen (resync, Sichtbarkeit) — während der 30-s-Sperre nach einem
     * echten Fehler wird kein Versuch gezählt und nichts ausgelöst.
     */
    public async processIfDue(): Promise<void> {
        if (this.retryTimer.hold) { return; }
        return this.process();
    }

    /**
     * A-06f (@FU-009): Nach erneuter Anmeldung aufrufen – hebt die Anmelde-Sperre
     * (`authHold`) auf und sendet die Queue weiter. Aufrufer: Anmelde-Ereignis
     * im Sync-Wiring (kommt mit A-06g; bis dahin bewusst ohne Aufrufer).
     * A-06d2: läuft gerade die 30-s-Pause nach einem echten Fehler, startet hier
     * nichts – der Zeitgeber sendet nach Ablauf.
     */
    public async resumeAfterAuth(): Promise<void> {
        this.retryTimer.authEpoch += 1;
        // @FU-158: die Anmeldung ist erneuert, der Hinweis verschwindet sofort (nicht erst nach der Antwort)
        if (this.lastFailure === 'auth') { this.lastFailure = null; this.notifyListeners(); }
        // A-06d2: während einer 30-s-Pause nur die Generation erhöhen (kein zählender Anstoß).
        if (!this.retryTimer.releaseAuthHold()) { return; }
        return this.process();
    }

    /** Zeitgeber/Sperre löschen, `online`-Listener abmelden; `process()`/`enqueue` arbeiten weiter. */
    public dispose(): void {
        this.disposed = true;
        this.retryTimer.clear();
        this.retryTimer.hold = false;
        if (typeof window !== 'undefined') { window.removeEventListener('online', this.handleOnline); }
    }
}
