/**
 * B1.5 PR 2a, Nachbesserung – die Erklärung über der Gesamtplatzierung nennt die Regel, nach der die Liste geordnet ist
 * (Record Endstand und Torschützen, @ET-069). `:teil`: Turnier mit Finalrunde und Jeder gegen jeden, in DE und EN.
 */
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';

vi.mock('../../auth/hooks/useCan', () => ({ useCan: () => false }));
vi.unmock('i18next');
vi.unmock('react-i18next');

import { TabellenTab } from '../TabellenTab';
import { fuenfUndVier } from './fuenfUndVierKit';
import { realI18nWrapper, scheduleAndStandings } from './openPlacementTestHelpers';
import { BFV_ORDER, league } from '../../../core/standings/__tests__/fixtures';
import { createMockTournament } from '../../../test/factories';
import type { Tournament } from '../../../types/tournament';

async function show(tournament: Tournament, lng: 'de' | 'en') {
  const { schedule, standings } = scheduleAndStandings(tournament);
  const Wrapper = await realI18nWrapper(lng);
  render(<Wrapper><TabellenTab tournament={tournament} schedule={schedule} currentStandings={standings} view="ranking" /></Wrapper>);
}

const box = () => screen.getByTestId('placement-logic');
const criteria = (): string[] => within(box()).getAllByTestId('placement-criterion').map((el) => el.textContent?.replace('→', '').trim() ?? '');

function jederGegenJeden(): Tournament {
  const { teams, matches } = league('KRM', 'K–R 2:1; K–M 1:0; R–M 1:0');
  return createMockTournament({ teams, matches, placementLogic: BFV_ORDER, groupSystem: 'roundRobin' });
}

const FAELLE = [
  {
    lng: 'de' as const,
    satz: 'Finalspiele entscheiden zuerst, sonst der Platz in der Gruppe. Bei Gleichstand zählen die Werte je Spiel:',
    finale: ['1. Punkte', '2. Tordifferenz', '3. Erzielte Tore'],
    alle: ['1. Punkte', '2. Direkter Vergleich', '3. Tordifferenz', '4. Erzielte Tore'],
  },
  {
    lng: 'en' as const,
    satz: 'Final round matches decide first, otherwise the place in the group. If teams are level, values per match count:',
    finale: ['1. Points', '2. Goal Difference', '3. Goals Scored'],
    alle: ['1. Points', '2. Head-to-Head', '3. Goal Difference', '4. Goals Scored'],
  },
];

describe('@ET-069:teil Erklärung über der Gesamtplatzierung', () => {
  it.each(FAELLE)('@ET-069:teil mit Finalrunde ($lng): Satz zu Finalspielen, Gruppenplatz und Werten je Spiel, ohne direkten Vergleich', async ({ lng, satz, finale }) => {
    await show(fuenfUndVier(), lng);

    expect(within(box()).getByText(satz)).toBeInTheDocument();
    expect(criteria()).toEqual(finale);
    // die Reihenfolge, die der Satz erklärt: 9 Punkte aus 3 Spielen vor 10 aus 4
    expect(screen.getAllByRole('row')[1].textContent).toContain('TSV Waging 2');
  });

  it.each(FAELLE)('@ET-069:teil Jeder gegen jeden ($lng): eingestellte Wertungsreihenfolge ohne Zusatzsatz', async ({ lng, satz, alle }) => {
    await show(jederGegenJeden(), lng);

    expect(within(box()).queryByText(satz)).toBeNull();
    expect(criteria()).toEqual(alle);
  });
});
