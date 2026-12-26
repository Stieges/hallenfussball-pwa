/**
 * @W4-010 / @TM-174: Die Zuschauer-Seite zeigt die eingeschobene Pause nur mit ihren Zeiten – den Grund sieht nur die Turnierleitung.
 */
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const { supabaseGet } = vi.hoisted(() => ({ supabaseGet: vi.fn() }));
vi.mock('../../lib/supabase', () => ({ isSupabaseConfigured: true, supabase: { from: vi.fn(), rpc: vi.fn() } }));
vi.mock('../../core/repositories/SupabaseRepository', () => ({
  SupabaseRepository: vi.fn(function SupabaseRepository() { return { getByShareCode: supabaseGet }; }),
}));
vi.mock('../../core/repositories/LocalStorageRepository', () => ({
  LocalStorageRepository: vi.fn(function LocalStorageRepository() { return { getByShareCode: vi.fn().mockResolvedValue(null) }; }),
}));
vi.mock('../../features/public-view/defaultPublicSource', async () => {
  const { createLegacyPublicSource } = await import('../../features/public-view/legacyPublicSource');
  return { defaultPublicTournamentSource: createLegacyPublicSource() };
});

import { LiveViewScreen } from '../LiveViewScreen';
import { RepositoryProvider } from '../../core/contexts/RepositoryContext';
import { asStored, cupNord } from '../../core/generators/__tests__/finalsMindestpauseKit';

vi.unmock('i18next'); vi.unmock('react-i18next');
await (await import('../../test/realDeI18n')).initRealDeI18n();

describe('@W4-010:teil Zuschauer-Seite', () => {
  it('nennt die Pause zwischen Halbfinale und Spiel um Platz 3 ohne Grund', async () => {
    const tournament = asStored(cupNord({ isPublic: true, shareCode: 'NORD28' }));
    supabaseGet.mockResolvedValue(tournament);
    const { container } = render(
      <RepositoryProvider user={null}>
        <MemoryRouter initialEntries={['/live/NORD28']}>
          <LiveViewScreen shareCode="NORD28" />
        </MemoryRouter>
      </RepositoryProvider>,
    );
    await screen.findAllByRole('heading', { level: 1, name: tournament.title });

    const rows = [...container.querySelectorAll('[data-testid^="rest-pause-row-"]')];
    expect(rows.map((el) => el.textContent)).toEqual(['Pause 11:27–11:39']);
    expect(rows[0].querySelector('[aria-label]')).toBeNull();
    expect(container.textContent).not.toContain('Mindestpause');
  });
});
