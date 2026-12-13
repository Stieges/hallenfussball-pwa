/**
 * @ET-060 Ebene [App] mit echtem `OfflineRepository` (Fake-Cloud): Olli schließt die Gruppe mit dem Strafstoßschießen ab, während in seiner
 * Warteschlange ein eigener Eintrag wartet. Regel Q übernimmt dann nur den Feldweg (ohne `standingDecisions`); die Entscheidung muss trotzdem
 * gelten: Dann 1 (der Sieger steht vor dem anderen, sobald sich der Dialog schließt) und Dann 2 (kein „Gleichstand – Entscheidung nötig“
 * danach). Das Nachladen ist das echte frische Lesen des Repositorys.
 */
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { useState } from 'react';
import type { Tournament } from '../../../../types/tournament';
import type { CompleteGroupRequest, CompleteGroupResult } from '../../../../core/repositories/groupCompletionCloud';

const hoisted = vi.hoisted(() => ({ repository: { current: undefined as object | undefined } }));
vi.mock('../../../../core/contexts/RepositoryContext', () => ({
  useRepositories: () => ({ tournamentRepository: hoisted.repository.current }),
}));
vi.mock('../../../auth/hooks/useCan', () => ({ useCan: () => true }));
vi.mock('../../../../hooks/useOnlineStatus', () => ({ useIsOnline: () => true }));
vi.unmock('i18next');
vi.unmock('react-i18next');
const session = vi.hoisted(() => ({ userId: null as string | null }));
const net = vi.hoisted(() => ({ online: true }));
const stores = vi.hoisted(() => ({ raw: new Map<string, unknown>(), queue: new Map<string, string>() }));

vi.mock('../../../../core/storage/StorageFactory', () => ({
  createStorage: () =>
    Promise.resolve({
      get: (key: string) => Promise.resolve(stores.raw.get(key)),
      set: (key: string, value: unknown) => { stores.raw.set(key, structuredClone(value)); return Promise.resolve(); },
    }),
}));
vi.mock('../../../../utils/safeStorage', () => ({
  safeLocalStorage: {
    getItem: vi.fn((key: string) => stores.queue.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => { stores.queue.set(key, value); }),
    setItemPersisted: vi.fn((key: string, value: string) => { stores.queue.set(key, value); return true; }),
    getIsAvailable: vi.fn(() => true),
    removeItem: vi.fn((key: string) => { stores.queue.delete(key); }),
  },
}));
vi.mock('../../../../lib/sentry', () => ({ captureFeatureError: vi.fn() }));
vi.mock('../../../../lib/supabase', () => ({
  isSupabaseConfigured: true,
  supabase: {
    auth: {
      getSession: vi.fn(async () => ({ data: { session: session.userId ? { user: { id: session.userId } } : null }, error: null })),
    },
  },
}));


import { OfflineRepository } from '../../../../core/repositories/OfflineRepository';
import { LocalStorageRepository } from '../../../../core/repositories/LocalStorageRepository';
import { createFakeCloud } from '../../../../test/fakeCloudRepository';
import { generateFullSchedule } from '../../../../core/generators';
import { calculateStandings, calculateStandingsPerGroup } from '../../../../utils/calculations';
import { completion } from '../../../../core/standings/__tests__/groupCompletionKit';
import { nikolaus } from '../../../../core/standings/__tests__/decisionTestKit';
import { i18nWrapper } from '../../standings/__tests__/tieTestKit';
import { rankingTitle } from '../../__tests__/openPlacementTestHelpers';
import { TabellenTab } from '../../TabellenTab';
import { StandingTieProvider } from '../../standings/StandingTieProvider';
import { GroupCompletionProvider } from '../GroupCompletionProvider';

const OLLI = 'olli';
let repo: OfflineRepository | undefined;

beforeEach(() => {
  stores.raw.clear();
  stores.queue.clear();
  session.userId = OLLI;
  net.online = true;
  vi.stubGlobal('navigator', { get onLine() { return net.online; } });
});
afterEach(() => { cleanup(); repo?.mutationQueue.dispose(); repo = undefined; vi.unstubAllGlobals(); });

