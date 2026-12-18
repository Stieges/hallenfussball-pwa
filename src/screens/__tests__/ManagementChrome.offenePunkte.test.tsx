/**
 * B-50 Review MF, seit 18.12. @TM-110: Der Knopf „Offene Punkte“ steht im ECHTEN Kopf der Turnierverwaltung (ManagementHeader), ohne Attrappe
 * des Einstiegs – nur Rechte, Netz, Engine-Kontext und die Server-Abfragen sind ersetzt. @FU-038 (Olli sieht den offenen
 * Eintrag mit Zähler); Gegenbeispiel: Helfer Tom sieht keinen Knopf. Am Handy steht der Knopf in einer eigenen Zeile.
 */
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { Tournament } from '../../types/tournament';
import { review } from '../../core/match/review/__tests__/reviewFixtures';

const rolle = { leitung: true };
vi.mock('../../features/auth/hooks/useCan', () => ({ useCan: () => rolle.leitung }));
vi.mock('../../hooks/useOnlineStatus', () => ({ useOnlineStatus: () => ({ isOnline: true }) }));
vi.mock('../../features/match-engine/useMatchEngineContext', () => ({ useMatchEngineContextOptional: () => ({ accountId: 'olli' }) }));
vi.mock('../../core/repositories/matchReviewsRpc', () => ({ readMatchReviews: () => Promise.resolve({ ok: true, reviews: [review()] }) }));
vi.mock('../../core/repositories/bracketNoticesCloud', () => ({ readBracketNotices: () => Promise.resolve([]) }));
vi.mock('../../lib/supabase', () => ({ supabase: {} }));
vi.mock('../../components/layout/AuthSection', () => ({ AuthSection: () => null }));
vi.mock('../../features/tournament-management/components/EngineOutboxHeaderStatus', () => ({ EngineOutboxHeaderStatus: () => null }));
const { ManagementHeader } = await import('../ManagementChrome');

const tournament = { id: 'live-cup', title: 'Live-Cup', ageClass: 'E', date: '2026-11-28', teams: [], matches: [] } as unknown as Tournament;
const kopf = (isMobile = false) => render(
  <MemoryRouter>
    <ManagementHeader tournament={tournament} isMobile={isMobile} activeTab="schedule" isSettingsDirty={false} onTabChange={vi.fn()}
      onNavigateToLogin={vi.fn()} onNavigateToRegister={vi.fn()} onNavigateToProfile={vi.fn()} />
  </MemoryRouter>,
);

describe('Kopf der Turnierverwaltung: Einstieg „Offene Punkte“', () => {
  it('@FU-038 @TM-110 Olli (Turnierleitung) sieht im Kopf „Offene Punkte“ mit Zähler 1', async () => {
    rolle.leitung = true;
    kopf();
    expect(await screen.findByTestId('offene-punkte-zaehler')).toHaveTextContent('1');
    expect(screen.getByTestId('offene-punkte-knopf')).toContainElement(screen.getByTestId('offene-punkte-zaehler'));
    expect(screen.getAllByRole('button', { name: /Offene Punkte|offenePunkte/ })).toHaveLength(1); // im echten Kopf genau ein Knopf, nicht zwei (der Test-Übersetzer gibt hier Schlüssel aus)
  });

  it('@TM-110 am Handy ist es derselbe Knopf, mit Beschriftung und Zähler', async () => {
    rolle.leitung = true;
    kopf(true);
    expect(await screen.findByTestId('offene-punkte-zaehler')).toHaveTextContent('1');
    expect(screen.getByTestId('offene-punkte-knopf')).toContainElement(screen.getByTestId('offene-punkte-zaehler'));
    expect(screen.getAllByRole('button', { name: /Offene Punkte|offenePunkte/ })).toHaveLength(1); // im echten Kopf genau ein Knopf, nicht zwei (der Test-Übersetzer gibt hier Schlüssel aus)
  });

  it('Gegenbeispiel: Helfer Tom sieht keinen Knopf', async () => {
    rolle.leitung = false;
    kopf();
    await new Promise((resolve) => { setTimeout(resolve, 20); });
    expect(screen.queryByTestId('offene-punkte-knopf')).toBeNull();
  });
});
