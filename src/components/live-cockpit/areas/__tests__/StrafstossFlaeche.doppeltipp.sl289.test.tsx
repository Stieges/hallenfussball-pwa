/**
 * @SL-289 (Befund C-STRAFSTOSS-DOPPELTIPP): ein Doppeltipp im Strafstoßschießen zählt nur einen Schuss.
 * Die Engine ist hier eine schnelle Gegenstelle (nimmt den Schuss sofort an): die Sperre „Schuss unterwegs“ greift dann nicht mehr,
 * es zählt allein die 1-s-Sperre (Muster @SL-108). Der Abstand der Tipps ist fest (Fake-Timer), nicht vom Rechner abhängig.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { useState, type ReactElement } from 'react';
import { render, screen, fireEvent, act, within } from '@testing-library/react';

vi.unmock('i18next');
vi.unmock('react-i18next');

import { initRealDeI18n } from '../../../../test/realDeI18n';
import { StrafstossFlaeche } from '../StrafstossFlaeche';
import { DOPPELTIPP_SPERRE_MS } from '../../model/doppeltippSperre';
import type { PhaseShootout } from '../../../../core/match/client/phaseView';

await initRealDeI18n();

const match = { homeTeam: { id: 'h', name: 'FC Nord' }, awayTeam: { id: 'a', name: 'SC Ost' } } as never;

function Harness({ onShot }: { onShot: (team: 'home' | 'away', scored: boolean) => void }): ReactElement {
  const [entries, setEntries] = useState<PhaseShootout['entries']>([]);
  const shootout: PhaseShootout = {
    kicks: {}, goals: { h: entries.filter((e) => e.teamId === 'h' && e.scored).length, a: entries.filter((e) => e.teamId === 'a' && e.scored).length },
    results: { h: entries.filter((e) => e.teamId === 'h').map((e) => e.scored), a: entries.filter((e) => e.teamId === 'a').map((e) => e.scored) },
    entries, shooters: 5, winner: null, nextTeam: entries.length % 2 === 0 ? 'h' : 'a',
  };
  const schuss = (team: 'home' | 'away', scored: boolean): Promise<string> => {
    onShot(team, scored);
    const id = `e${entries.length + 1}`;
    setEntries((alt) => [...alt, { id, teamId: team === 'home' ? 'h' : 'a', scored }]);
    return Promise.resolve(id);
  };
  return <StrafstossFlaeche match={match} shootout={shootout} kannSteuern onShot={schuss} onFinish={vi.fn()} />;
}

const dialog = () => screen.getByTestId('penalty-shootout-dialog');
const tippe = async (testId: string, nachMs: number): Promise<void> => {
  await act(async () => { await vi.advanceTimersByTimeAsync(nachMs); });
  await act(async () => { fireEvent.click(within(dialog()).getByTestId(testId)); });
};

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe('@SL-289 Doppeltipp im Strafstoßschießen', () => {
  it('Treffer, 150 ms später noch einmal Treffer → genau ein Schuss, Treffer für FC Nord, SC Ost am Schuss', async () => {
    const onShot = vi.fn();
    render(<Harness onShot={onShot} />);
    await tippe('penalty-shot-scored', 0);
    await tippe('penalty-shot-scored', 150);
    expect(onShot).toHaveBeenCalledTimes(1);
    expect(onShot).toHaveBeenCalledWith('home', true);
    expect(within(dialog()).getByTestId('penalty-score-home')).toHaveTextContent('1');
    expect(within(dialog()).getByTestId('penalty-score-away')).toHaveTextContent('0');
    expect(within(dialog()).getByTestId('penalty-prompt')).toHaveTextContent('SC Ost');
  });

  it('Treffer, 150 ms später „Fehlschuss“ → ebenfalls nur ein Schuss', async () => {
    const onShot = vi.fn();
    render(<Harness onShot={onShot} />);
    await tippe('penalty-shot-scored', 0);
    await tippe('penalty-shot-missed', 150);
    expect(onShot).toHaveBeenCalledTimes(1);
    expect(onShot).toHaveBeenCalledWith('home', true);
    expect(within(dialog()).getByTestId('penalty-score-home')).toHaveTextContent('1');
    expect(within(dialog()).getByTestId('penalty-score-away')).toHaveTextContent('0');
    expect(within(dialog()).getByTestId('penalty-prompt')).toHaveTextContent('SC Ost');
  });

  it('Gegenbeispiel: ein Tipp nach mehr als einer Sekunde zählt als neuer Schuss (SC Ost)', async () => {
    const onShot = vi.fn();
    render(<Harness onShot={onShot} />);
    await tippe('penalty-shot-scored', 0);
    await tippe('penalty-shot-missed', DOPPELTIPP_SPERRE_MS + 1);
    expect(onShot).toHaveBeenCalledTimes(2);
    expect(onShot).toHaveBeenLastCalledWith('away', false);
  });
});
