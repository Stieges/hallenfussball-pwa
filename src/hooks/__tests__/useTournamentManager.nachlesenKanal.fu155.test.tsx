/**
 * @FU-155 (hf-l5lj): Beim Öffnen liest das Gerät einmal zusätzlich beim Server nach, sobald die Verbindung steht.
 * V1: der erste Abruf las VOR einer Änderung, der Kanal steht erst DANACH. V2: der erste Abruf scheitert, obwohl Netz da ist.
 * Ebene [Hook] mit ECHTEM `OfflineRepository`, `RealtimeService` und `displaySignal`; ersetzt sind nur Supabase-Kanäle und Cloud.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { Tournament } from '../../core/models/types';

interface FakeChannel {
  name: string;
  statusCb: ((status: string) => void) | null;
  signal: (() => void) | null;
  on: (type: string, filter: unknown, cb: () => void) => FakeChannel;
  subscribe: (cb: (status: string) => void) => FakeChannel;
}

const server = vi.hoisted(() => {
  const channels: FakeChannel[] = [];
  const channel = (name: string): FakeChannel => {
    const ch: FakeChannel = {
      name, statusCb: null, signal: null,
      on: (type, _filter, cb) => { if (type === 'broadcast') { ch.signal = cb; } return ch; },
      subscribe: (cb) => { ch.statusCb = cb; return ch; },
    };
    channels.push(ch);
    return ch;
  };
  return {
    channels,
    supabase: {
      auth: { getSession: async () => ({ data: { session: null }, error: null }) },
      channel,
      removeChannel: (ch: FakeChannel) => { channels.splice(channels.indexOf(ch), 1); return Promise.resolve('ok'); },
    },
  };
});
const stores = vi.hoisted(() => ({ raw: new Map<string, unknown>(), queue: new Map<string, string>() }));
const REPOS = vi.hoisted(() => ({ tournamentRepository: null as object | null, isRealtimeEnabled: true }));

vi.mock('../../lib/supabase', () => ({ isSupabaseConfigured: true, supabase: server.supabase }));
vi.mock('../../core/storage/StorageFactory', () => ({
  createStorage: () => Promise.resolve({
    get: (key: string) => Promise.resolve(structuredClone(stores.raw.get(key))),
    set: (key: string, value: unknown) => { stores.raw.set(key, structuredClone(value)); return Promise.resolve(); },
  }),
}));
vi.mock('../../core/utils/safeStorage', () => ({
  safeLocalStorage: {
    getItem: vi.fn((key: string) => stores.queue.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => { stores.queue.set(key, value); }),
    setItemPersisted: vi.fn((key: string, value: string) => { stores.queue.set(key, value); return true; }),
    getIsAvailable: vi.fn(() => true),
    removeItem: vi.fn((key: string) => { stores.queue.delete(key); }),
  },
}));
vi.mock('../../lib/sentry', () => ({ captureFeatureError: vi.fn() }));
vi.mock('../../core/contexts/RepositoryContext', () => ({ useRepositories: () => REPOS }));
vi.mock('../../features/match-engine/useMatchEngineContext', () => ({ useMatchEngineContextOptional: () => null }));

import { useTournamentManager } from '../useTournamentManager';
import { OfflineRepository } from '../../core/repositories/OfflineRepository';
import { LocalStorageRepository } from '../../core/repositories/LocalStorageRepository';
import { createFakeCloud, type FakeCloudState } from '../../test/fakeCloudRepository';
import { createMockMatch, createMockTournament } from '../../test/factories';

function stand(id: string, overrides: Partial<Tournament> = {}): Tournament {
  return createMockTournament({
    id, title: 'Live-Cup', ownerId: 'olli', version: 7, changeRevision: 3, lifecycleStatus: 'fixed',
    matches: [createMockMatch({ id: 'm1', matchStatus: 'finished', scoreA: 2, scoreB: 1 })], ...overrides,
  });
}
const abgeschlossen = (id: string): Tournament => stand(id, { changeRevision: 4, lifecycleStatus: 'finished', finishedAt: '2026-12-30T12:00:00.000Z' });
const cloudStand = (tournament: Tournament): FakeCloudState => ({ tournament, revisions: new Map([['m1', 1]]) });

async function tick(ms: number): Promise<void> {
  await act(async () => { await vi.advanceTimersByTimeAsync(ms); });
  await act(async () => { for (let i = 0; i < 30; i++) { await new Promise<void>((resolve) => setImmediate(resolve)); } });
}

/** SUBSCRIBED für den Turnier-Kanal und/oder das Änderungssignal. */
function beitreten(...welche: Array<'turnier' | 'signal'>): void {
  act(() => {
    for (const ch of [...server.channels]) {
      if (welche.includes(ch.name.startsWith('display:') ? 'signal' : 'turnier')) { ch.statusCb?.('SUBSCRIBED'); }
    }
  });
}
const beide = (): void => { beitreten('turnier', 'signal'); };