const dialogOffen = (): boolean => document.querySelector('[role="dialog"]') !== null;
const gleichstandSichtbar = (): boolean =>
  (document.body.textContent ?? '').includes('Gleichstand – Entscheidung nötig') || screen.queryByRole('button', { name: 'Gleichstand entscheiden' }) !== null;
const ottingVorPetting = (): boolean => {
  const zeilen = Array.from(document.querySelectorAll('tbody tr')).map((z) => z.textContent ?? '');
  const [o, p] = [zeilen.findIndex((z) => z.includes('DJK Otting')), zeilen.findIndex((z) => z.includes('TSV Petting'))];
  return o >= 0 && p >= 0 && o < p;
};

describe('[App] @ET-060 Abschluss mit Strafstoßschießen bei wartendem Eintrag in Ollis Warteschlange (Regel Q)', () => {
  it('[App] @ET-060 Dann 1+2: Sobald sich der Dialog schließt, steht DJK Otting vor TSV Petting, der Gleichstand kommt nicht wieder', async () => {
    const start: Tournament = { ...nikolaus([1]), id: 'T', ownerId: OLLI, version: 7 };
    const revisions = new Map(start.matches.map((m) => [m.id, 1]));
    stores.raw.set('tournaments', [start]);
    const cloud = createFakeCloud({ tournament: start, revisions });
    const completeGroup = vi.fn(async (_id: string, request: CompleteGroupRequest): Promise<CompleteGroupResult> => {
        const current = (await cloud.fake.get('T'))!;
        const { tieDecisions } = request;
        cloud.setState({
          tournament: { ...current, standingDecisions: tieDecisions.map(({ reason: _r, ...d }) => d), groupCompletions: [completion('', [...request.ranking])], version: (current.version ?? 0) + 1 },
          revisions,
        });
        return { status: 'ok', alreadyCompleted: false, changed: [], tournamentVersion: (current.version ?? 0) + 1 };
      });
    Object.assign(cloud.fake, {
      readBracketLog: vi.fn(async () => undefined),
      updateMatches: vi.fn(() => new Promise<void>(() => undefined)), // Ollis eigener Eintrag ist unterwegs und wartet auf den Server (Regel Q)
      completeGroup,
    });
    repo = new OfflineRepository(new LocalStorageRepository(), cloud.fake as never, OLLI);
    hoisted.repository.current = repo;
    await repo.get('T', { fresh: true });
    await repo.updateMatches('T', [{ id: start.matches[0].id, scoreA: start.matches[0].scoreA ?? 0, scoreB: start.matches[0].scoreB ?? 0 }]); // ein eigener Eintrag wartet

    const Wrapper = await i18nWrapper('de');
    function Ansicht({ erster }: { erster: Tournament }) {
      const [t, setT] = useState(erster);
      const nachladen = async (): Promise<void> => { const frisch = await repo!.get('T', { fresh: true }); if (frisch) { setT(frisch); } };
      return (
        <Wrapper>
          <MemoryRouter>
            <StandingTieProvider tournamentId="T" onChanged={nachladen}>
              <GroupCompletionProvider tournament={t}>
                <TabellenTab tournament={t} schedule={generateFullSchedule(t)} currentStandings={calculateStandingsPerGroup(t)} overallStandings={calculateStandings(t.teams, t.matches, t)} />
              </GroupCompletionProvider>
            </StandingTieProvider>
          </MemoryRouter>
        </Wrapper>
      );
    }
    render(<Ansicht erster={(await repo.get('T'))!} />);
    await userEvent.click(screen.getByRole('button', { name: rankingTitle('de') }));
    expect(gleichstandSichtbar()).toBe(true);
    await userEvent.click(screen.getByTestId('group-close-button-all'));
    await screen.findByTestId('tie-decision-dialog');
    await userEvent.click(screen.getByTestId('tie-pick-shootout'));
    await userEvent.type(screen.getByLabelText(/DJK Otting/), '4');
    await userEvent.type(screen.getByLabelText(/TSV Petting/), '3');
    await userEvent.click(screen.getByTestId('group-close-confirm'));
    await waitFor(() => { expect(completeGroup).toHaveBeenCalledTimes(1); });
    await waitFor(() => { expect(dialogOffen()).toBe(false); });
    await act(async () => { await Promise.resolve(); });
    expect(ottingVorPetting()).toBe(true);
    expect(gleichstandSichtbar()).toBe(false);
  });
});
