/**
 * „Weiterkommen festlegen“ mit Konto über die echte `OfflineRepository` (hf-pt8f): nur mit Netz, nie vorgemerkt.
 * @TM-231, @TM-235, @TM-236.
 */
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi, } from 'vitest';
import type { IStorageAdapter } from '../../storage/IStorageAdapter';
import type { Tournament } from '../../../types/tournament';

const store = new Map<string, unknown>();
vi.mock('../../storage/StorageFactory', () => ({
  createStorage: () => Promise.resolve({
    get: (key: string) => Promise.resolve(store.get(key) ?? null),
    set: (key: string, value: unknown) => { store.set(key, value); return Promise.resolve(); },
    remove: (key: string) => { store.delete(key); return Promise.resolve(); },
  } as unknown as IStorageAdapter),
}));
const queueStore = new Map<string, string>();
vi.mock('../../utils/safeStorage', () => ({
  safeLocalStorage: {
    setItemPersisted: vi.fn((key: string, value: string) => { queueStore.set(key, value); return true; }),
    getItem: vi.fn((key: string) => queueStore.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => { queueStore.set(key, value); }),
    removeItem: vi.fn((key: string) => { queueStore.delete(key); }),
    getIsAvailable: vi.fn(() => true),
  },
}));
vi.mock('../../../lib/sentry', () => ({ captureFeatureError: vi.fn() }));
vi.mock('../../../lib/supabase', () => ({ supabase: null, isSupabaseConfigured: false }));
vi.mock('../../match/client/guestEngineEntries', () => ({ hasGuestEngineEntries: vi.fn(async () => false) }));

import { LocalStorageRepository } from '../LocalStorageRepository';
import { OfflineRepository } from '../OfflineRepository';
import type { SupabaseRepository } from '../SupabaseRepository';
import { STORAGE_KEYS } from '../../../constants/storage';
import { NetworkError } from '../../errors';
import type { SetAdvancementRequest, SetAdvancementResult } from '../../models/advancement';
import { ADV, advancementTournament } from '../../../test/advancementKit';

const net = { online: true };
const server: Tournament = { ...advancementTournament(), version: 5, serverVersion: 5, changeRevision: 3 };
const request: SetAdvancementRequest = { matchId: ADV.hf1, choice: { teamId: ADV.berg }, reason: 'Los' };
let repo: OfflineRepository | undefined;

function setup(answer: SetAdvancementResult) {
  store.set(STORAGE_KEYS.TOURNAMENTS, [server]);
  const cloud = {
    setAdvancement: vi.fn(() => Promise.resolve(answer)),
    getWithMatchRevisions: vi.fn(() => Promise.resolve({ tournament: server, matchRevisions: new Map<string, number>() })),
    readBracketLog: vi.fn(() => Promise.resolve(undefined)),
  };
  repo = new OfflineRepository(new LocalStorageRepository(), cloud as unknown as SupabaseRepository);
  return { cloud, repo, queue: repo.mutationQueue };
}

beforeEach(() => {
  store.clear();
  queueStore.clear();
  net.online = true;
  vi.stubGlobal('navigator', { get onLine() { return net.online; } });
});
afterEach(() => {
  repo?.mutationQueue.dispose();
  repo = undefined;
  vi.unstubAllGlobals();
});

describe('Weiterkommen festlegen mit Konto (@TM-231, @TM-235, @TM-236)', () => {
  it('mit Netz: ein Aufruf, danach den Stand des Servers holen', async () => {
    const { cloud, repo } = setup({ status: 'ok', alreadyApplied: false });
    expect(await repo.setAdvancement(server.id, request)).toEqual({ status: 'ok', alreadyApplied: false });
    expect(cloud.setAdvancement).toHaveBeenCalledWith(server.id, request);
    await vi.waitFor(() => { expect(cloud.getWithMatchRevisions).toHaveBeenCalled(); });
  });

  it('@TM-235 ohne Netz: NetworkError, nichts gesendet, nichts vorgemerkt', async () => {
    const { cloud, repo, queue } = setup({ status: 'ok', alreadyApplied: false });
    net.online = false;
    const fehler = await repo.setAdvancement(server.id, request).catch((e: unknown) => e);
    expect(fehler).toBeInstanceOf(NetworkError);
    expect(fehler).toMatchObject({ isOffline: true });
    expect(cloud.setAdvancement).not.toHaveBeenCalled();
    expect(queue.getPendingCount()).toBe(0);
  });

  it.each(['DECIDED_ELSEWHERE', 'FOLLOW_UP_STARTED', 'NOT_APPLICABLE', 'TEAM_REMOVED', 'TOURNAMENT_FINISHED'] as const)(
    '@TM-236 nach der Ablehnung %s wird der Stand des Servers geholt', async (code) => {
      const { cloud, repo } = setup({ status: 'rejected', code });
      expect(await repo.setAdvancement(server.id, request)).toEqual({ status: 'rejected', code });
      await vi.waitFor(() => { expect(cloud.getWithMatchRevisions).toHaveBeenCalled(); });
    });

  it('Gegenbeispiel: eine Ablehnung der Eingabe holt nichts', async () => {
    const { cloud, repo } = setup({ status: 'rejected', code: 'REASON_REQUIRED' });
    await repo.setAdvancement(server.id, request);
    expect(cloud.getWithMatchRevisions).not.toHaveBeenCalled();
  });

  it('das Nachladen scheitert → die Festlegung gilt trotzdem', async () => {
    const { cloud, repo } = setup({ status: 'ok', alreadyApplied: false });
    cloud.getWithMatchRevisions.mockRejectedValue(new Error('weg'));
    expect(await repo.setAdvancement(server.id, request)).toEqual({ status: 'ok', alreadyApplied: false });
  });
});
