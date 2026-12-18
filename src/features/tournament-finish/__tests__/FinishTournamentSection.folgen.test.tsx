/**
 * @LZ-029 „kurz danach“: Der Abschluss lehnt ab und nennt einen Folgen-Hinweis, den der letzte Abruf noch nicht kannte. Die Section liest
 * dann sofort neu; danach steht im Eintrag „DJK Berg statt FC Nord im Finale“ (nicht der neutrale Satz). Erwartung aus dem Gherkin.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.unmock('i18next');
vi.unmock('react-i18next');
import { initRealDeI18n } from '../../../test/realDeI18n';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { FolgenHinweis } from '../../../core/repositories/bracketNoticesCloud';
import type { FolgenHinweiseState } from '../../folgenhinweise/useFolgenHinweise';
import type { FinishState } from '../../../hooks/useFinishTournament';
import { folgenTurnier, hinweis, SPIEL, TEAM } from '../../folgenhinweise/__tests__/folgenKit';

vi.mock('../../auth/hooks/useMyTournamentRole', () => ({ useMyTournamentRole: () => ({ role: 'owner', isLoading: false }) }));
vi.mock('../../../core/utils/safeStorage', () => ({ safeLocalStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined } }));
vi.mock('../../../core/contexts/RepositoryContext', () => ({ useRepositories: () => ({ tournamentRepository: { get: vi.fn() } }) }));
vi.mock('../../klaerungsliste/useMatchReviews', () => ({ useMatchReviews: () => ({ enabled: true, reviews: [], refresh: vi.fn() }) }));
vi.mock('../hooks/useStoredFinalStandings', () => ({ useStoredFinalStandings: () => ({ status: 'loading' }) }));
vi.mock('../hooks/useLateEntries', () => ({ useLateEntries: () => ({ status: 'loading', entries: [] }) }));
vi.mock('../../auth/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'olli', name: 'Olli' } }) }));
vi.mock('../../../hooks/useOnlineStatus', () => ({ useIsOnline: () => true, useOnlineStatus: () => ({ isOnline: true, wasOffline: false }) }));

const stand = vi.hoisted(() => ({ alle: [] as FolgenHinweis[], refresh: vi.fn(), aktiv: [] as boolean[] }));
vi.mock('../../folgenhinweise/useFolgenHinweise', () => ({
  useFolgenHinweise: (_id: string, optionen?: { aktiv?: boolean }): FolgenHinweiseState => {
    stand.aktiv.push(optionen?.aktiv ?? true);
    return { enabled: true, online: true, alle: stand.alle, offen: stand.alle, erledigt: [], standVom: null, refresh: stand.refresh, verwerfe: vi.fn() };
  },
}));
const ablehnung = vi.hoisted((): { state: FinishState } => ({ state: { phase: 'idle' } }));
vi.mock('../../../hooks/useFinishTournament', () => ({
  useFinishTournament: () => ({ state: ablehnung.state, start: vi.fn().mockResolvedValue(undefined), confirm: vi.fn(), retry: vi.fn(), reset: vi.fn() }),
}));
await initRealDeI18n();
const { FinishTournamentSection } = await import('../components/FinishTournamentSection');

const turnier = { ...folgenTurnier({ finale: 'finished', platz3: 'finished' }), status: 'published' as const, lifecycleStatus: 'fixed' as const };
const kommt = hinweis({ id: 4, kind: 'started_follow_up', matchId: SPIEL.finale, originTeamId: TEAM.berg, currentTeamId: TEAM.nord });
const zeige = () => render(<MemoryRouter><FinishTournamentSection tournament={turnier} onReload={vi.fn().mockResolvedValue(undefined)} /></MemoryRouter>);

beforeEach(() => {
  stand.alle = []; stand.aktiv = []; stand.refresh.mockReset(); stand.refresh.mockResolvedValue(undefined);
  ablehnung.state = { phase: 'rejected', reason: { code: 'OPEN_ITEMS', items: [{ kind: 'notice_open', noticeId: 4, matchId: SPIEL.finale, side: 'A' }] } };
});

describe('@LZ-029 der Abschluss kennt einen Hinweis „kurz danach“', () => {
  it('der Hinweis fehlt im Stand: die Section liest sofort neu, danach nennt der Eintrag die Teams', () => {
    const { rerender } = zeige();
    fireEvent.click(screen.getByTestId('tournament-finish-open'));
    expect(stand.refresh, 'sofort neu lesen, nicht bis zur nächsten 15-s-Abfrage warten').toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('finish-open-item')).toHaveTextContent('wer im Finale antritt'); // bis zur Antwort der neutrale Satz
    stand.alle = [kommt];
    act(() => { rerender(<MemoryRouter><FinishTournamentSection tournament={turnier} onReload={vi.fn().mockResolvedValue(undefined)} /></MemoryRouter>); });
    expect(screen.getByTestId('finish-open-item')).toHaveTextContent('DJK Berg statt FC Nord im Finale');
  });

  it('der Hinweis ist schon bekannt: kein zusätzliches Lesen', () => {
    stand.alle = [kommt];
    zeige();
    fireEvent.click(screen.getByTestId('tournament-finish-open'));
    expect(stand.refresh).not.toHaveBeenCalled();
  });

  it('bleibt der Hinweis auch nach dem Lesen unbekannt, wird nicht endlos gelesen (je Kennung einmal)', () => {
    const { rerender } = zeige();
    fireEvent.click(screen.getByTestId('tournament-finish-open'));
    rerender(<MemoryRouter><FinishTournamentSection tournament={turnier} onReload={vi.fn().mockResolvedValue(undefined)} /></MemoryRouter>);
    expect(stand.refresh).toHaveBeenCalledTimes(1);
  });

  it('N10: die Section fragt die Hinweise nur bei geöffnetem Dialog (der Kopf fragt sie schon)', () => {
    zeige();
    expect(stand.aktiv.every((a) => !a)).toBe(true);
    fireEvent.click(screen.getByTestId('tournament-finish-open'));
    expect(stand.aktiv.at(-1)).toBe(true);
  });
});
