/**
 * Reiter „Tabellen“ am Handy: die Zahl der Spiele steht beim Team, ohne die Zeile zu öffnen (@ET-085). Regel T2-UI.
 */
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.mock('../../auth/hooks/useCan', () => ({ useCan: () => false }));
vi.mock('../../../hooks/useIsMobile', () => ({ useIsMobile: () => true }));
vi.unmock('i18next');
vi.unmock('react-i18next');

import { TabellenTab } from '../TabellenTab';
import { calculateStandingsPerGroup } from '../../../utils/calculations';
import type { Tournament } from '../../../types/tournament';
import { fuenfUndVier } from './fuenfUndVierKit';
import { gesamtzahlenCup } from './gesamtzahlenKit';
import { realI18nWrapper, scheduleAndStandings, tournamentGroupOnly } from './openPlacementTestHelpers';

async function show(tournament: Tournament, lng: 'de' | 'en') {
  const { schedule } = scheduleAndStandings(tournament);
  const Wrapper = await realI18nWrapper(lng);
  render(<Wrapper><TabellenTab tournament={tournament} schedule={schedule} currentStandings={calculateStandingsPerGroup(tournament)} view="ranking" /></Wrapper>);
}

/** Text der Teamzelle (Name und kleine Zeile) der Zeile, die mit dem Teamnamen beginnt. */
function teamCell(team: string): string {
  const cell = [...screen.getByRole('table').querySelectorAll('tbody tr td:nth-child(2)')].find((td) => td.textContent?.startsWith(team));
  return cell?.textContent?.slice(team.length) ?? '';
}
const allCells = (): string[] => [...screen.getByRole('table').querySelectorAll('tbody tr td:nth-child(2)')].map((td) => td.textContent ?? '');

describe('@ET-085 Zahl der Spiele beim Team (Handy)', () => {
  it.each([
    { lng: 'de' as const, west: 'A · 3 Spiele', berg: 'Verlierer Halbfinale · 4 Spiele' },
    { lng: 'en' as const, west: 'A · 3 matches', berg: 'Loser semi-final · 4 matches' },
  ])('@ET-085 ($lng) Gruppe und Kennzeichen, je mit der Zahl der Spiele', async ({ lng, west, berg }) => {
    await show(gesamtzahlenCup(), lng);
    expect(teamCell('TSV West')).toBe(west);
    expect(teamCell('DJK Berg')).toBe(berg);
  });

  it('@ET-085 Gruppe A mit 5, Gruppe B mit 4 Teams: unter jedem Team die Zahl seiner Spiele', async () => {
    await show(fuenfUndVier(), 'de');
    expect(allCells()).toHaveLength(9);
    expect(allCells().filter((c) => c.endsWith('A · 4 Spiele'))).toHaveLength(5);
    expect(allCells().filter((c) => c.endsWith('B · 3 Spiele'))).toHaveLength(4);
  });

  it('@ET-085 Einzahl: ein Spiel heißt „1 Spiel“', async () => {
    const tournament = tournamentGroupOnly();
    const first = tournament.matches.find((m) => m.scoreA !== undefined);
    await show({ ...tournament, matches: first === undefined ? [] : [first] }, 'de');
    expect(allCells().filter((c) => c.endsWith('1 Spiel'))).toHaveLength(2);
  });
});
