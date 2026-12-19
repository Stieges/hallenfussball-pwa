/**
 * @ET-060 (Record `2026-10-01_endstand-und-torschuetzen`) Ebene [Repository]: die Entscheidung aus „Gruppe abschließen“ gilt auf Ollis Gerät
 * sofort, auch wenn Regel Q die ganze Cloud-Kopie nicht übernimmt, weil in Ollis Warteschlange ein eigener Eintrag wartet. Der Feldweg
 * bringt `standingDecisions` nicht mit; ohne eigenes Schreiben stünde die Gruppe „abgeschlossen“ mit offenem Gleichstand da.
 * Aufbau wie `OfflineRepository.eigeneEntscheidung.test.ts`.
 */
import 'fake-indexeddb/auto';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { CompleteGroupRequest, CompleteGroupResult } from '../groupCompletionCloud';

const session = vi.hoisted(() => ({ userId: null as string | null }));
const net = vi.hoisted(() => ({ online: true }));
const stores = vi.hoisted(() => ({ raw: new Map<string, unknown>(), queue: new Map<string, string>() }));

vi.mock('../../storage/StorageFactory', () => ({
  createStorage: () =>
    Promise.resolve({
      get: (key: string) => Promise.resolve(stores.raw.get(key)),
      set: (key: string, value: unknown) => { stores.raw.set(key, structuredClone(value)); return Promise.resolve(); },
    }),
}));
vi.mock('../../utils/safeStorage', () => ({
  safeLocalStorage: {
    getItem: vi.fn((key: string) => stores.queue.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => { stores.queue.set(key, value); }),
    setItemPersisted: vi.fn((key: string, value: string) => { stores.queue.set(key, value); return true; }),
    getIsAvailable: vi.fn(() => true),
    removeItem: vi.fn((key: string) => { stores.queue.delete(key); }),
  },
}));
vi.mock('../../../lib/sentry', () => ({ captureFeatureError: vi.fn() }));
vi.mock('../../../lib/supabase', () => ({
  isSupabaseConfigured: true,
  supabase: {
    auth: {
      getSession: vi.fn(async () => ({ data: { session: session.userId ? { user: { id: session.userId } } : null }, error: null })),
    },
  },
}));

import { OfflineRepository } from '../OfflineRepository';
import { LocalStorageRepository } from '../LocalStorageRepository';
import { createFakeCloud } from '../../../test/fakeCloudRepository';
import { liveCup } from '../../../test/queueGuardFixtures';

const OLLI = 'olli';

const revisions = (): Map<string, number> => new Map([['spiel-4', 1], ['hf-1', 1]]);


const DECISION = { id: 'e-1', groupId: '', teamIds: ['a', 'b'], order: ['b', 'a'], kind: 'shootout' as const, shootout: { winner: 4, loser: 3 }, basis: 'x' };
const REQUEST: CompleteGroupRequest = { groupId: '', ranking: [], openRanks: [], tieDecisions: [DECISION], knownDecisionIds: [], expectedState: [] };

describe('[Repository] @ET-060 Abschluss mit Entscheidung bei wartendem Eintrag in der Warteschlange (Regel Q)', () => {
  const repos: OfflineRepository[] = [];

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    stores.raw.clear();
    stores.queue.clear();
    session.userId = OLLI;
    net.online = true;
    vi.stubGlobal('navigator', { get onLine() { return net.online; } });
  });

  afterEach(() => {
    for (const r of repos.splice(0)) { r.mutationQueue.dispose(); }
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  async function olliMitWartendemEintrag(wartend: boolean) {
    stores.raw.set('tournaments', [{ ...liveCup(7), ownerId: OLLI }]);
    const cloud = createFakeCloud({ tournament: liveCup(7), revisions: revisions() });
    Object.assign(cloud.fake, {
      readBracketLog: vi.fn(async () => undefined),
      completeGroup: vi.fn(async (_id: string, request: CompleteGroupRequest): Promise<CompleteGroupResult> => {
        const current = (await cloud.fake.get('T'))!;
        cloud.setState({ tournament: { ...current, standingDecisions: [...(current.standingDecisions ?? []), ...request.tieDecisions], version: (current.version ?? 0) + 1 }, revisions: revisions() });
        return { status: 'ok', alreadyCompleted: false, changed: [], tournamentVersion: (current.version ?? 0) + 1 };
      }),
    });
    const olli = new OfflineRepository(new LocalStorageRepository(), cloud.fake as never, OLLI);
    repos.push(olli);
    await olli.get('T', { fresh: true });
    if (wartend) { await olli.updateMatches('T', [{ id: 'spiel-4', scoreA: 1, scoreB: 0 }]); } // eigener Eintrag wartet (Timer stehen)
    return olli;
  }

  it('[Repository] @ET-060 Dann 1+2: ein eigener Eintrag wartet (Regel Q verweigert die Kopie): die Entscheidung steht trotzdem in der lokalen Kopie', async () => {
    const olli = await olliMitWartendemEintrag(true);
    const result = await olli.completeGroup('T', REQUEST);
    expect(result.status).toBe('ok');
    expect(((await olli.get('T'))!).standingDecisions).toEqual([DECISION]);
  });

  it('[Repository] @ET-060 Gegenbeispiel: lehnt der Server ab, steht keine Entscheidung in der lokalen Kopie', async () => {
    const olli = await olliMitWartendemEintrag(true);
    (olli as unknown as { supabaseRepo: { completeGroup: unknown } }).supabaseRepo.completeGroup = vi.fn(async () => ({ status: 'rejected', code: 'STALE_VERSION' }));
    await olli.completeGroup('T', REQUEST);
    expect(((await olli.get('T'))!).standingDecisions ?? []).toEqual([]);
  });
});
