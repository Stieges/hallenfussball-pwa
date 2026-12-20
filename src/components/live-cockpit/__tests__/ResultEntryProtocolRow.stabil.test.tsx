/**
 * @FU-080 / C-PROTOKOLL-ZEILE-NEU-EINGEHAENGT (hf-153): Die Zeile „Ergebnis eingetragen“ bleibt dasselbe DOM-Element,
 * wenn das Turnier nachgeladen wird (tournamentId null → bekannt). Sonst wird sie ab- und neu aufgebaut und eine Messung
 * (Playwright boundingBox) trifft ins Leere.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, screen } from '@testing-library/react';

vi.unmock('i18next');
vi.unmock('react-i18next');
const auth = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock('../../../features/auth/hooks/useAuth', () => ({
  useAuth: () => ({ isAuthenticated: true, user: { id: 'olli', name: 'Olli' } }),
}));
vi.mock('../../../features/auth/hooks/useMyTournamentRole', () => ({
  useMyTournamentRole: () => ({ role: 'owner', isLoading: false }),
}));
vi.mock('../../../core/repositories/eventAuthorNamesRpc', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../core/repositories/eventAuthorNamesRpc')>()),
  readEventAuthorNames: auth.read,
}));

import { initRealDeI18n } from '../../../test/realDeI18n';
import { resetEventAuthorsCache } from '../../../features/match-engine/useEventAuthors';
import { ResultEntryProtocolRows } from '../components/ResultEntryProtocolRow';

await initRealDeI18n();

describe('Protokoll-Zeile bleibt beim Nachladen des Turniers stehen (@FU-080, hf-153)', () => {
  beforeEach(() => {
    auth.read.mockReset();
    auth.read.mockResolvedValue(new Map([['e1', { name: 'Olli', role: 'owner' }]]));
    resetEventAuthorsCache();
  });

  it.each(['sidebar', 'sheet'] as const)('%s: gleiche DOM-Zeile vor und nach dem Laden der tournamentId', async (variant) => {
    const ids = ['e1'];
    const { rerender } = render(<ResultEntryProtocolRows tournamentId={null} matchId="m1" ids={ids} variant={variant} />);
    const before = screen.getByTestId('protocol-result-entry');
    expect(before.textContent).toContain('Ergebnis eingetragen');

    await act(async () => {
      rerender(<ResultEntryProtocolRows tournamentId="T" matchId="m1" ids={ids} variant={variant} />);
    });

    expect(screen.getByTestId('protocol-result-entry')).toBe(before);
    expect(before.isConnected).toBe(true);
    // Endzustand an derselben Zeile (@FU-080): der Name kommt in den bestehenden Knoten.
    expect(before.textContent).toContain('Ergebnis eingetragen von Olli');
  });
});
