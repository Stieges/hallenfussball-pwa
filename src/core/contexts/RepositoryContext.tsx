// eslint-disable-next-line no-restricted-imports -- TODO(layering): RepositoryContext ist React-Bridge in core/; sollte mittelfristig nach hooks/ oder src/contexts/ migrieren. Bewusster Verstoß gegen "core/ ist framework-free". Siehe .claude/conventions/LAYERING.md
import React, { createContext, useContext, useMemo, useEffect, useRef } from 'react';
import { ITournamentRepository } from '../repositories/ITournamentRepository';
import { ILiveMatchRepository } from '../repositories/ILiveMatchRepository';
import { LocalStorageRepository } from '../repositories/LocalStorageRepository';
import { LocalStorageLiveMatchRepository } from '../repositories/LocalStorageLiveMatchRepository';
import { SupabaseRepository } from '../repositories/SupabaseRepository';
import { SupabaseLiveMatchRepository } from '../repositories/SupabaseLiveMatchRepository';
import { OfflineRepository } from '../repositories/OfflineRepository';
import { usesCloudRepository } from '../repositories/usesCloudRepository';
import { setActiveTournamentSyncSource } from '../repositories/activeTournamentSyncSource';
import { isSupabaseConfigured } from '../../lib/supabase';
import { RealtimeEnabledContext } from '../../lib/realtimeEnabled';

// ============================================================================
// TYPES
// ============================================================================

/**
 * Minimal user info needed by RepositoryProvider to decide which repos to use.
 * Defined here to avoid importing from features/auth (dependency inversion).
 */
interface RepositoryUser {
    globalRole: string;
    /** A-07b (@FU-006): Konto, dem die Warteschlange gehoert (Pflicht: jede Queue hat ein Konto). */
    id: string;
}

interface RepositoryContextValue {
    tournamentRepository: ITournamentRepository;
    liveMatchRepository: ILiveMatchRepository;
    /** True if using Supabase with realtime capabilities */
    isRealtimeEnabled: boolean;
    /** Supabase-specific repo for subscriptions (null if not available) */
    supabaseLiveMatchRepo: SupabaseLiveMatchRepository | null;
    /**
     * Ausschließlich LESENDER Supabase-Live-Repo für anonyme Zuschauer und Hallen-Monitore.
     * Verfügbar sobald Supabase konfiguriert ist — auch ohne angemeldeten Nutzer.
     * Bewusst getrennt von `liveMatchRepository`: Der Schreibpfad (MutationQueue/OfflineRepository)
     * bleibt unverändert; Schreibversuche scheiterten ohnehin an RLS, anonyme UIs versuchen sie nie.
     * Konsumenten entscheiden sich über useLiveMatches(id, { allowPublicRealtime }) ausdrücklich dafür.
     */
    publicLiveMatchRepo: SupabaseLiveMatchRepository | null;
}

// ============================================================================
// CONTEXT
// ============================================================================

/** Nur für Prüfstände/Tests exportiert (Daten ohne Cloud einspeisen); Anwendungscode nutzt `useRepositories`. */
// eslint-disable-next-line react-refresh/only-export-components -- Prüfstand-Zugang (Kontext statt Komponente)
export const RepositoryContext = createContext<RepositoryContextValue | null>(null);

