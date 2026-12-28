/**
 * „Weiterkommen festlegen“ ohne Konto mit echtem Speicher, echter Engine und `useTournamentManager` (hf-pt8f, @TM-241,
 * @TM-235, @TM-231): festlegen erst, wenn die Wertung verarbeitet ist, und die Festlegung übersteht ein Voll-Speichern.
 */
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
vi.unmock('i18next');
vi.unmock('react-i18next');
import { useEffect, useState } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const env = vi.hoisted((): { repository: unknown; online: boolean } => ({ repository: undefined, online: true }));
vi.mock('../../../core/contexts/RepositoryContext', () => ({
  useRepositories: () => ({ tournamentRepository: env.repository, isRealtimeEnabled: false }),
}));
vi.mock('../../auth/hooks/useCan', () => ({
  useCanState: () => ({ allowed: true, isLoading: false }),
  useCan: () => true,
}));
vi.mock('../../../hooks/useOnlineStatus', () => ({ useIsOnline: () => env.online }));

import { initRealDeI18n } from '../../../test/realDeI18n';
import { MatchCommands } from '../../../core/match/client';
import { LocalStorageRepository } from '../../../core/repositories/LocalStorageRepository';
import { enqueueKo, readKoQueue, removeFromKoQueue } from '../../../hooks/koResolutionQueue';
import { useTournamentManager } from '../../../hooks/useTournamentManager';
import { matchSideTeamId } from '../../../core/models/matchSlot';
import type { Tournament } from '../../../types/tournament';
import { ADV, CTX_HF1 } from '../../../test/advancementKit';
import { bothAbsentTournament } from '../../../test/advancementUiKit';
import { makeScheduleEngine, settle, type ScheduleEngine } from '../../../test/scheduleEngineHarness';
import { MatchEngineContext } from '../../match-engine/matchEngineContextInstance';
import { AdvancementProvider } from '../AdvancementProvider';

beforeAll(async () => { await initRealDeI18n(); });

let run = 0;

describe('Weiterkommen festlegen ohne Konto', () => {
  let h: ScheduleEngine;
  let repo: LocalStorageRepository;
  let id: string;
  let save: () => Promise<void>;
  let eventId: string;

  beforeEach(async () => {
    localStorage.clear();
    env.online = true;
    vi.stubGlobal('indexedDB', new IDBFactory());
    h = await makeScheduleEngine('guest');
    run += 1;
    id = `T-adv-${run}`;
    repo = new LocalStorageRepository({ viewer: 'guest' });
    env.repository = repo;
    // gespeichert wie ohne Konto: Halbfinale 1 ohne Stand und Status, die Wertung steht nur im Eintrag des Geräts
    const t = bothAbsentTournament({ matchStatus: 'scheduled', scoreA: undefined, scoreB: undefined, decidedBy: undefined, forfeitAbsent: undefined });
    await repo.save({ ...t, id, sportId: 'football-indoor' });
    const commands = new MatchCommands({ engine: h.engine, store: h.store, sender: h.sender, accountId: 'guest' });
    await h.engine.ensureMatch(ADV.hf1, CTX_HF1, id);
    eventId = (await commands.forfeit(ADV.hf1, CTX_HF1, 'leitung', 'both', { a: 0, b: 0 })) ?? '';
  });
  afterEach(() => {
    h.engine.stop();
    vi.unstubAllGlobals();
  });

  function Verwaltung({ verarbeiten }: { verarbeiten: boolean }) {
    const manager = useTournamentManager(verarbeiten ? id : 'ohne-verarbeitung');
    const other = useStored(verarbeiten);
    const tournament = verarbeiten ? manager.tournament : other;
    if (!tournament) {
      return null;
    }
    save = () => manager.saveTournamentOrThrow(tournament);
    return (
      <AdvancementProvider tournament={tournament} reload={() => manager.reload({ fresh: true })}>
        <span />
      </AdvancementProvider>
    );
  }

  /** Ohne den Lauf, der die Warteliste verarbeitet: nur das gespeicherte Turnier. */
  function useStored(verarbeiten: boolean) {
    const [tournament, setTournament] = useState<Tournament | null>(null);
    useEffect(() => {
      if (!verarbeiten) {
        void repo.get(id).then(setTournament);
      }
    }, [verarbeiten]);
    return tournament;
  }

  function mount(verarbeiten: boolean) {
    render(
      <MatchEngineContext.Provider value={h.value}>
        <MemoryRouter initialEntries={[`/tournament/${id}/schedule?weiterkommen=${ADV.hf1}`]}>
          <Verwaltung verarbeiten={verarbeiten} />
        </MemoryRouter>
      </MatchEngineContext.Provider>,
    );
  }

  const confirm = () => screen.getByTestId<HTMLButtonElement>('advancement-confirm');
  async function fill() {
    await screen.findByTestId('advancement-dialog');
    fireEvent.click(screen.getByRole('button', { name: 'DJK Berg' }));
    fireEvent.change(screen.getByTestId('advancement-reason'), { target: { value: 'Los' } });
  }
  const finalist = async () => {
    const stored = await repo.get(id);
    const finale = stored?.matches.find((m) => m.id === ADV.finale);
    return finale ? matchSideTeamId(finale, 'A') : undefined;
  };

  it('@TM-241: solange die Wertung in der Warteliste steht, ist „Festlegen“ gesperrt; danach ohne neue Eingabe frei', async () => {
    enqueueKo('guest', id, { eventId, matchId: ADV.hf1 });
    mount(false);
    await fill();
    expect(confirm().disabled).toBe(true);
    expect(confirm().textContent).toBe('Wertung wird übertragen …');

    await act(async () => { removeFromKoQueue('guest', id, new Set([eventId])); });

    expect(confirm().disabled).toBe(false);
    expect(confirm().textContent).toBe('Festlegen');
  });

  it('@TM-231, @TM-235: auch ohne Netz – DJK Berg steht im Finale und bleibt dort, auch nach einem Voll-Speichern', async () => {
    env.online = false;
    enqueueKo('guest', id, { eventId, matchId: ADV.hf1 });
    mount(true);
    await fill();
    await waitFor(() => { expect(confirm().disabled).toBe(false); });
    expect(readKoQueue('guest', id)).toHaveLength(0);

    await act(async () => { fireEvent.click(confirm()); await settle(); });
    await waitFor(() => { expect(screen.queryByTestId('advancement-dialog')).toBeNull(); });
    expect(await finalist()).toBe(ADV.berg);

    await act(async () => { await save(); });
    expect(await finalist()).toBe(ADV.berg);
    expect((await repo.get(id))?.matches.find((m) => m.id === ADV.hf1)?.localAdvance).toMatchObject({ teamId: ADV.berg, reason: 'Los' });
  });
});
