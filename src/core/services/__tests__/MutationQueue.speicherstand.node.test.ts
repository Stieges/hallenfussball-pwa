/**
 * @FU-160: Nach einer Ablehnung gilt der Speicherstand für die neueste Eingabe. Hier die Warteschlange: der Fehlerstand eines
 * alten Eintrags gilt nicht für einen noch nicht versuchten, und eine vom Server bestätigte neuere Angabe überholt die abgelehnte.
 */
import 'fake-indexeddb/auto';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { Tournament } from '../../models/types';

const mockStorage = new Map<string, string>();
vi.mock('../../utils/safeStorage', () => ({
  safeLocalStorage: {
    setItemPersisted: vi.fn((key: string, value: string) => { mockStorage.set(key, value); return true; }),
    getItem: vi.fn((key: string) => mockStorage.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => { mockStorage.set(key, value); }),
    removeItem: vi.fn((key: string) => { mockStorage.delete(key); }),
  },
}));
vi.mock('../../../lib/sentry', () => ({ captureFeatureError: vi.fn() }));

import { MutationQueue } from '../MutationQueue';

const invalid = (): Error => Object.assign(new Error('invalid input'), { code: '22007' });
const tournament = (id: string, title = 'x'): Tournament => ({ id, title, matches: [] }) as unknown as Tournament;

function createMockRepo() {
  return {
    save: vi.fn(async (): Promise<void> => undefined),
    delete: vi.fn(async () => undefined),
    updateMatch: vi.fn(async () => undefined),
    updateMatches: vi.fn(async () => undefined),
    updateTournamentMetadata: vi.fn(async () => undefined),
    get: vi.fn(async () => null),
  };
}

async function flush(): Promise<void> {
  for (let i = 0; i < 20; i++) { await new Promise<void>((resolve) => setImmediate(resolve)); }
}

const superseded = (queue: MutationQueue, id: string): Array<boolean> => queue.failedItems(id).map((item) => item.superseded === true);

describe('Warteschlange: Speicherstand nach einer Ablehnung (@FU-160)', () => {
  const created: MutationQueue[] = [];
  const neu = (repo: ReturnType<typeof createMockRepo>): MutationQueue => {
    const queue = new MutationQueue(repo as never);
    created.push(queue);
    return queue;
  };

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    vi.setSystemTime(new Date('2027-01-02T10:00:00Z'));
    mockStorage.clear();
    created.length = 0;
    vi.stubGlobal('navigator', { onLine: true });
  });
  afterEach(() => {
    created.forEach((q) => q.dispose());
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it.each(['t1', 'anderes-turnier'])('nach der Ablehnung gilt der Fehler nicht für einen noch nicht versuchten Eintrag (%s)', async (naechstes) => {
    const repo = createMockRepo();
    repo.save.mockRejectedValueOnce(invalid()).mockImplementation(() => new Promise<void>(() => undefined));
    const queue = neu(repo);
    queue.enqueue('SAVE_TOURNAMENT', tournament('t1'));
    await flush();
    expect(queue.getLastFailure()).toBe('permanent');

    queue.enqueue('SAVE_TOURNAMENT', tournament(naechstes, 'neu'));
    await flush();
    expect(queue.getPendingCount()).toBe(1);
    expect(queue.getLastFailure()).toBeNull();
  });

  it('Gegenbeispiel: der wartende Eintrag ist selbst gescheitert → „permanent“, auch beim ersten Melden', async () => {
    const repo = createMockRepo();
    repo.save.mockRejectedValue(new Error('unerwartete Antwort'));
    const queue = neu(repo);
    const gemeldet: Array<string | null> = [];
    queue.subscribe(() => gemeldet.push(queue.getLastFailure()));
    queue.enqueue('SAVE_TOURNAMENT', tournament('t1'));
    await flush();
    expect(queue.getLastFailure()).toBe('permanent');
    expect(gemeldet).toContain('permanent');
  });

  it('eine später bestätigte Angabe überholt die abgelehnte; das bleibt nach Neustart, der Eintrag bleibt in der Liste', async () => {
    const repo = createMockRepo();
    repo.save.mockRejectedValueOnce(invalid());
    const queue = neu(repo);
    queue.enqueue('SAVE_TOURNAMENT', tournament('t1'));
    await flush();
    expect(superseded(queue, 't1')).toEqual([false]);

    vi.setSystemTime(new Date('2027-01-02T10:01:00Z'));
    queue.enqueue('SAVE_TOURNAMENT', tournament('t1', 'berichtigt'));
    await flush();
    expect(superseded(queue, 't1')).toEqual([true]);
    expect(superseded(neu(createMockRepo()), 't1')).toEqual([true]);
  });

  it('Gegenbeispiele: anderes Turnier oder nur Metadaten nach abgelehntem Ganzen überholen nichts', async () => {
    const repo = createMockRepo();
    repo.save.mockRejectedValueOnce(invalid());
    const queue = neu(repo);
    queue.enqueue('SAVE_TOURNAMENT', tournament('t1'));
    await flush();

    vi.setSystemTime(new Date('2027-01-02T10:01:00Z'));
    queue.enqueue('SAVE_TOURNAMENT', tournament('t2'));
    queue.enqueue('UPDATE_TOURNAMENT_METADATA', { tournamentId: 't1', metadata: { title: 'y' } });
    await flush();
    expect(queue.getPendingCount()).toBe(0);
    expect(superseded(queue, 't1')).toEqual([false]);
  });

  it('Gegenbeispiel: „Erneut versuchen“ eines älteren Eintrags überholt die neuere abgelehnte Eingabe nicht', async () => {
    const repo = createMockRepo();
    repo.save.mockRejectedValueOnce(invalid()).mockRejectedValueOnce(invalid());
    const queue = neu(repo);
    queue.enqueue('SAVE_TOURNAMENT', tournament('t1', 'alt'));
    await flush();
    vi.setSystemTime(new Date('2027-01-02T10:01:00Z'));
    queue.enqueue('SAVE_TOURNAMENT', tournament('t1', 'neuer'));
    await flush();

    vi.setSystemTime(new Date('2027-01-02T10:02:00Z'));
    queue.retryFailedMutation(queue.failedItems('t1')[0].id);
    await flush();
    expect(queue.getPendingCount()).toBe(0);
    expect(superseded(queue, 't1')).toEqual([false]);
  });
});