export const RepositoryProvider: React.FC<{ children: React.ReactNode; user: RepositoryUser | null }> = ({ children, user }) => {
    const supabaseLiveMatchRepoRef = useRef<SupabaseLiveMatchRepository | null>(null);
    const publicLiveMatchRepoRef = useRef<SupabaseLiveMatchRepository | null>(null);

    // A-07b Fixrunde 1 (@FU-006, @FU-013): Repos nur bei Konto- oder Rollenwechsel neu bauen.
    // TOKEN_REFRESHED liefert ein neues user-Objekt mit gleicher id; daran darf die Queue nicht wechseln.
    const isSignedIn = Boolean(user);
    const userId = user?.id;
    const userRole = user?.globalRole;

    const value = useMemo(() => {
        // Always need local repos
        const localTournamentRepo = new LocalStorageRepository();
        const localLiveMatchRepo = new LocalStorageLiveMatchRepository();

        // Anon-Lese-Repo: unabhängig vom User, nur an isSupabaseConfigured gebunden.
        // SupabaseLiveMatchRepository hat keinen Konstruktor-Guard; alle Methoden prüfen intern.
        const publicLiveMatchRepo = isSupabaseConfigured ? new SupabaseLiveMatchRepository() : null;
        publicLiveMatchRepoRef.current = publicLiveMatchRepo;

        // Use Supabase repos if:
        // 1. Supabase is configured AND
        // 2. User exists AND
        // 3. User is NOT a local guest (local guests have globalRole='guest')
        //
        // This includes:
        // - Authenticated users (email/password, OAuth)
        // - Anonymous Supabase users (isAnonymous=true, can sync to cloud)
        //
        // Excludes:
        // - Local guests (globalRole='guest', localStorage only)
        const canUseSupabase = usesCloudRepository(isSignedIn ? { globalRole: userRole } : null, isSupabaseConfigured);

        if (canUseSupabase) {
            try {
                const supabaseTournamentRepo = new SupabaseRepository();
                // @FU-122 (C-DOPPELTE-SENDUNG-NACH-NEULADEN): React ruft diese Fabrik mehrfach auf und verwirft Ergebnisse
                // (StrictMode). Die Warteschlange startet deshalb erst im Effekt unten, nur für das übernommene Repo.
                const offlineTournamentRepo = new OfflineRepository(localTournamentRepo, supabaseTournamentRepo, userId, { autoStartQueue: false });

                // Create Supabase live match repo
                const supabaseLiveMatchRepo = new SupabaseLiveMatchRepository();
                supabaseLiveMatchRepoRef.current = supabaseLiveMatchRepo;

                return {
                    tournamentRepository: offlineTournamentRepo,
                    liveMatchRepository: supabaseLiveMatchRepo,
                    isRealtimeEnabled: true,
                    supabaseLiveMatchRepo: supabaseLiveMatchRepo,
                    publicLiveMatchRepo,
                };
            } catch (e) {
                console.error('RepositoryProvider: Failed to init Supabase repos', e);
                supabaseLiveMatchRepoRef.current = null;
                return {
                    tournamentRepository: localTournamentRepo,
                    liveMatchRepository: localLiveMatchRepo,
                    isRealtimeEnabled: false,
                    supabaseLiveMatchRepo: null,
                    publicLiveMatchRepo,
                };
            }
        }

        // Fallback / Guest -> Local Only
        supabaseLiveMatchRepoRef.current = null;
        return {
            tournamentRepository: new LocalStorageRepository({ viewer: 'guest' }),
            liveMatchRepository: localLiveMatchRepo,
            isRealtimeEnabled: false,
            supabaseLiveMatchRepo: null,
            publicLiveMatchRepo,
        };
    }, [isSignedIn, userId, userRole]);

    // A-06f Teil 1 (Brief A7): Bei Objektwechsel (Konto/Abmeldung) die Queue des alten Repos abraeumen.
    // Kein Cleanup beim Unmount; StrictMode loest im Mount keinen dispose aus (gleiches Objekt).
    const activeQueueRef = useRef<OfflineRepository['mutationQueue'] | null>(null);
    useEffect(() => {
        const queue = value.tournamentRepository instanceof OfflineRepository
            ? value.tournamentRepository.mutationQueue
            : null;
        const previous = activeQueueRef.current;
        if (previous && previous !== queue) {
            previous.dispose();
        }
        activeQueueRef.current = queue;
        // @FU-122: nur das übernommene Repo startet seine Queue (verworfene Fabrik-Ergebnisse senden nie); start() wirkt je
        // Instanz einmal, ein zweiter Effekt-Lauf im StrictMode ändert nichts.
        queue?.start();
        // Review A-11 A4 (@FU-098): Rechte-Frage erkennt „angelegt, noch nicht in der Cloud“ über das Konto-Repo.
        const repo = value.tournamentRepository;
        setActiveTournamentSyncSource(repo instanceof OfflineRepository
            ? { isAwaitingFirstUpload: (id) => repo.isAwaitingFirstUpload(id), subscribe: (listener) => repo.subscribeSync(listener) }
            : null);
    }, [value]);

    // Cleanup subscriptions on unmount
    useEffect(() => {
        return () => {
            supabaseLiveMatchRepoRef.current?.unsubscribeAll();
            publicLiveMatchRepoRef.current?.unsubscribeAll();
        };
    }, []);

    return (
        <RepositoryContext.Provider value={value}>
            <RealtimeEnabledContext.Provider value={value.isRealtimeEnabled}>
                {children}
            </RealtimeEnabledContext.Provider>
        </RepositoryContext.Provider>
    );
};

// ============================================================================
// HOOKS
// ============================================================================

/**
 * @deprecated Use useRepositories() instead for full context
 */
// eslint-disable-next-line react-refresh/only-export-components
export const useRepositoryContext = () => {
    const context = useContext(RepositoryContext);
    if (!context) {
        throw new Error('useRepositoryContext must be used within a RepositoryProvider');
    }
    // For backwards compatibility, return just the tournament repository
    return context.tournamentRepository;
};

/**
 * Access all repositories and realtime capabilities
 */
// eslint-disable-next-line react-refresh/only-export-components
export const useRepositories = () => {
    const context = useContext(RepositoryContext);
    if (!context) {
        throw new Error('useRepositories must be used within a RepositoryProvider');
    }
    return context;
};

/**
 * Access just the live match repository
 */
// eslint-disable-next-line react-refresh/only-export-components
export const useLiveMatchRepository = () => {
    const context = useContext(RepositoryContext);
    if (!context) {
        throw new Error('useLiveMatchRepository must be used within a RepositoryProvider');
    }
    return context.liveMatchRepository;
};

/**
 * Null-sicherer Zugriff auf dasselbe Live-Repo-Service, das auch das Cockpit liest
 * (ILiveMatchRepository.getAll). Ohne RepositoryProvider im Baum (isolierte
 * Komponenten-Tests, rein lokale Nutzung) wird `null` geliefert statt zu werfen —
 * dann entscheidet die lokale Match-Liste allein (Ruling W1).
 */
// eslint-disable-next-line react-refresh/only-export-components
export const useOptionalLiveMatchRepository = (): ILiveMatchRepository | null => {
    return useContext(RepositoryContext)?.liveMatchRepository ?? null;
};
