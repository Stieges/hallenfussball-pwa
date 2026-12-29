/**
 * Mehrere Gruppen ohne Finalrunde im Reiter „Tabellen“ (A5-1): die Gesamtplatzierung zeigt dieselben Plätze wie der
 * Endstand (@ET-061, @ET-067), die Erklärung nennt zuerst den Platz in der Gruppe (@ET-078, Gegenbeispiel @ET-069).
 */
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';

vi.mock('../../auth/hooks/useCan', () => ({ useCan: () => false }));
vi.unmock('i18next');
vi.unmock('react-i18next');

import { TabellenTab } from '../TabellenTab';
import { realI18nWrapper, scheduleAndStandings } from './openPlacementTestHelpers';
import { computeFinalStandings } from '../../../core/standings/finalStandings';
import { abgeschlossen, DREIER, freieGruppen, geteilterErster, VIERER, west } from '../../../core/standings/finalStandings/__tests__/gruppenOhneFinalrundeKit';
import type { Tournament } from '../../../types/tournament';

async function show(tournament: Tournament, lng: 'de' | 'en' = 'de') {
  const { schedule, standings } = scheduleAndStandings(tournament);
  const Wrapper = await realI18nWrapper(lng);
  render(<Wrapper><TabellenTab tournament={tournament} schedule={schedule} currentStandings={standings} view="ranking" /></Wrapper>);
}

/** Platz und Teamname je Zeile der Gesamtplatzierung. */
const zeilen = (): string[] => screen.getAllByRole('row').slice(1)
  .map((row) => within(row).getAllByRole('cell').slice(0, 2).map((cell) => cell.textContent).join(' '));
const erwartet = (t: Tournament): string[] => computeFinalStandings(t).ranking.map((row) => `${String(row.place)} ${row.teamName}`);

/** 5 und 4 Teams: A1 hat 12 Punkte aus 4 Spielen, B1 9 aus 3 – beide je Spiel gleich. */
const FUENF = '1-2 2:0; 1-3 2:0; 1-4 2:0; 1-5 2:0; 2-3 1:0; 2-4 1:0; 2-5 1:0; 3-4 1:0; 3-5 1:0; 4-5 1:0';
const fuenfUndVierOhneFinale = () => abgeschlossen(freieGruppen([{ group: 'A', size: 5, results: FUENF }, { group: 'B', size: 4, results: VIERER }]));
const dreiGruppen = () => abgeschlossen(freieGruppen([
  { group: 'A', size: 4, results: VIERER }, { group: 'B', size: 4, results: VIERER }, { group: 'C', size: 3, results: DREIER },
]));

describe('@ET-061 Gesamtplatzierung = Endstand bei mehreren Gruppen ohne Finalrunde', () => {
  it.each([
    ['@ET-061 Hallencup West', () => abgeschlossen(west())],
    ['@ET-067 zwei gleiche Erste', geteilterErster],
    ['@ET-067 2 Gruppen mit 5 und 4 Teams', fuenfUndVierOhneFinale],
    ['@ET-067 3 Gruppen (4, 4, 3)', dreiGruppen],
  ])('%s: gleiche Plätze und Teams', async (_name, build) => {
    const t = build();
    await show(t);
    expect(zeilen()).toEqual(erwartet(t));
  });

  it('@ET-067 die geteilten Plätze stehen in der Liste als 1, 1, 3', async () => {
    await show(geteilterErster());
    expect(zeilen().slice(0, 3).map((z) => z.split(' ')[0])).toEqual(['1', '1', '3']);
  });
});

const FAELLE = [
  { lng: 'de' as const, satz: 'Zuerst zählt der Platz in der Gruppe. Bei gleichem Gruppenplatz zählen die Werte je Spiel:', kriterien: ['1. Punkte', '2. Tordifferenz', '3. Erzielte Tore'] },
  { lng: 'en' as const, satz: 'The place in the group counts first. For the same group place, values per match count:', kriterien: ['1. Points', '2. Goal Difference', '3. Goals Scored'] },
];

describe('@ET-078 Ohne Finalrunde nennt die Erklärung zuerst den Platz in der Gruppe', () => {
  it.each(FAELLE)('@ET-078 ($lng): Satz und Werte je Spiel, ohne Finalspiele und ohne direkten Vergleich', async ({ lng, satz, kriterien }) => {
    await show(abgeschlossen(west()), lng);
    const box = screen.getByTestId('placement-logic');
    expect(within(box).getByText(satz)).toBeInTheDocument();
    expect(within(box).getAllByTestId('placement-criterion').map((el) => el.textContent?.replace('→', '').trim())).toEqual(kriterien);
    expect(box.textContent).not.toMatch(/Finalspiel|Final round|Direkter Vergleich|Head-to-Head/);
  });

  it.each(FAELLE)('@ET-078 Gegenbeispiel ($lng): nur eine Gruppe → eingestellte Reihenfolge ohne den Satz', async ({ lng, satz }) => {
    await show(abgeschlossen(freieGruppen([{ group: 'A', size: 4, results: VIERER }])), lng);
    expect(within(screen.getByTestId('placement-logic')).queryByText(satz)).toBeNull();
  });
});
