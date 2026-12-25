/**
 * @FU-006, Regel N-2 (Record `plattform/2026-09-24_fundament-gemeinsamer-stand`), Befund C-GRUPPE-ABSCHLIESSEN-FREMDE-KOPIE:
 * Greta und Olli am selben PC. Die lokale Kopie gehört Greta und trägt ihre noch nicht übertragene Änderung. Was Olli mit
 * Serveraktionen tut („Gruppe abschließen“, „wieder öffnen“ …), ändert diese Kopie nicht; Ollis Anzeige zeigt den Serverstand.
 * Echter `useTournamentManager` und echtes `OfflineRepository`; geprüft werden Cloud, lokale Kopie und Anzeige.
 */
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';

const stores = vi.hoisted(() => ({ raw: new Map<string, unknown>(), kv: new Map<string, string>() }));
const repos = vi.hoisted((): { current: { tournamentRepository: unknown; isRealtimeEnabled: boolean } } => ({ current: { tournamentRepository: null, isRealtimeEnabled: false } }));

vi.mock('../../core/storage/StorageFactory', () => ({
  createStorage: () =>
    Promise.resolve({
      get: (key: string) => Promise.resolve(structuredClone(stores.raw.get(key))),
      set: (key: string, value: unknown) => { stores.raw.set(key, structuredClone(value)); return Promise.resolve(); },
    }),
}));
vi.mock('../../core/utils/safeStorage', () => ({
  safeLocalStorage: {
    getItem: (key: string) => stores.kv.get(key) ?? null,
    setItem: (key: string, value: string) => { stores.kv.set(key, value); },
    setItemPersisted: (key: string, value: string) => { stores.kv.set(key, value); return true; },
    removeItem: (key: string) => { stores.kv.delete(key); },
    getIsAvailable: () => true,
  },
}));
vi.mock('../../lib/sentry', () => ({ captureFeatureError: vi.fn() }));
vi.mock('../../lib/supabase', () => ({
  isSupabaseConfigured: true,
  supabase: { auth: { getSession: vi.fn(async () => ({ data: { session: { user: { id: 'olli' } } }, error: null })) } },
}));
vi.mock('../../core/contexts/RepositoryContext', () => ({ useRepositories: () => repos.current }));
vi.mock('../useRealtimeTournament', () => ({ useRealtimeTournament: () => ({ isConnected: false, status: 'disconnected' }) }));

import type { CompleteGroupRequest } from '../../core/repositories/groupCompletionCloud';
import { LocalStorageRepository } from '../../core/repositories/LocalStorageRepository';
import { OfflineRepository } from '../../core/repositories/OfflineRepository';
import { createFakeCloud } from '../../test/fakeCloudRepository';
import { liveCup, revisions, stored } from '../../test/queueGuardFixtures';
import { settle } from '../../test/scheduleEngineHarness';
import type { GroupCompletion, Tournament } from '../../types/tournament';
import { useTournamentManager } from '../useTournamentManager';

const OLLI = 'olli';
const GRETA = 'greta';
const UNGESENDET = 'Gretas noch nicht gesendeter Name';
const ABSCHLUSS: GroupCompletion = { groupId: '', ranking: [], openRanks: [], stale: false };
const DECISION = { id: 'e-1', groupId: '', teamIds: ['a', 'b'], order: ['b', 'a'], kind: 'shootout' as const, shootout: { winner: 4, loser: 3 }, basis: 'x' };
const ohneEntscheidung: CompleteGroupRequest = { groupId: '', ranking: [], openRanks: [], tieDecisions: [], knownDecisionIds: [], expectedState: [] };
const mitEntscheidung: CompleteGroupRequest = { ...ohneEntscheidung, tieDecisions: [DECISION] };
const CODE = { shareCode: 'ABC123', createdAt: '2026-10-15T09:00:00.000Z' };