describe('@FU-155 [Hook] Nachlesen, sobald die Verbindung steht', () => {
  const created: OfflineRepository[] = [];
  const netz = { onLine: true };
  const sicht: { value: DocumentVisibilityState } = { value: 'visible' };

  function oeffnenMit(cloud: ReturnType<typeof createFakeCloud>): OfflineRepository {
    const offline = new OfflineRepository(new LocalStorageRepository(), cloud.fake as never, 'olli');
    created.push(offline);
    REPOS.tournamentRepository = offline;
    return offline;
  }
  async function anzeige(id = 'T') {
    const hook = renderHook(({ turnier }) => useTournamentManager(turnier), { initialProps: { turnier: id } });
    await tick(0);
    return hook;
  }
  const abrufe = (cloud: ReturnType<typeof createFakeCloud>): number => cloud.fake.getWithMatchRevisions.mock.calls.length;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    netz.onLine = true;
    sicht.value = 'visible';
    REPOS.isRealtimeEnabled = true;
    vi.stubGlobal('navigator', Object.create(window.navigator, { onLine: { get: () => netz.onLine } }));
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => sicht.value);
    stores.raw.clear();
    stores.queue.clear();
    stores.raw.set('tournaments', [stand('T'), stand('U', { title: 'Anderer Cup' })]);
    server.channels.length = 0;
  });

  afterEach(() => {
    created.splice(0).forEach((offline) => offline.mutationQueue.dispose());
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  describe('V1: der erste Abruf las vor der Änderung', () => {
    it('Änderung zwischen erstem Abruf und Kanal-Beitritt: die Anzeige zeigt sie ohne Signal', async () => {
      const cloud = createFakeCloud(cloudStand(stand('T')));
      oeffnenMit(cloud);
      const { result } = await anzeige();
      expect(result.current.serverAbruf).toBe('ok');

      cloud.setState(cloudStand(abgeschlossen('T'))); // nach dem Lesen, vor dem Beitritt: kein Signal kommt an
      beide();
      await tick(2000);

      expect(result.current.tournament?.lifecycleStatus).toBe('finished');
      expect(abrufe(cloud), 'genau ein zusätzlicher Abruf').toBe(2);
      await tick(60_000);
      expect(abrufe(cloud), 'danach Ruhe').toBe(2);
    });

    it('der erste Abruf läuft noch, während die Kanäle beitreten: es folgt ein Nachzügler', async () => {
      const cloud = createFakeCloud(cloudStand(stand('T')));
      const antwort = cloud.holdNextRead(); // hält den Stand von VOR der Änderung fest
      oeffnenMit(cloud);
      const { result } = await anzeige();

      cloud.setState(cloudStand(abgeschlossen('T')));
      beide();
      await tick(2000);
      antwort.release();
      await tick(2000);

      expect(result.current.tournament?.lifecycleStatus).toBe('finished');
      expect(abrufe(cloud)).toBe(2);
    });

    it('die Kanäle treten nacheinander bei: gelesen wird, wenn beide stehen', async () => {
      const cloud = createFakeCloud(cloudStand(stand('T')));
      oeffnenMit(cloud);
      const { result } = await anzeige();

      beitreten('turnier');
      await tick(2000);
      expect(abrufe(cloud), 'noch nicht: das Änderungssignal fehlt').toBe(1);
      cloud.setState(cloudStand(abgeschlossen('T'))); // Turnierzeile: nur das Signal meldet sie
      beitreten('signal');
      await tick(2000);

      expect(result.current.tournament?.lifecycleStatus).toBe('finished');
      expect(abrufe(cloud)).toBe(2);
    });

    it.each(['turnier', 'signal'] as const)('tritt nur der Kanal „%s“ bei, wird trotzdem nachgelesen – und noch einmal, wenn der andere folgt', async (erster) => {
      const cloud = createFakeCloud(cloudStand(stand('T')));
      oeffnenMit(cloud);
      const { result } = await anzeige();

      cloud.setState(cloudStand(abgeschlossen('T')));
      beitreten(erster);
      await tick(8000);
      expect(result.current.tournament?.lifecycleStatus).toBe('finished');
      expect(abrufe(cloud)).toBe(2);

      beitreten(erster === 'turnier' ? 'signal' : 'turnier'); // Lücke des zweiten Kanals
      await tick(2000);
      expect(abrufe(cloud)).toBe(3);
    });
  });

  describe('V2: der erste Abruf kommt nicht an, obwohl Netz da ist', () => {
    it('Serverfehler beim ersten Abruf: ein neuer Versuch, die Anzeige folgt innerhalb von 10 s', async () => {
      const cloud = createFakeCloud(cloudStand(abgeschlossen('T')));
      cloud.fake.getWithMatchRevisions.mockRejectedValueOnce(new Error('503'));
      oeffnenMit(cloud);
      const { result } = await anzeige();
      expect(result.current.serverAbruf).toBe('fehler');

      for (let i = 0; i < 10; i++) { await tick(1000); }

      expect(result.current.tournament?.lifecycleStatus).toBe('finished');
      expect(result.current.serverAbruf).toBe('ok');
      expect(abrufe(cloud)).toBe(2);
      await tick(120_000);
      expect(abrufe(cloud), 'nach der Antwort kein weiterer Versuch').toBe(2);
    });

    it('erster Abruf und Nachlesen nach dem Beitritt scheitern: ein späterer Versuch kommt an', async () => {
      const cloud = createFakeCloud(cloudStand(abgeschlossen('T')));
      cloud.fake.getWithMatchRevisions.mockRejectedValueOnce(new Error('503')).mockRejectedValueOnce(new Error('503'));
      oeffnenMit(cloud);
      const { result } = await anzeige();
      beide();

      for (let i = 0; i < 15; i++) { await tick(1000); }

      expect(result.current.tournament?.lifecycleStatus).toBe('finished');
    });

    it('erster Abruf läuft nach 8 s ab: ein neuer Versuch folgt', async () => {
      const cloud = createFakeCloud(cloudStand(abgeschlossen('T')));
      cloud.holdNextRead(); // nie beantwortet
      oeffnenMit(cloud);
      const { result } = await anzeige();
      beide();

      for (let i = 0; i < 7; i++) { await tick(1000); }
      expect(abrufe(cloud), 'kein zweiter Abruf neben dem hängenden').toBe(1);
      for (let i = 0; i < 3; i++) { await tick(1000); } // @FU-155: „spätestens nach 10 Sekunden“

      expect(result.current.tournament?.lifecycleStatus).toBe('finished');
    });

    it('Server steht: wenige Versuche mit wachsendem Abstand, dann Ruhe', async () => {
      const cloud = createFakeCloud(cloudStand(abgeschlossen('T')));
      cloud.fake.getWithMatchRevisions.mockRejectedValue(new Error('503'));
      oeffnenMit(cloud);
      const { result } = await anzeige();

      for (let i = 0; i < 60; i++) { await tick(1000); }
      expect(abrufe(cloud), 'erster Abruf plus vier Versuche').toBe(5);
      for (let i = 0; i < 120; i++) { await tick(5000); }
      expect(abrufe(cloud)).toBe(5);
      expect(result.current.tournament?.lifecycleStatus).toBe('fixed');
      expect(result.current.loadingError).toBeNull();
    });

    it('im verborgenen Tab wird nicht erneut versucht, nach der Rückkehr schon', async () => {
      const cloud = createFakeCloud(cloudStand(abgeschlossen('T')));
      cloud.fake.getWithMatchRevisions.mockRejectedValueOnce(new Error('503'));
      oeffnenMit(cloud);
      const { result } = await anzeige();
      sicht.value = 'hidden';
      for (let i = 0; i < 60; i++) { await tick(1000); }
      expect(abrufe(cloud)).toBe(1);

      sicht.value = 'visible';
      await tick(5000);
      expect(result.current.tournament?.lifecycleStatus).toBe('finished');
    });

    it('Turnierwechsel beendet die Versuche für das alte Turnier', async () => {
      const cloud = createFakeCloud(cloudStand(abgeschlossen('T')));
      cloud.fake.getWithMatchRevisions.mockRejectedValueOnce(new Error('503'));
      oeffnenMit(cloud);
      const { result, rerender } = await anzeige();
      rerender({ turnier: 'U' }); // „U“ kennt die Fake-Cloud nicht: Antwort ohne Fehler
      await tick(60_000);

      expect(cloud.fake.getWithMatchRevisions.mock.calls.filter(([id]) => id === 'T')).toHaveLength(1);
      expect(result.current.tournament?.id).toBe('U');
    });
  });

  describe('Kopie eines anderen Kontos auf dem Gerät: ein gescheitertes Nachlesen nimmt nichts weg', () => {
    const vonMaria = (tournament: Tournament): Tournament => ({ ...tournament, ownerId: 'maria' });
    const signal = (): void => { act(() => { for (const ch of [...server.channels]) { ch.signal?.(); } }); };

    async function offenAlsMitleitung() {
      stores.raw.set('tournaments', [vonMaria(stand('T'))]);
      const cloud = createFakeCloud(cloudStand(vonMaria(stand('T'))));
      oeffnenMit(cloud);
      const hook = await anzeige();
      expect(hook.result.current.tournament?.id).toBe('T');
      return { cloud, ...hook };
    }

    it('Serverfehler beim Nachlesen: der gezeigte Stand bleibt stehen, der nächste gelungene Abruf bringt den neuen', async () => {
      const { cloud, result } = await offenAlsMitleitung();
      const vorher = result.current.tournament;
      cloud.setState(cloudStand(vonMaria(abgeschlossen('T'))));
      cloud.fake.getWithMatchRevisions.mockRejectedValueOnce(new Error('503'));
      beide();
      await tick(500);

      expect(result.current.serverAbruf).toBe('fehler');
      expect(result.current.tournament).toBe(vorher);
      expect(result.current.isLoading).toBe(false);

      for (let i = 0; i < 3; i++) { await tick(1000); }
      expect(result.current.tournament?.lifecycleStatus).toBe('finished');
    });

    it('Netz weg beim Nachlesen: der gezeigte Stand bleibt stehen', async () => {
      const { cloud, result } = await offenAlsMitleitung();
      const vorher = result.current.tournament;
      netz.onLine = false;
      cloud.fake.getWithMatchRevisions.mockRejectedValueOnce(new TypeError('Failed to fetch'));
      signal();
      await tick(2000);

      expect(abrufe(cloud)).toBe(2);
      expect(result.current.tournament).toBe(vorher);
    });

    it('Gegenbeispiel: der Server antwortet, das Turnier ist weg oder nicht mehr erlaubt – „nicht gefunden“ wie bisher', async () => {
      const { cloud, result } = await offenAlsMitleitung();
      cloud.setState(cloudStand(stand('WEG')));
      beide();
      await tick(2000);

      expect(result.current.serverAbruf).toBe('ok');
      expect(result.current.tournament).toBeNull();
    });

    it('Gegenbeispiel: Turnierwechsel – der alte Stand bleibt nicht stehen, auch wenn der Abruf scheitert', async () => {
      const { cloud, result, rerender } = await offenAlsMitleitung();
      cloud.fake.getWithMatchRevisions.mockRejectedValue(new Error('503'));
      rerender({ turnier: 'Z' });
      await tick(0);
      signal();
      await tick(2000);

      expect(result.current.tournament).toBeNull();
      expect(result.current.isLoading).toBe(false);
    });

    it.each(['anderes Konto', 'abgemeldet'] as const)('Gegenbeispiel: %s – der alte Stand bleibt nicht stehen, auch wenn der Abruf scheitert', async (fall) => {
      const { cloud, result, rerender } = await offenAlsMitleitung();
      beide();
      await tick(2000);
      cloud.fake.getWithMatchRevisions.mockRejectedValue(new Error('503'));
      if (fall === 'anderes Konto') {
        const fremd = new OfflineRepository(new LocalStorageRepository(), cloud.fake as never, 'tom');
        created.push(fremd);
        REPOS.tournamentRepository = fremd;
      } else {
        REPOS.tournamentRepository = new LocalStorageRepository({ viewer: 'guest' });
        REPOS.isRealtimeEnabled = false;
      }
      rerender({ turnier: 'T' });
      await tick(0);
      signal();
      await tick(2000);

      expect(result.current.tournament).toBeNull();
      expect(result.current.isLoading).toBe(false);
    });

    it('Gegenbeispiel: erstes Laden ganz ohne Kopie und mit Fehler – kein ewiges Laden', async () => {
      stores.raw.set('tournaments', []);
      const cloud = createFakeCloud(cloudStand(stand('T')));
      cloud.fake.getWithMatchRevisions.mockRejectedValue(new Error('503'));
      oeffnenMit(cloud);
      const { result } = await anzeige();

      expect(result.current.tournament).toBeNull();
      expect(result.current.isLoading).toBe(false);
      expect(result.current.serverAbruf).toBe('fehler');
    });
  });

  describe('Gegenfälle zum Nachlesen', () => {
    it('gleicher Stand: die Anzeige bekommt keinen neuen Stand', async () => {
      const cloud = createFakeCloud(cloudStand(stand('T')));
      oeffnenMit(cloud);
      const { result } = await anzeige();
      const vorher = result.current.tournament;
      beide();
      await tick(2000);

      expect(abrufe(cloud)).toBe(2);
      expect(result.current.tournament).toBe(vorher);
    });

    it('ohne Netz: die Kopie bleibt, keine Fehlermeldung, keine Versuche', async () => {
      netz.onLine = false;
      const cloud = createFakeCloud(cloudStand(abgeschlossen('T')));
      cloud.fake.getWithMatchRevisions.mockRejectedValue(new TypeError('Failed to fetch'));
      oeffnenMit(cloud);
      const { result } = await anzeige();
      for (let i = 0; i < 60; i++) { await tick(1000); }

      expect(abrufe(cloud)).toBe(1);
      expect(result.current.tournament?.lifecycleStatus).toBe('fixed');
      expect(result.current.loadingError).toBeNull();
      expect(result.current.serverAbruf).not.toBe('fehler');
    });

    it('Turnierwechsel während des Nachlesens: nichts landet unter der falschen Adresse', async () => {
      const cloud = createFakeCloud(cloudStand(stand('T')));
      oeffnenMit(cloud);
      const { result, rerender } = await anzeige();
      cloud.setState(cloudStand(abgeschlossen('T')));
      const antwort = cloud.holdNextRead();
      beide();
      await tick(2000);
      expect(abrufe(cloud)).toBe(2);

      rerender({ turnier: 'U' });
      await tick(0);
      antwort.release();
      await tick(2000);

      expect(result.current.tournament?.id).toBe('U');
      expect(result.current.tournament?.lifecycleStatus).toBe('fixed');
    });

    it('Abmelden während des Nachlesens: der Stand des vorigen Kontos erscheint nicht wieder', async () => {
      const cloud = createFakeCloud(cloudStand(stand('T')));
      oeffnenMit(cloud);
      const { result, rerender } = await anzeige();
      cloud.setState(cloudStand(abgeschlossen('T')));
      const antwort = cloud.holdNextRead();
      beide();
      await tick(2000);
      expect(abrufe(cloud)).toBe(2);

      REPOS.tournamentRepository = new LocalStorageRepository({ viewer: 'guest' });
      REPOS.isRealtimeEnabled = false;
      rerender({ turnier: 'T' });
      await tick(0);
      antwort.release();
      await tick(2000);

      expect(result.current.tournament).toBeNull();
    });

    it('@FU-108 eine ungesendete eigene Änderung bleibt sichtbar', async () => {
      netz.onLine = false; // Speichern bleibt in der Warteschlange
      const cloud = createFakeCloud(cloudStand(abgeschlossen('T')));
      const offline = oeffnenMit(cloud);
      await offline.save(stand('T', { title: 'Ollis neuer Name' }));
      const { result } = await anzeige();
      beide();
      await tick(2000);

      expect(abrufe(cloud)).toBe(2);
      expect(result.current.tournament?.title).toBe('Ollis neuer Name');
    });

    it('@W5-042 Öffnen mit Nachlesen schreibt nichts', async () => {
      const cloud = createFakeCloud(cloudStand(abgeschlossen('T')));
      const offline = oeffnenMit(cloud);
      await anzeige();
      beide();
      await tick(2000);

      expect(cloud.fake.save).not.toHaveBeenCalled();
      expect(cloud.fake.updateMatches).not.toHaveBeenCalled();
      expect(cloud.fake.updateTournamentMetadata).not.toHaveBeenCalled();
      expect(offline.mutationQueue.hasPendingOf('T', ['SAVE_TOURNAMENT', 'UPDATE_MATCHES', 'UPDATE_TOURNAMENT_METADATA'])).toBe(false);
    });

    it('Gast ohne Kanal: kein Abo, kein Abruf, die Kopie steht', async () => {
      REPOS.isRealtimeEnabled = false;
      REPOS.tournamentRepository = new LocalStorageRepository();
      const { result } = await anzeige();
      await tick(60_000);

      expect(server.channels).toHaveLength(0);
      expect(result.current.tournament?.lifecycleStatus).toBe('fixed');
      expect(result.current.serverAbruf).toBe('ok');
    });
  });
});
