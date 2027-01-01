import { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import { TournamentService } from '../core/services/TournamentService';
import { Tournament, type MatchUpdate } from '../core/models/types';
import { GeneratedSchedule, generateFullSchedule } from '../core/generators';
import { calculateStandings, calculateStandingsPerGroup } from '../utils/calculations';
import { Standing } from '../types/tournament';
import { useRepositories } from '../core/contexts/RepositoryContext';
import { OfflineRepository } from '../core/repositories/OfflineRepository';
import type { ServerAbruf } from '../core/repositories/ITournamentRepository';
import { useRealtimeTournament } from './useRealtimeTournament';
import { useRealtimePollFallback } from './realtimePollFallback';
import { tournamentChannelStatusKey } from './realtimeChannelStatus';
import { useEngineOverlayForTournament, useEngineOverlaidMatchIds } from './useEngineOverlayForTournament';
import { useKitChoiceOverlay } from './useKitChoices';
import { useKoResolutionAfterAck } from './useKoResolutionAfterAck';
import { applySlotUpdates, hasSlots } from './koSlotResolution';
import { useEngineCatchUpOnCloudChange } from './useEngineCatchUpOnCloudChange';
import { gleicherStand, useErneutLesen, useNachleseBuendler, useNachlesenBeiVerbindung } from './useNachlesenBeimOeffnen';
import { subscribeDisplaySignal } from '../core/realtime/displaySignal';
import { useLifecycleLock } from './useLifecycleLock';
import { isPublicViewOnlyChange } from '../core/services/lifecycle';
import { useOptionalToast } from '../components/ui/Toast';
import { useTranslation } from 'react-i18next';

const FRESH = { fresh: true } as const;
// @FU-155: Nachlesen ohne Anlass vom Server (Verbindung steht, neuer Versuch): gleicher Stand ergibt keine neue Anzeige
const FRESH_STILL = { fresh: true, still: true } as const;

/**
 * I3 (C3a-2a Fixrunde 1, Review-Befund 4): `handleTournamentUpdate` bekommt von seinem Aufrufer
 * ein Turnier-Objekt, das der Aufrufer typischerweise aus der UEBERLAGERTEN Ausgabe dieses Hooks
 * gelesen und fuer EIN anderes Spiel geaendert hat (z. B. Spielplan-Schnelleingabe). Fuer JEDES
 * Spiel, das die Engine gerade kontrolliert, werden die Ergebnis-/Status-Felder deshalb IMMER auf
 * den ROHEN (nicht ueberlagerten) Stand zurueckgesetzt, bevor gespeichert wird -- sonst wuerden
 * Overlay-Werte (und `pending`-Ereignisse, falls der Aufrufer sie mitgenommen haette) in die
 * Rohdaten und die MutationQueue gelangen (bis V4/C3a-2b auch zum Server). Engine-Spiele haben
 * ohnehin nie einen unterstuetzten Weg, ihr Ergebnis ueber `handleTournamentUpdate` zu aendern --
 * das ist ausschliesslich der RPC/`MatchCommands` (B4/PC16).
 */
export function stripEngineOverlayFields(
    updated: Tournament,
    raw: Tournament | null,
    overlaidIds: ReadonlySet<string>,
): Tournament {
    if (!raw || overlaidIds.size === 0) {
        return updated;
    }
    const rawById = new Map(raw.matches.map((m) => [m.id, m]));
    let changed = false;
    const matches = updated.matches.map((match) => {
        if (!overlaidIds.has(match.id)) {
            return match;
        }
        const rawMatch = rawById.get(match.id);
        if (!rawMatch) {
            return match;
        }
        const restored = {
            ...match,
            scoreA: rawMatch.scoreA,
            scoreB: rawMatch.scoreB,
            overtimeScoreA: rawMatch.overtimeScoreA,
            overtimeScoreB: rawMatch.overtimeScoreB,
            penaltyScoreA: rawMatch.penaltyScoreA,
            penaltyScoreB: rawMatch.penaltyScoreB,
            matchStatus: rawMatch.matchStatus,
            decidedBy: rawMatch.decidedBy,
            advanceTeamId: rawMatch.advanceTeamId, // hf-pt8f: am Gerät gerechnete Festlegung nie zurückschreiben
            advanceShared: rawMatch.advanceShared,
            localAdvance: rawMatch.localAdvance,
            finishedAt: rawMatch.finishedAt,
            liveState: rawMatch.liveState, // C-OVERLAY-LIVESTATE-BLEIBT: das Leeren gilt nur der Anzeige, gespeichert wird der Rohstand
            kit: rawMatch.kit, // A-30a: getragene Farben kommen nur vom Server, nie aus der Ueberlagerung
        };
        if (JSON.stringify(restored) !== JSON.stringify(match)) {
            changed = true;
        }
        return restored;
    });
    return changed ? { ...updated, matches } : updated;
}

/**
 * useTournamentManager Hook
 *
 * High-level hook for full Tournament lifecycle.
 * Replaces `useTournamentSync` for components needing the full Tournament object.
 */
export function useTournamentManager(tournamentId: string) {
    // Get auth-aware repository and realtime flag
    const { tournamentRepository, isRealtimeEnabled } = useRepositories();

    // Service Instantiation (recreates if repository changes)
    const service = useMemo(() => {
        return new TournamentService(tournamentRepository);
    }, [tournamentRepository]);

    // State
    const [tournament, setTournament] = useState<Tournament | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    // @AB-062: wie der Abruf beim Server ausging (nur gemeldet, steuert nichts); 'laeuft' bis zur Antwort des ersten Abrufs
    const [serverAbruf, setServerAbruf] = useState<ServerAbruf | 'laeuft'>('laeuft');

    // @HE-086/@HE-085 (Wackler CA-7 Z5): das Fenster bleibt beim Wechsel der Turnier-Adresse stehen. Der Stand des vorigen
    // Turniers gilt ab sofort nicht mehr (Laden-Anzeige statt fremdem Inhalt), und ein noch laufendes Laden des vorigen
    // Turniers landet nie unter der neuen Adresse.
    const activeIdRef = useRef(tournamentId);
    activeIdRef.current = tournamentId;
    // @FU-155: auch ein Kontowechsel bei gleicher Adresse (neues Repository) macht laufende Ladevorgänge ungültig
    const activeRepositoryRef = useRef(tournamentRepository);
    activeRepositoryRef.current = tournamentRepository;
    const [stateId, setStateId] = useState(tournamentId);
    if (stateId !== tournamentId) {
        setStateId(tournamentId);
        setTournament(null);
        setError(null);
        setIsLoading(true);
        setServerAbruf('laeuft');
    }

    // Load Tournament
    // `holdWhenEmpty` (@W5-042): ergibt das Laden ein Turnier OHNE Spiele, bleibt `isLoading` stehen; der Aufrufer löst es mit dem
    // anschließenden frischen Lesen auf (dessen `finally` setzt es zurück). `cancelled`: eine abgebrochene Kette (Unmount, Turnier-/Dienstwechsel)
    // setzt `isLoading` nie zurück, ein neues erstes Laden hält es evtl. gerade fest. So blitzt der Hinweis „Spielplan noch nicht erstellt“ nie auf.
    const loadTournament = useCallback(async (options?: { fresh?: boolean; still?: boolean; holdWhenEmpty?: boolean; cancelled?: () => boolean }): Promise<Tournament | null | undefined> => {
        if (!tournamentId) {return undefined;}
        const stillActive = () => activeIdRef.current === tournamentId && activeRepositoryRef.current === tournamentRepository;
        let hold = false;

        try {
            if (!options?.fresh) { setIsLoading(true); } // A-08f3b: Laden-Anzeige nur beim ersten Laden
            if (!options?.fresh) { setServerAbruf('laeuft'); }
            // @FU-155: das erste Laden zeigt die Kopie auf dem Gerät; ändert der Abruf im Hintergrund sie, folgt die Anzeige
            let beantwortet = false;
            const meldeAusgang = (ausgang: ServerAbruf, neuerStand?: Tournament): void => {
                beantwortet = ausgang === 'ok';
                if (!stillActive()) { return; }
                setServerAbruf(ausgang);
                if (neuerStand) { setTournament(neuerStand); }
            };
            const data = await service.loadTournament(tournamentId, options?.fresh ? { fresh: true, onServerOutcome: meldeAusgang } : { onServerOutcome: meldeAusgang });
            if (!stillActive()) { return undefined; }
            if (!(tournamentRepository instanceof OfflineRepository)) { setServerAbruf('ok'); } // ohne Cloud-Weg gibt es nichts, was ausbleiben könnte
            hold = !!options?.holdWhenEmpty && data?.matches.length === 0;
            // @FU-155: liegt die Kopie eines anderen Kontos auf dem Gerät, liefert ein Nachlesen ohne Antwort des Servers (Fehler,
            // kein Netz) nichts – dann bleibt der gezeigte Stand. „Gibt es nicht“ als Antwort und das erste Laden gelten wie gehabt.
            const ohneStand = !!options?.fresh && !data && !beantwortet && tournamentRepository instanceof OfflineRepository;
            setTournament((prev) => (prev && (ohneStand || (options?.still && data && gleicherStand(prev, data))) ? prev : data));
            setError(null);
            return data;
        } catch (err) {
            if (!stillActive()) { return undefined; }
            console.error('Failed to load tournament:', err);
            setError('Fehler beim Laden des Turniers');
            return undefined;
        } finally {
            if (stillActive() && !hold && !options?.cancelled?.()) { setIsLoading(false); }
        }
    }, [service, tournamentId, tournamentRepository]);

    // Außen bleibt `reload` ohne Rückgabewert (Aufrufer erwarten `void | Promise<void>`)
    // @AB-062 „Nochmal versuchen“: frisches Lesen; jedes Lesen (auch Push, Takt, Wiederverbinden) meldet seinen Ausgang beim Server in `serverAbruf`
    const nochmalVersuchen = useCallback(async (): Promise<void> => { await loadTournament(FRESH); }, [loadTournament]);
    const reload = useCallback(async (options?: { fresh?: boolean }): Promise<void> => { await loadTournament(options); }, [loadTournament]);

    // Initial Load. @W5-042: das erste Laden ist local-first (die lokale Kopie steht sofort); der Cloud-Abruf läuft im Hintergrund.
    // Ändert er die Kopie, reicht `loadTournament` den neuen Stand an die Anzeige nach (@FU-155); was er verpasst hat, holt das
    // Nachlesen bei stehender Verbindung bzw. ein neuer Versuch (`useNachlesenBeimOeffnen`). Liegt lokal nur eine ältere Kopie OHNE Spiele (z. B. der Entwurf, den ein anderes Gerät
    // inzwischen festgelegt hat), folgt genau ein frisches Lesen: es hängt sich an den laufenden Abruf, führt den Stand des Servers mit
    // der lokalen Kopie zusammen und zeigt ihn an (ohne Netz bleibt die lokale Kopie). Das Lesen schreibt nie.
    // Bis das Nachlesen fertig ist (auch wenn es scheitert), bleibt die Laden-Anzeige stehen; `cancelled` verhindert das Nachlesen nach
    // Unmount oder Turnierwechsel (gesetzt wird in beiden Fällen ohnehin nur für die aktive Adresse).
    useEffect(() => {
        let cancelled = false;
        const isCancelled = () => cancelled;
        void loadTournament({ holdWhenEmpty: true, cancelled: isCancelled }).then((first) => {
            if (cancelled) { return undefined; }
            if (first?.matches.length === 0) { return loadTournament({ ...FRESH, cancelled: isCancelled }); }
            return undefined;
        });
        return () => { cancelled = true; };
    }, [loadTournament]);
    // A-08f3b (@FU-087, @FU-001): Push und Abfrage-Ausweichen lesen frisch aus der Cloud
    const loadFresh = useCallback(async (): Promise<void> => { await loadTournament(FRESH); }, [loadTournament]);
    useEngineCatchUpOnCloudChange(tournamentId); // H-1: geladene Engine-Kopien nachladen
    const loadStill = useCallback(async (): Promise<void> => { await loadTournament(FRESH_STILL); }, [loadTournament]);
    const { anstossen, nachlesen } = useNachleseBuendler(() => { void loadFresh(); }, () => { void loadStill(); });
    // @FU-106: nach „Verwerfen“ einer abgelehnten Änderung trägt die lokale Kopie den Cloud-Stand -> Anzeige nachladen
    useEffect(() => tournamentRepository instanceof OfflineRepository
        ? tournamentRepository.subscribeCloudCopyAdopted(tournamentId, () => { void loadFresh(); })
        : undefined, [tournamentRepository, tournamentId, loadFresh]);
    // @TM-168: nach bestätigtem Voll-Speichern einmal frisch lesen (die Meldung des Servers kam ggf. zu früh); liest nur, speichert nie
    useEffect(() => tournamentRepository instanceof OfflineRepository
        ? tournamentRepository.subscribeSaveConfirmed(tournamentId, anstossen)
        : undefined, [tournamentRepository, tournamentId, anstossen]);

    // @FU-102: Ein Wiederverbinden des Turnier-Kanals (Netzwechsel, Rückkehr in den Vordergrund) liest genau einmal nach, denn ein
    // Ergebnis aus der Lücke kommt über den neuen Kanal nicht mehr als Push. Das ERSTE Verbinden nach dem Öffnen liest zusammen
    // mit dem Änderungssignal nach (@FU-155).
    // Je erneutem „connected“ (auch nach „disconnected“/„paused“) läuft ein Anstoß über den Bündler (höchstens ein Lesen je
    // PUSH_COALESCE_MAX_WAIT_MS, kein Nachlese-Sturm bei flatterndem Netz). Grenze: Der Abbau des alten Kanals kann bis zu 10 s
    // dauern (`RealtimeService.startSubscription`, wartet auf `pendingRemovals`); erst danach gibt es das neue „connected“ und das
    // Nachlesen. In dieser Lücke trägt nur das Abfrage-Ausweichen (alle 5 s), sobald der Kanal als unterbrochen gemeldet wird
    // (Folgearbeit: „connecting“ melden).
    const beigetreten = useNachlesenBeiVerbindung(tournamentId, isRealtimeEnabled, nachlesen);
    const onRealtimeStatusChange = useCallback((status: string) => {
        if (status !== 'connected') { return; }
        if (!beigetreten('turnierKanal')) { anstossen(); }
    }, [beigetreten, anstossen]);

    // @AB-062 / @AB-048: Start ohne Netz meldet keinen Serverfehler (der Abruf blieb ohne Antwort); kommt das Netz zurück, liest niemand nach
    // (ohne Turnier ist der Kanal aus). Darum beim Übergang offline → online ein frisches Lesen über denselben Bündler, solange der Server noch nicht geantwortet hat.
    const serverAbrufRef = useRef(serverAbruf);
    serverAbrufRef.current = serverAbruf;
    useEffect(() => {
        const beiNetzRueckkehr = (): void => { if (serverAbrufRef.current !== 'ok') { anstossen(); } };
        window.addEventListener('online', beiNetzRueckkehr);
        return () => { window.removeEventListener('online', beiNetzRueckkehr); };
    }, [anstossen]);
    // @FU-155: mit Netz, aber ohne Antwort des Servers (volles Hallen-WLAN) folgt ein neuer Versuch
    useErneutLesen(tournamentId, serverAbruf, loadStill);

    // Realtime Subscription (only when authenticated with Supabase)
    const { isConnected: isRealtimeConnected, status: realtimeStatus } = useRealtimeTournament(
        // Only enable realtime for authenticated users with Supabase
        isRealtimeEnabled ? tournamentId : undefined,
        {
            enabled: isRealtimeEnabled && !!tournament,
            onStatusChange: onRealtimeStatusChange,
            onUpdate: () => {
                // Refetch when any tournament data changes
                if (import.meta.env.DEV) {
                    // eslint-disable-next-line no-console
                    console.log('[useTournamentManager] Realtime update received, refetching...');
                }
                anstossen();
            },
            onError: (error) => {
                if (import.meta.env.DEV) {
                    console.error('[useTournamentManager] Realtime error:', error);
                }
            },
        }
    );

    // @FU-105: Eine reine Änderung der Turnierzeile (Ort, Name, Einstellungen) löst keinen Push aus: `tournaments` steht nicht in der Publikation
    // `supabase_realtime` (RealtimeService, A-08f3b2), und `save_tournament` ändert nur Zeilen, die sich unterscheiden (kein Team-Push mehr wie beim
    // alten Voll-Speichern). Den Anstoß liefert der Datenbank-Auslöser `tournaments_signal_display_update` (Migration 20261118_006, live): ein
    // Signal auf `display:<id>`, das auch angemeldete Geräte empfangen. Dasselbe Lesen über denselben Bündler wie beim Push (kein doppeltes Lesen).
    // Der erste Beitritt zählt für das Nachlesen beim Öffnen (@FU-155); jedes Signal und jeder erneute Beitritt stößt an.
    useEffect(() => (isRealtimeEnabled && tournamentId
        ? subscribeDisplaySignal(tournamentId, anstossen, undefined, { beimErstenBeitritt: () => { beigetreten('aenderungsSignal'); } })
        : undefined), [isRealtimeEnabled, tournamentId, anstossen, beigetreten]);

    // A-08f-F (@FU-087): Turnier-Kanal unterbrochen -> Spielstand-Quelle alle 5 s nachladen, ohne Hinweis
    useRealtimePollFallback(tournamentChannelStatusKey(tournamentId), isRealtimeEnabled, loadFresh);

    // I3: welche Spiele die Engine GERADE kontrolliert (Ref, synchron waehrend des Renderns
    // aktualisiert -- kein Effekt-/Render-Zyklus, s. useEngineOverlaidMatchIds).
    const overlaidMatchIdsRef = useEngineOverlaidMatchIds(tournament);
    // R3-2b (E10): nach dem Abschluss kein save() – der Server lehnte jede Änderung mit 55000 ab
    const lifecycleLock = useLifecycleLock(tournament);

    const { t } = useTranslation('tournament');
    const toast = useOptionalToast();
    // Update Handler (matches signature of useTournamentSync). Abgeschlossen: kein Speichern, dafür ein sichtbarer Hinweis (R3-3, M-1)
    // `rethrow`: der Editor (Monitor, @ME-071) muss ein gescheitertes Speichern erfahren, sonst meldet er „Gespeichert“.
    // Alle anderen Aufrufer behalten das bisherige Verhalten (Fehler werden hier behandelt und nicht weitergereicht).
    const persistTournament = useCallback(async (updated: Tournament, rethrow: boolean) => {
        if (!lifecycleLock.saveAllowed(updated)) {
            // Abgeschlossen: nichts senden, die Anzeige zeigt wieder den Stand des Servers
            await loadTournament(FRESH);
            // R3-3 (M-1, Review #393): nicht still verwerfen. Die öffentliche Ansicht (teilen/beenden, Code erneuern)
            // läuft über eigene Wege und meldet danach nur den Stand -- das ist kein verlorenes Speichern.
            // Wie beim Speichern erst die Engine-Überlagerung abziehen (Review #394 M-1): sonst unterscheiden sich gespielte Spiele
            if (tournament === null || !isPublicViewOnlyChange(tournament, stripEngineOverlayFields(updated, tournament, overlaidMatchIdsRef.current))) {
                toast?.showWarning(t('rights.closedSaveBlocked'));
            }
            if (rethrow) {
                throw new Error(t('rights.closedSaveBlocked'));
            }
            return;
        }
        const sanitized = stripEngineOverlayFields(updated, tournament, overlaidMatchIdsRef.current);
        try {
            await service.updateTournament(sanitized);
            if (activeIdRef.current === sanitized.id) { setTournament(sanitized); } // @HE-086: nie unter fremder Adresse
            // @W5-027: die Turnierliste der Startseite (eigene Hook-Instanz in App.tsx) lädt bei diesem
            // Ereignis neu, sonst bliebe eine archivierte Kopie bis zum Neuladen auf der Startseite stehen.
            window.dispatchEvent(new Event('tournament-updated'));
        } catch (err) {
            console.error('Failed to update tournament:', err);
            if (activeIdRef.current === sanitized.id) { setError('Speichern fehlgeschlagen'); } // @HE-086: nie unter fremder Adresse
            await loadTournament(); // Reload to get consistent state
            if (rethrow) {
                throw err;
            }
        }
    }, [service, loadTournament, tournament, overlaidMatchIdsRef, lifecycleLock, toast, t]);

    const handleTournamentUpdate = useCallback(
        (updated: Tournament) => persistTournament(updated, false),
        [persistTournament],
    );
    const saveTournamentOrThrow = useCallback(
        (updated: Tournament) => persistTournament(updated, true),
        [persistTournament],
    );

    // Task A1 (Sofortschutz): Gegenstück zu handleTournamentUpdate OHNE Speicherpfad. Manche
    // Aufrufer (z. B. das Cockpit nach Spielende) wollen den lokalen Zustand nur mit dem
    // bereits über einen anderen Weg persistierten Server-Stand synchronisieren — nicht das ganze
    // Turnier erneut speichern. Für einen Helfer (Rolle collaborator, kein tournamentSettings-
    // Recht) schlägt ein voller Turnier-Save per RLS fehl (0 Zeilen → OptimisticLockError → nach
    // Retries Dead-Letter in der MutationQueue); der eigentliche Spielstand ist über
    // der frühere Altweg persistFinalResult (updateMatch, per writeMatchData erlaubt) längst
    // in der DB.
    // I3 Fixrunde 2 (Re-Review-Befund): `applyRemote` übernahm das übergebene Turnier bisher
    // UNGESÄUBERT in den Roh-State (`tournament`) -- alle Aufrufer von `onLocalTournamentUpdate`
    // (Schnelleingabe, ScheduleEditor, Korrekturmodus, DangerZone, Cockpit) übergeben
    // aber eine Kopie der ÜBERLAGERTEN Ausgabe. Der verschmutzte Roh-State landete dann beim
    // nächsten `handleTournamentUpdate` (Voll-Save) in `stripEngineOverlayFields` -- das stellt
    // nur die Felder wieder her, die im ROHEN `tournament` selbst schon sauber waren; war der
    // Roh-State bereits verschmutzt, half das nichts mehr. Fix: dieselbe Säuberung wie bei
    // `handleTournamentUpdate`, gegen den ZULETZT bekannten sauberen Roh-Stand.
    const applyRemote = useCallback((updated: Tournament) => {
        setTournament(stripEngineOverlayFields(updated, tournament, overlaidMatchIdsRef.current));
    }, [tournament, overlaidMatchIdsRef]);

    // W7 (C3a-2a): Engine-Ergebnisse fliessen NUR lokal in JEDE Turnier-Ausgabe (Tabelle/Spielplan)
    // -- kein Versionssprung, kein syncUp, keine MutationQueue. `tournament` (State) bleibt die
    // Wahrheit fuer handleTournamentUpdate/applyRemote; nur die nach AUSSEN gegebene Form ist
    // ueberlagert.
    const overlaidTournament = useKitChoiceOverlay(useEngineOverlayForTournament(tournament)); // Leibchen 2b: lokale Wahl über der Kopie
    // A-08f3e2 Fixrunde 1 (I-1): K.-o.-Plätze nach Server-Bestätigung besetzen, auch ohne offenen Spielplan-Tab
    const applyKoSlots = useCallback(async (updates: MatchUpdate[]) => {
        if (lifecycleLock.closed) { return; } // R3-3: nach dem Abschluss besetzt niemand mehr K.-o.-Plätze (der Server lehnte ab)
        // @TM-250: erst speichern, dann zeigen; der Fehler geht an den Aufrufer, der den Eintrag vorgemerkt lässt
        try {
            await service.schedule.updateMatches(tournamentId, updates);
        } catch (err) {
            setError('Speichern fehlgeschlagen');
            throw err;
        }
        if (activeIdRef.current === tournamentId) { setTournament((current) => (current ? applySlotUpdates(current, updates) : current)); } // @HE-086
        // @TM-250: ein Voll-Speichern aus dem Stand davor kann die Besetzung überschrieben haben -- dann der gespeicherte Stand zurück
        const stored = await tournamentRepository.getAfterWrites?.(tournamentId);
        return stored && !hasSlots(stored, updates) ? stored : undefined;
    }, [service, tournamentRepository, tournamentId, lifecycleLock.closed]);
    // @TM-166/@TM-167: im Konto prüft und schreibt nur der Weg über den Serverstand; danach liest die Anzeige frisch (auch ohne Push)
    const fillKoOnServer = useCallback(async () => {
        if (lifecycleLock.closed) { return; }
        await tournamentRepository.fillMissingKoSides?.(tournamentId);
        anstossen();
    }, [tournamentRepository, tournamentId, lifecycleLock.closed, anstossen]);
    useKoResolutionAfterAck(overlaidTournament, applyKoSlots, tournamentRepository.fillMissingKoSides ? fillKoOnServer : undefined);

    // =========================================================================
    // BACKWARD COMPATIBILITY: Schedule View and Standings
    // These are computed from the loaded tournament for display purposes.
    // The "Truth" remains in tournament.matches.
    // =========================================================================

    const schedule: GeneratedSchedule | null = useMemo(() => {
        if (!overlaidTournament) {return null;}
        try {
            // Generate schedule structure for VIEW display
            // Note: This is for UI structure (phases, labels), NOT for persistence.
            return generateFullSchedule(overlaidTournament);
        } catch (err) {
            console.error('Failed to generate schedule view:', err);
            return null;
        }
    }, [overlaidTournament]);

    // Paket TB (TB-4): die Tabellen der App rechnen je Gruppe (Sondertabelle, Platzziffer, Entscheidungen) ...
    const currentStandings: Standing[] = useMemo(() => {
        if (!overlaidTournament) {return [];}
        return calculateStandingsPerGroup(overlaidTournament);
    }, [overlaidTournament]);
    // ... die gruppenübergreifende Gesamtwertung bleibt für den Endstand (`getMergedFinalRanking`, Plan 3.3).
    const overallStandings: Standing[] = useMemo(() => {
        if (!overlaidTournament) {return [];}
        return calculateStandings(overlaidTournament.teams, overlaidTournament.matches, overlaidTournament);
    }, [overlaidTournament]);

    return {
        tournament: overlaidTournament,
        schedule,
        currentStandings,
        overallStandings,
        isLoading,
        loadingError: error,
        serverAbruf,
        nochmalVersuchen,
        handleTournamentUpdate,
        saveTournamentOrThrow,
        applyRemote,
        reload,
        scheduleService: service.schedule,
        // Realtime status
        isRealtimeConnected,
        realtimeStatus,
    };
}
