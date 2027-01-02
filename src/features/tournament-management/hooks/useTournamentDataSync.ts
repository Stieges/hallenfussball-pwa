/**
 * Übertragungsstand der Turnierdaten EINES Turniers (@FU-126, @FU-157, @FU-158): die Warteschlange hält Einträge mehrerer
 * Turniere, der Kopf von Turnier A sagt nichts über Turnier B. Ohne Konto (kein `OfflineRepository`) ist alles leer.
 * Liest den Repository-Kontext ohne Anbieter-Pflicht (Bausteine stehen auch für sich allein).
 */
import { useCallback, useContext, useEffect, useState } from 'react';
import { RepositoryContext } from '../../../core/contexts/RepositoryContext';
import type { FailedMutationItem, MutationQueue, MutationType } from '../../../core/services/MutationQueue';
import type { QueueFailureKind } from '../../../core/services/GenericMutationQueue';
import { useOnlineStatus } from '../../../hooks/useOnlineStatus';
import { deriveWaitReason, type WaitReason } from '../../collaboration/components/syncStatusDisplay';

/** Bei Netz ohne Problem erscheint die Marke erst, wenn das Senden so lange dauert (kein Aufblitzen bei jedem Speichern). */
export const WAITING_BADGE_DELAY_MS = 1000;

/** Einträge, die die Angaben aus den Einstellungen tragen (@FU-157). */
const SETTINGS_TYPES: readonly MutationType[] = ['SAVE_TOURNAMENT', 'UPDATE_TOURNAMENT_METADATA'];

export interface TournamentDataSync {
  /** Wartende Einträge dieses Turniers. */
  pending: number;
  /** Wartende Einträge, die als Marke gezeigt werden (verzögert, s. oben). */
  badgeCount: number;
  waitReason: WaitReason | null;
  failed: FailedMutationItem[];
  /** Nach „Verwerfen“: der Stand des Servers ist noch nicht geladen (@FU-109). */
  awaitingCopy: boolean;
  /** @FU-157: `confirmed` = der Server hat die Angaben (oder es gibt keinen Server). */
  settings: 'confirmed' | 'onDevice' | 'notAccepted';
  retry: (id: string) => void;
  discard: (id: string) => void;
}

interface Snapshot {
  pending: number;
  settingsPending: boolean;
  failed: FailedMutationItem[];
  awaitingCopy: boolean;
  failure: QueueFailureKind | null;
}

const EMPTY: Snapshot = { pending: 0, settingsPending: false, failed: [], awaitingCopy: false, failure: null };

function read(queue: MutationQueue, tournamentId: string): Snapshot {
  const pending = queue.pendingItems(tournamentId);
  return {
    pending: pending.length,
    settingsPending: pending.some((item) => SETTINGS_TYPES.includes(item.type)),
    failed: queue.failedItems(tournamentId),
    awaitingCopy: queue.needsCloudCopy(tournamentId),
    failure: queue.getLastFailure(),
  };
}

/** Wartegrund, der in der Zeile unter dem Kopf steht; „kein Internet“ und „kein Problem“ bleiben bei der Marke (@FU-002). */
export function showsWaitLine(data: Pick<TournamentDataSync, 'pending' | 'waitReason'>): boolean {
  return data.pending > 0 && data.waitReason !== null && data.waitReason !== 'noInternet';
}

export function useTournamentDataSync(tournamentId: string): TournamentDataSync {
  const repository = useContext(RepositoryContext)?.tournamentRepository;
  const queue = repository && 'mutationQueue' in repository ? (repository as { mutationQueue: MutationQueue }).mutationQueue : null;
  const { isOnline } = useOnlineStatus();
  const [state, setState] = useState<Snapshot>(() => (queue ? read(queue, tournamentId) : EMPTY));

  useEffect(() => {
    if (!queue) { setState(EMPTY); return undefined; }
    setState(read(queue, tournamentId));
    return queue.subscribe(() => { setState(read(queue, tournamentId)); });
  }, [queue, tournamentId]);

  const waitReason = deriveWaitReason({
    pendingCount: state.pending, status: isOnline ? 'synced' : 'offline', outboxKind: null, queueFailure: state.failure,
  });

  const hasPending = state.pending > 0;
  const [dauert, setDauert] = useState(false);
  useEffect(() => {
    if (!hasPending) { setDauert(false); return undefined; }
    const timer = setTimeout(() => { setDauert(true); }, WAITING_BADGE_DELAY_MS);
    return () => { clearTimeout(timer); };
  }, [hasPending]);

  const retry = useCallback((id: string) => { queue?.retryFailedMutation(id); }, [queue]);
  const discard = useCallback((id: string) => { queue?.clearFailedMutation(id); }, [queue]);

  const settingsFailed = state.failed.some((item) => SETTINGS_TYPES.includes(item.type) && !item.superseded);
  return {
    pending: state.pending,
    badgeCount: dauert || waitReason !== null ? state.pending : 0,
    waitReason,
    failed: state.failed,
    awaitingCopy: state.awaitingCopy,
    settings: settingsFailed || state.awaitingCopy ? 'notAccepted' : state.settingsPending ? 'onDevice' : 'confirmed',
    retry,
    discard,
  };
}
