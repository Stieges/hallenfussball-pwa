/**
 * @FU-105 (Marias Gerät folgt Olli): Eine reine Änderung der Turnierzeile (Ort, Name, Einstellungen) löst keinen Realtime-Push aus,
 * `tournaments` steht nicht in der Publikation. Das Änderungssignal `display:<id>` (Datenbank-Auslöser auf `tournaments`, Migration
 * 20261118_006) lässt die Turnierverwaltung frisch lesen, über denselben Bündler wie der Push. Ebene [Hook].
 * Mocks wie useTournamentManager.turnierWechsel.test.tsx; das Signal ist ein Ersatz mit `ausloesen`.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { Tournament } from '../../core/models/types';
import { useTournamentManager } from '../useTournamentManager';
import { PUSH_COALESCE_MAX_WAIT_MS } from '../coalescePushes';
import { looseVs } from '../../test/matchSlotFixtures';

const mockLoadTournament = vi.fn();

vi.mock('../../core/services/TournamentService', () => {
  class MockTournamentService {
    loadTournament = mockLoadTournament;
    updateTournament = vi.fn();
    schedule = {};
  }
  return { TournamentService: MockTournamentService };
});

const STABLE_TOURNAMENT_REPOSITORY = {};
const repositories = vi.hoisted(() => ({ isRealtimeEnabled: true }));
vi.mock('../../core/contexts/RepositoryContext', () => ({
  useRepositories: () => ({ tournamentRepository: STABLE_TOURNAMENT_REPOSITORY, isRealtimeEnabled: repositories.isRealtimeEnabled }),
}));
vi.mock('../useRealtimeTournament', () => ({
  useRealtimeTournament: () => ({ isConnected: true, status: 'connected' }),
}));
vi.mock('../../features/match-engine/useMatchEngineContext', () => ({
  useMatchEngineContextOptional: () => null,
}));

const signal = vi.hoisted(() => {
  const abmeldungen: string[] = [];
  const listeners = new Map<string, () => void>();
  const optionen: unknown[] = [];
  const subscribe = (id: string, onSignal: () => void, _client: unknown, opts: unknown) => {
    listeners.set(id, onSignal);
    optionen.push(opts);
    return () => { abmeldungen.push(id); listeners.delete(id); };
  };
  return { abmeldungen, listeners, optionen, subscribe };
});
vi.mock('../../core/realtime/displaySignal', () => ({ subscribeDisplaySignal: signal.subscribe }));

function turnier(id: string, ort: string): Tournament {
  return {
    id, title: 'Cup', location: { name: ort }, matches: [{ id: `${id}-m1`, round: 1, field: 1, ...looseVs('a', 'b'), scoreA: 0, scoreB: 0, matchStatus: 'scheduled', scheduledTime: new Date('2026-11-07T10:00:00.000Z') }],
    teams: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], placementLogic: [], groupPhaseGameDuration: 10,
    pointSystem: { win: 3, draw: 1, loss: 0 }, numberOfFields: 1, version: 3,
  } as unknown as Tournament;
}

describe('@FU-105 [Hook] useTournamentManager: Änderungssignal der Turnierzeile', () => {
  beforeEach(() => {
    mockLoadTournament.mockReset();
    signal.abmeldungen.length = 0;
    signal.listeners.clear();
    signal.optionen.length = 0;
    repositories.isRealtimeEnabled = true;
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });
  afterEach(() => { vi.useRealTimers(); });

  async function offen() {
    mockLoadTournament.mockResolvedValueOnce(turnier('t1', 'Halle alt'));
    const rendered = renderHook(() => useTournamentManager('t1'));
    await waitFor(() => expect(rendered.result.current.tournament?.location.name).toBe('Halle alt'));
    mockLoadTournament.mockClear();
    return rendered;
  }

  it('@FU-105 [Hook] ein Signal löst genau ein frisches Lesen aus; mehrere Signale in Folge werden zusammengefasst', async () => {
    const rendered = await offen();
    mockLoadTournament.mockResolvedValue(turnier('t1', 'Halle Z4-1'));
    act(() => { signal.listeners.get('t1')?.(); signal.listeners.get('t1')?.(); signal.listeners.get('t1')?.(); });
    await act(async () => { await vi.advanceTimersByTimeAsync(PUSH_COALESCE_MAX_WAIT_MS + 50); });
    expect(mockLoadTournament).toHaveBeenCalledTimes(1);
    expect(mockLoadTournament).toHaveBeenCalledWith('t1', { fresh: true, onServerOutcome: expect.any(Function) });
    await waitFor(() => expect(rendered.result.current.tournament?.location.name).toBe('Halle Z4-1'));
  });

  it('@FU-105 @FU-155 [Hook] der erste Beitritt wird getrennt angemeldet (Nachlesen beim Öffnen)', async () => {
    await offen();
    expect(signal.optionen).toEqual([{ beimErstenBeitritt: expect.any(Function) }]);
  });

  it('@FU-105 [Hook] Abmelden beim Schließen der Verwaltung und beim Wechsel des Turniers', async () => {
    const rendered = await offen();
    rendered.unmount();
    expect(signal.abmeldungen).toEqual(['t1']);
    expect(signal.listeners.size).toBe(0);
  });

  it('@FU-105 [Hook] ohne Realtime (Gast, lokal) gibt es kein Abo', async () => {
    repositories.isRealtimeEnabled = false;
    mockLoadTournament.mockResolvedValueOnce(turnier('t1', 'Halle alt'));
    const rendered = renderHook(() => useTournamentManager('t1'));
    await waitFor(() => expect(rendered.result.current.tournament).not.toBeNull());
    expect(signal.listeners.size).toBe(0);
  });

  it('@FU-105 [Hook] ein noch wartendes Lesen entfällt, wenn die Verwaltung schließt', async () => {
    const rendered = await offen();
    act(() => { signal.listeners.get('t1')?.(); });
    rendered.unmount();
    await act(async () => { await vi.advanceTimersByTimeAsync(PUSH_COALESCE_MAX_WAIT_MS + 50); });
    expect(mockLoadTournament).not.toHaveBeenCalled();
  });
});
