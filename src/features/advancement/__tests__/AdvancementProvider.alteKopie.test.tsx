/**
 * @TM-242 mit Konto (hf-pt8f PR 5, T11): eine schon geladene alte Kopie des Spiels überdeckt den frisch gelesenen Stand,
 * bis sie nachgezogen ist. Engine nachgestellt; gezeigt wird wie in der App „Server-Stand, darüber die Kopie“.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
vi.unmock('i18next');
vi.unmock('react-i18next');
import { useState } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('../../../core/contexts/RepositoryContext', () => ({ useRepositories: () => ({ tournamentRepository: {} }) }));
vi.mock('../../auth/hooks/useCan', () => ({ useCanState: () => ({ allowed: true, isLoading: false }), useCan: () => true }));
vi.mock('../../../hooks/useOnlineStatus', () => ({ useIsOnline: () => true }));

import { initRealDeI18n } from '../../../test/realDeI18n';
import { ADV } from '../../../test/advancementKit';
import { bothAbsentTournament, patchMatch } from '../../../test/advancementUiKit';
import { MatchEngineContext, type MatchEngineContextValue } from '../../match-engine/matchEngineContextInstance';
import { AdvancementProvider } from '../AdvancementProvider';

beforeAll(async () => { await initRealDeI18n(); });

const running = () => patchMatch(bothAbsentTournament(), ADV.hf1, { matchStatus: 'running', decidedBy: undefined, forfeitAbsent: undefined });

describe('@TM-242 alte Spielkopie', () => {
  it('nach dem Lesen wird die Kopie nachgezogen: der Dialog erscheint', async () => {
    let copyIsOld = true;
    let redraw: () => void = () => undefined;
    const catchUp = vi.fn(async () => { copyIsOld = false; redraw(); });
    const engine = { view: () => null, subscribe: () => () => undefined, ensureMatch: async () => undefined, catchUp };
    const context = { engine, accountId: 'olli' } as unknown as MatchEngineContextValue;

    function Verwaltung() {
      const [server, setServer] = useState(running);
      const [, setTick] = useState(0);
      redraw = () => { setTick((n) => n + 1); };
      return (
        <AdvancementProvider
          tournament={copyIsOld ? running() : server}
          reload={async () => { setServer(bothAbsentTournament()); }}
        >
          <span />
        </AdvancementProvider>
      );
    }
    render(
      <MatchEngineContext.Provider value={context}>
        <MemoryRouter initialEntries={[`/tournament/T-adv/schedule?weiterkommen=${ADV.hf1}`]}>
          <Verwaltung />
        </MemoryRouter>
      </MatchEngineContext.Provider>,
    );
    expect(await screen.findByText('Wer kommt weiter?')).toBeTruthy();
    await waitFor(() => { expect(catchUp).toHaveBeenCalledTimes(1); });
  });
});
