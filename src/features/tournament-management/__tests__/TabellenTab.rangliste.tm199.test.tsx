/**
 * B1.5 PR 2a – der Reiter „Rangliste“ ordnet die Plätze wie der „Endstand“ (Record Turniermodi, @TM-199).
 * `:teil`, weil der Abschluss des Turniers selbst hier nicht läuft (die Rechnung ist dieselbe).
 */
import { describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';

vi.mock('../../../core/generators/finalsSwitches', () => ({
  FINALS_NEW_TEMPLATES_ENABLED: true, FINALS_ALLOCATION_ENABLED: false, FINALS_ROUND_OF_16_ENABLED: false,
}));
vi.mock('../../auth/hooks/useCan', () => ({ useCan: () => false }));
vi.unmock('i18next');
vi.unmock('react-i18next');

import { TabellenTab } from '../TabellenTab';
import { fourGroupCup } from '../../../core/standings/finalStandings/__tests__/tm199Kit';
import { fuenfUndVier } from './fuenfUndVierKit';
import { realI18nWrapper, scheduleAndStandings } from './openPlacementTestHelpers';
import type { Tournament } from '../../../types/tournament';

async function show(tournament: Tournament, view: 'ranking' | 'final') {
  const { schedule, standings } = scheduleAndStandings(tournament);
  const Wrapper = await realI18nWrapper('de');
  render(<Wrapper><TabellenTab tournament={tournament} schedule={schedule} currentStandings={standings} view={view} /></Wrapper>);
}

/** Zeilen der Rangliste als [Platz, Team, „Entschieden durch“]. */
const rankingRows = (): string[][] => screen.getByRole('table').querySelectorAll('tbody tr').length === 0 ? [] :
  [...screen.getByRole('table').querySelectorAll('tbody tr')].map((row) => [...row.querySelectorAll('td')].slice(0, 3).map((td) => td.textContent ?? ''));
const finalRows = (): string[][] => screen.getAllByTestId('final-standing-row')
  .map((row) => [row.getAttribute('data-place') ?? '', within(row).getByTestId('final-standing-team').textContent ?? '']);
const medals = (): string[] => screen.getAllByTestId('place-medal').map((el) => el.getAttribute('data-medal') ?? '');

describe('@TM-199:teil Rangliste und Endstand zeigen dieselben Plätze', () => {
  it('@TM-199:teil Plätze 1–16 gleich, Plätze 5–8 „Verlierer Viertelfinale“', async () => {
    const tournament = fourGroupCup();
    await show(tournament, 'ranking');
    const ranking = rankingRows();
    cleanup();
    await show(tournament, 'final');

    expect(ranking.map(([place, team]) => [place, team])).toEqual(finalRows());
    expect(ranking).toHaveLength(16);
    expect(ranking.filter(([, , by]) => by === 'Verlierer Viertelfinale').map(([place]) => place)).toEqual(['5', '6', '7', '8']);
  });

  it('@TM-199:teil offenes Spiel um Platz 3: beide „3–4“', async () => {
    const full = fourGroupCup();
    const matches = full.matches.map((m) => m.finalType === 'thirdPlace'
      ? { ...m, matchStatus: 'scheduled' as const, scoreA: undefined, scoreB: undefined, decidedBy: undefined } : m);
    await show({ ...full, matches }, 'ranking');

    expect(rankingRows().filter(([place]) => place === '3–4').map(([, , by]) => by)).toEqual(['Spiel um Platz 3 – offen', 'Spiel um Platz 3 – offen']);
  });

  it('geteilter Platz 3 (zwei Halbfinal-Verlierer mit gleichen Werten, kein Spiel um Platz 3): zweimal Bronze', async () => {
    const full = fourGroupCup();
    const finals = full.matches.filter((m) => m.isFinal === true && m.finalType !== 'thirdPlace');
    // Alle Spiele 0:0 bis auf die Sieger der K.-o.-Runden: beide Halbfinal-Verlierer haben dieselben Werte je Spiel
    const matches = full.matches.filter((m) => m.finalType !== 'thirdPlace').map((m) => m.isFinal === true
      ? { ...m, scoreA: 0, scoreB: 0, penaltyScoreA: 4, penaltyScoreB: 3, decidedBy: 'penalty' as const }
      : { ...m, scoreA: 0, scoreB: 0 });
    expect(finals).not.toHaveLength(0);
    await show({ ...full, matches }, 'ranking');

    expect(rankingRows().filter(([place]) => place === '3').map(([, , by]) => by)).toEqual(['Verlierer Halbfinale', 'Verlierer Halbfinale']);
    expect(medals().filter((m) => m === 'bronze')).toHaveLength(2);
  });

  it('während der Gruppenphase: gleiche Reihenfolge wie im Endstand', async () => {
    const full = fourGroupCup();
    const matches = full.matches.filter((m) => m.isFinal !== true);
    const tournament = { ...full, matches };
    await show(tournament, 'ranking');
    const ranking = rankingRows().map(([place, team]) => [place, team]);
    cleanup();
    await show(tournament, 'final');

    expect(ranking).toEqual(finalRows());
  });

  it('während der Gruppenphase mit 5 und 4 Teams: gleiche Reihenfolge wie im Endstand', async () => {
    const tournament = fuenfUndVier();
    await show(tournament, 'ranking');
    const ranking = rankingRows().map(([place, team]) => [place, team]);
    cleanup();
    await show(tournament, 'final');

    expect(ranking).toHaveLength(9);
    expect(ranking).toEqual(finalRows());
  });
});
