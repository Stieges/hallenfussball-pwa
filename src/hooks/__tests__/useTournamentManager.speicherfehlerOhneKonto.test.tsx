/**
 * @TM-252 ohne Konto: Ein gescheitertes Speichern auf dem Gerät ist vom Ladefehler getrennt, steht bis zum nächsten
 * gelungenen Speichern und verdeckt nichts. Im Konto bleibt der bisherige Weg.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';

const env = vi.hoisted((): { repository: unknown } => ({ repository: undefined }));
vi.mock('../../core/contexts/RepositoryContext', () => ({ useRepositories: () => ({ tournamentRepository: env.repository, isRealtimeEnabled: false }) }));
vi.mock('../../components/ui/Toast', () => ({ useToast: () => ({ showError: vi.fn() }), useOptionalToast: () => null }));
vi.mock('../useRealtimeTournament', () => ({ useRealtimeTournament: () => ({ isConnected: false, status: 'disconnected' }) }));

import { ForfeitScoreLockedError } from '../../core/errors';
import { LocalStorageRepository } from '../../core/repositories/LocalStorageRepository';
import { useSaveFailure } from '../saveFailure';
import { useMatchesSave } from '../useMatchesSave';
import { useTournamentManager } from '../useTournamentManager';
import { scheduleTournament } from '../../test/scheduleEngineHarness';

let lauf = 0;

describe('@TM-252 Speichern auf dem Gerät scheitert', () => {
  let repo: LocalStorageRepository;
  let id: string;

  beforeEach(async () => {
    localStorage.clear();
    lauf += 1;
    id = `SF-${lauf}`;
    repo = new LocalStorageRepository();
    env.repository = repo;
    await repo.save({ ...scheduleTournament(), id });
  });

  const oeffnen = async () => {
    const view = renderHook(() => ({ manager: useTournamentManager(id), failed: useSaveFailure(id) !== 'none' }));
    await waitFor(() => expect(view.result.current.manager.tournament).not.toBeNull());
    return view;
  };

  it('Hinweis statt Ladefehler, Inhalt bleibt; gelingt das Speichern wieder, verschwindet er', async () => {
    const view = await oeffnen();
    const echt = repo.save.bind(repo);
    const speichern = vi.spyOn(repo, 'save').mockRejectedValue(new Error('voll'));
    const speichere = (title: string) => act(async () => {
      await view.result.current.manager.handleTournamentUpdate({ ...view.result.current.manager.tournament!, title });
    });

    await speichere('neu');
    expect(view.result.current.failed).toBe(true);
    expect(view.result.current.manager.loadingError).toBeNull();
    expect(view.result.current.manager.tournament).not.toBeNull();

    speichern.mockImplementation(echt);
    await speichere('neuer');
    expect(view.result.current.failed).toBe(false);
  });

  it('gezieltes Speichern eines Spiels meldet und räumt denselben Hinweis', async () => {
    const schedule = { updateMatch: vi.fn().mockRejectedValueOnce(new Error('voll')).mockResolvedValue(undefined), updateMatches: vi.fn() };
    const view = renderHook(() => ({ save: useMatchesSave(schedule as never, id, true), failed: useSaveFailure(id) !== 'none' }));

    await act(async () => { view.result.current.save([{ id: 'spiel-7' }]); await Promise.resolve(); });
    await waitFor(() => expect(view.result.current.failed).toBe(true));
    await act(async () => { view.result.current.save([{ id: 'spiel-7' }]); await Promise.resolve(); });
    await waitFor(() => expect(view.result.current.failed).toBe(false));
  });

  it('eine gesperrte Wertung ist eine Ablehnung: kein Speicherhinweis', async () => {
    const view = await oeffnen();
    vi.spyOn(repo, 'save').mockRejectedValue(new ForfeitScoreLockedError());

    await act(async () => {
      await view.result.current.manager.handleTournamentUpdate({ ...view.result.current.manager.tournament!, title: 'neu' });
    });

    expect(view.result.current.failed).toBe(false);
    expect(view.result.current.manager.loadingError).toBeNull();
  });

  it('lässt sich das Turnier gar nicht laden, bleibt es beim Ladefehler ohne Speicher-Hinweis', async () => {
    vi.spyOn(repo, 'get').mockRejectedValue(new Error('kaputt'));
    const view = renderHook(() => ({ manager: useTournamentManager(id), failed: useSaveFailure(id) !== 'none' }));

    await waitFor(() => expect(view.result.current.manager.loadingError).not.toBeNull());
    expect(view.result.current.failed).toBe(false);
  });
});
