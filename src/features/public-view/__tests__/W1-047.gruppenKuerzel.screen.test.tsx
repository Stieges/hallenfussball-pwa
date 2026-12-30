/** @W1-047 Zuschauer-Seite: bei jedem Gruppenspiel ist „Gruppe Nord“ von „Gruppe Süd“ zu unterscheiden, nirgends „Gruppe GR“. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.unmock('i18next');
vi.unmock('react-i18next');
import { initRealDeI18n } from '../../../test/realDeI18n';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { buildLiveViewTournament, SHARE_CODE } from '../../../screens/__tests__/liveViewFixture';

const { supabaseGet, localGet, rpc } = vi.hoisted(() => ({ supabaseGet: vi.fn(), localGet: vi.fn(), rpc: vi.fn() }));

vi.mock('../../../lib/supabase', () => ({ isSupabaseConfigured: true, supabase: { from: vi.fn(), rpc } }));
vi.mock('../../../core/repositories/SupabaseRepository', () => ({
  SupabaseRepository: vi.fn(function SupabaseRepository() { return { getByShareCode: supabaseGet }; }),
}));
vi.mock('../../../core/repositories/LocalStorageRepository', () => ({
  LocalStorageRepository: vi.fn(function LocalStorageRepository() { return { getByShareCode: localGet }; }),
}));
vi.mock('../defaultPublicSource', async () => {
  const { createLegacyPublicSource } = await import('../legacyPublicSource');
  return { defaultPublicTournamentSource: createLegacyPublicSource() };
});
await initRealDeI18n();

import { LiveViewScreen } from '../../../screens/LiveViewScreen';
import { RepositoryProvider } from '../../../core/contexts/RepositoryContext';

describe('@W1-047 Zuschauer-Seite', () => {
  beforeEach(() => {
    localStorage.clear();
    supabaseGet.mockResolvedValue({ ...buildLiveViewTournament(), groups: [{ id: 'A', customName: 'Gruppe Nord' }, { id: 'B', customName: 'Gruppe Süd' }] });
    localGet.mockResolvedValue(null);
    rpc.mockResolvedValue({ data: null, error: { message: 'x' } });
  });

  it('Kopfkarte und Spielkarten nennen „NO“ bzw. „SÜ“, nirgends „Gruppe GR“', async () => {
    const { container } = render(
      <RepositoryProvider user={null}>
        <MemoryRouter initialEntries={[`/live/${SHARE_CODE}`]}><LiveViewScreen shareCode={SHARE_CODE} /></MemoryRouter>
      </RepositoryProvider>,
    );
    await screen.findAllByRole('heading', { level: 1, name: 'Hallencup Nord' });
    await screen.findAllByText(/Gruppe NO/);
    const text = container.textContent ?? '';
    expect(text).not.toContain('Gruppe GR');
    expect(text).toContain('Gruppe SÜ');
  });
});
