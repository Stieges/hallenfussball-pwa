/**
 * Einhängestelle Cockpit-Kopf (@TM-110, @FU-132): der ECHTE `ManagementTabKopf` mit echtem `CockpitSlimHeader` zeigt bei offenen Punkten den
 * einen unauffälligen Knopf „Offene Punkte“ im selben Kopf wie die Verbindung; ohne offene Punkte und für Tom (kein Recht) steht nichts im Kopf.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { review } from '../../../core/match/review/__tests__/reviewFixtures';
import type { MatchReview } from '../../../core/match/review/matchReviewTypes';
import { folgenTurnier, hinweis, SPIEL } from '../../folgenhinweise/__tests__/folgenKit';
import { zustand } from '../../folgenhinweise/__tests__/bracketNoticeFake';

const klaeren: { enabled: boolean; reviews: MatchReview[] } = { enabled: true, reviews: [] };
let folgen = zustand([]);
// „Offene Punkte“ fragt seit „Weiterkommen festlegen“ das Recht ab
vi.mock('../../auth/hooks/useCan', () => ({ useCan: () => true }));
vi.mock('../../klaerungsliste/useMatchReviews', () => ({ useMatchReviews: () => ({ ...klaeren, refresh: vi.fn() }) }));
vi.mock('../../folgenhinweise/useFolgenHinweise', () => ({ useFolgenHinweise: () => folgen, FOLGEN_POLL_MS: 15_000 }));
vi.mock('../OffenePunkteAnsicht', () => ({ OffenePunkteAnsicht: () => null }));
vi.mock('../../../components/live-cockpit/frame/ConnectionPill', () => ({ ConnectionPill: () => <span data-testid="verbindung" /> }));
vi.mock('../../hallenton/ui/HallStatusZeile', () => ({ HallStatusZeile: () => null }));
const { ManagementTabKopf } = await import('../../tournament-management/components/ManagementTabKopf');

const zeige = () => render(
  <MemoryRouter>
    <ManagementTabKopf tournament={folgenTurnier()} feld={1} onFeld={vi.fn()} halter={{}} onTastenkuerzel={vi.fn()} />
  </MemoryRouter>,
);
beforeEach(() => { klaeren.enabled = true; klaeren.reviews = []; folgen = zustand([]); });

describe('Cockpit-Kopf: Offene Punkte', () => {
  it('@FU-132 offene Punkte: im Kopf des Cockpits steht der eine Knopf mit dem Zähler (1 Fall + 1 Folge = 2)', () => {
    klaeren.reviews = [review()];
    folgen = zustand([hinweis({ kind: 'started_follow_up', matchId: SPIEL.finale })]);
    zeige();
    const kopf = screen.getByTestId('cockpit-slim-header');
    expect(kopf).toContainElement(screen.getByTestId('offene-punkte-knopf-cockpit'));
    expect(screen.getByTestId('offene-punkte-zaehler')).toHaveTextContent('2');
    expect(screen.getAllByRole('button').filter((b) => b.getAttribute('data-testid')?.includes('offene-punkte'))).toHaveLength(1);
  });

  it('@FU-132 Gegenbeispiel: ohne offene Punkte steht im Kopf kein Knopf', () => {
    zeige();
    expect(screen.queryByTestId('offene-punkte-knopf-cockpit')).toBeNull();
  });

  it('@TM-ERG-1 Gegenbeispiel Tom: ohne Recht steht im Kopf nichts', () => {
    klaeren.enabled = false;
    klaeren.reviews = [review()];
    folgen = zustand([hinweis({ kind: 'started_follow_up', matchId: SPIEL.finale })], { enabled: false });
    zeige();
    expect(screen.queryByTestId('offene-punkte-knopf-cockpit')).toBeNull();
  });
});
