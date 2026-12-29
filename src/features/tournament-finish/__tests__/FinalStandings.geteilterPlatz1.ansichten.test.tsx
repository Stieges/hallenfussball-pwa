/**
 * Gespeicherter Endstand mit geteiltem Platz 1 bei mehreren Gruppen ohne Finalrunde (A5-1; @ET-045, @ET-067): Zuschauer-
 * Ansicht und Hallen-Monitor zeigen zweimal Platz 1, dann Platz 3 – ohne neu zu rechnen.
 */
import { describe, expect, it, vi } from 'vitest';
vi.unmock('i18next');
vi.unmock('react-i18next');
import { render, screen, within } from '@testing-library/react';
import { initRealDeI18n } from '../../../test/realDeI18n';
import { computeFinalStandings } from '../../../core/standings/finalStandings';
import { geteilterErster } from '../../../core/standings/finalStandings/__tests__/gruppenOhneFinalrundeKit';

await initRealDeI18n();
const { FinalStandingsView } = await import('../components/FinalStandingsView');
const { FinalStandingsSlide } = await import('../../monitor-display/slides/FinalStandingsSlide');

const turnier = geteilterErster();
const { ranking } = computeFinalStandings(turnier);
const plaetze = (testId: string): Array<string | null> => screen.getAllByTestId(testId).slice(0, 3).map((row) => row.getAttribute('data-place'));

describe('@ET-045 @ET-067 gespeicherter Endstand mit geteiltem Platz 1', () => {
  it('Zuschauer-Ansicht: 1, 1, 3 mit beiden Namen, kein einzelner Sieger', () => {
    render(<FinalStandingsView tournament={turnier} ranking={ranking} provisional={false} variant="public" />);
    expect(plaetze('final-standing-row')).toEqual(['1', '1', '3']);
    const rows = screen.getAllByTestId('final-standing-row');
    expect(within(rows[0]).getByText(/FC Nord|SG Mitte/)).toBeInTheDocument();
    expect(screen.queryByTestId('final-standings-winner')).toBeNull();
  });

  it('Hallen-Monitor: 1, 1, 3', () => {
    render(<FinalStandingsSlide tournament={turnier} end={{ kind: 'final', finishedAt: '2026-11-28T12:00:00Z', ranking, scorers: null }} theme="dark" style={{}} />);
    expect(plaetze('monitor-final-row')).toEqual(['1', '1', '3']);
  });
});