describe('Serveraktionen lassen die lokale Kopie eines anderen Kontos unangetastet (@FU-006)', () => {
  const offlineRepos: OfflineRepository[] = [];

  beforeEach(() => {
    stores.raw.clear();
    stores.kv.clear();
    vi.stubGlobal('indexedDB', new IDBFactory());
  });
  afterEach(() => {
    for (const repo of offlineRepos.splice(0)) { repo.mutationQueue.dispose(); }
    vi.unstubAllGlobals();
  });

  async function geraet(besitzer: string, cloudStart: Partial<Tournament> = {}) {
    stores.raw.set('tournaments', [{ ...liveCup(7, { title: UNGESENDET }), ownerId: besitzer }]);
    const cloud = createFakeCloud({ tournament: { ...liveCup(8), ...cloudStart }, revisions: revisions() });
    const aendern = async (next: Partial<Tournament>): Promise<number> => {
      const current = (await cloud.fake.get('T'))!;
      const version = (current.version ?? 0) + 1;
      cloud.setState({ tournament: { ...current, ...next, version }, revisions: revisions() });
      return version;
    };
    Object.assign(cloud.fake, {
      readBracketLog: vi.fn(async () => undefined),
      completeGroup: vi.fn(async (_id: string, request: CompleteGroupRequest) => {
        const tournamentVersion = await aendern({ groupCompletions: [ABSCHLUSS], standingDecisions: [...request.tieDecisions] });
        return { status: 'ok', alreadyCompleted: false, changed: [], tournamentVersion };
      }),
      reopenGroup: vi.fn(async () => { await aendern({ groupCompletions: [{ ...ABSCHLUSS, reopenedAt: CODE.createdAt }] }); return { status: 'ok' }; }),
      recordStandingDecision: vi.fn(async () => ({ status: 'ok', alreadyApplied: false, version: await aendern({ standingDecisions: [DECISION] }) })),
      updatePlacementsToPlayOut: vi.fn(async (_id: string, places: number[]) => { await aendern({ placementsToPlayOut: places }); }),
      makeTournamentPublic: vi.fn(async () => { await aendern({ isPublic: true, shareCode: CODE.shareCode }); return CODE; }),
      regenerateShareCode: vi.fn(async () => { await aendern({ isPublic: true, shareCode: CODE.shareCode }); return CODE; }),
    });
    const repo = new OfflineRepository(new LocalStorageRepository(), cloud.fake as never, OLLI);
    offlineRepos.push(repo);
    repos.current = { tournamentRepository: repo, isRealtimeEnabled: false };
    const { result } = renderHook(() => useTournamentManager('T'));
    await waitFor(() => expect(result.current.tournament).not.toBeNull());
    await act(async () => { await settle(); });
    const vorher = structuredClone(stored({ raw: stores.raw, queue: stores.kv }));
    return {
      repo,
      vorher,
      lokal: () => stored({ raw: stores.raw, queue: stores.kv }),
      cloud: async () => (await cloud.fake.get('T'))!,
      /** wie die Oberfläche nach „Gruppe abschließen“: frisch nachladen */
      async anzeige(): Promise<Tournament> {
        await act(async () => { await result.current.reload({ fresh: true }); await settle(); });
        return result.current.tournament!;
      },
    };
  }

  const aktionen: Array<[string, (repo: OfflineRepository) => Promise<unknown>, Partial<Tournament>, Partial<Tournament>]> = [
    ['„Gruppe abschließen“', (r) => r.completeGroup('T', ohneEntscheidung), {}, { groupCompletions: [ABSCHLUSS] }],
    ['„Gruppe abschließen“ mit Entscheidung', (r) => r.completeGroup('T', mitEntscheidung), {}, { groupCompletions: [ABSCHLUSS], standingDecisions: [DECISION] }],
    ['„Gruppe wieder öffnen“', (r) => r.reopenGroup('T', '', 'Ergebnis falsch'), { groupCompletions: [ABSCHLUSS] }, { groupCompletions: [{ ...ABSCHLUSS, reopenedAt: CODE.createdAt }] }],
    ['Entscheidung in der Tabelle', (r) => r.recordStandingDecision('T', { action: 'decide', decision: DECISION }, 8), {}, { standingDecisions: [DECISION] }],
    ['„Plätze ausspielen“', (r) => r.updatePlacementsToPlayOut('T', [3], 8), {}, { placementsToPlayOut: [3] as Tournament['placementsToPlayOut'] }],
    ['Teilen', (r) => r.makeTournamentPublic('T'), {}, { shareCode: CODE.shareCode }],
    ['Teilen beim Festlegen', (r) => r.makeTournamentPublic('T', { requireCloud: true }), {}, { shareCode: CODE.shareCode }],
    ['neuer Teilen-Code', (r) => r.regenerateShareCode('T'), {}, { shareCode: CODE.shareCode }],
  ];

  for (const [name, aktion, start, erwartet] of aktionen) {
    it(`@FU-006 ${name}: Gretas Kopie bleibt, Cloud und Ollis Anzeige haben den neuen Stand`, async () => {
      const g = await geraet(GRETA, start);

      await act(async () => { await aktion(g.repo); await settle(); });

      expect(await g.cloud()).toMatchObject(erwartet);
      expect(await g.anzeige()).toMatchObject({ ...erwartet, title: 'Live-Cup' });
      expect(g.lokal()).toEqual(g.vorher);
    });

    it(`@FU-006 Gegenbeispiel ${name}: die eigene Kopie wird weiter aktualisiert`, async () => {
      const g = await geraet(OLLI, start);

      await act(async () => { await aktion(g.repo); await settle(); });

      expect(g.lokal()).toMatchObject(erwartet);
      expect(await g.anzeige()).toMatchObject(erwartet);
    });
  }
});
