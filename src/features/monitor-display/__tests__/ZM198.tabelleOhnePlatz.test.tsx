/**
 * @ZM-198 Vor dem ersten beendeten Spiel steht in der Tabelle der Monitor-Folie „Alle Tabellen / Finalrunde“ kein Platz: bei allen Teams
 * „–“ statt „1“, Reihenfolge der Teilnehmerliste, alle Zahlen 0; ab dem ersten beendeten Spiel stehen die Plätze nach der Wertung da.
 * Turnier „Nikolaus-Turnier“: Jeder gegen jeden, 6 Teams (Testkit der Listen-Folien).
 */
import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { AllStandingsSlide } from '../slides/AllStandingsSlide';
import { StandingsSlide } from '../slides/StandingsSlide';
import { buildMonitorView } from '../monitorView';
import { monitorTeamName } from '../../../core/models/teamNameAbbrev';
import { listenTurnier } from './listFolienKit';
import { slide } from './monitorFixture';
import type { Tournament } from '../../../types/tournament';
import { initRealDeI18n } from '../../../test/realDeI18n';
import { league } from '../../../core/standings/__tests__/fixtures';

await initRealDeI18n();

const zeigen = (t: Tournament) => render(<AllStandingsSlide tournament={t} view={buildMonitorView(t)} theme="dark" style={{}} page={0} />);
const plaetze = () => screen.getAllByTestId('standings-row').map((r) => r.firstElementChild?.textContent);

describe('@ZM-198 Tabelle ohne Platz vor dem ersten beendeten Spiel', () => {
  it('kein Spiel beendet: bei allen 6 Teams „–“, Teilnehmerliste als Reihenfolge, alle Zahlen 0', () => {
    const t = listenTurnier({ beendet: 0 });
    zeigen(t);
    expect(plaetze()).toEqual(['–', '–', '–', '–', '–', '–']);
    const namen = screen.getAllByTestId('standings-row').map((r) => r.querySelector('[data-teamname]')?.textContent);
    expect(namen).toEqual(t.teams.map((team) => monitorTeamName(team.name)));
    for (const row of screen.getAllByTestId('standings-row')) {
      expect(within(row).getByTestId('standings-won')).toHaveTextContent('0');
      expect(within(row).getByTestId('standings-goalDiff')).toHaveTextContent(/^0$/);
    }
    expect(screen.queryByText('1')).toBeNull();
  });

  it('das erste Spiel ist beendet: die Plätze stehen da (nach der Wertung, kein „–“)', () => {
    zeigen(listenTurnier({ beendet: 1 }));
    expect(plaetze().every((p) => p !== '–' && /^\d$/.test(p ?? ''))).toBe(true);
    expect(plaetze()[0]).toBe('1');
  });

  it('dasselbe gilt für die Einzelfolie „Tabelle“ (gleicher Baustein)', () => {
    const t = listenTurnier({ beendet: 0 });
    render(<StandingsSlide slide={slide('standings', {})} tournament={t} theme="dark" style={{}} />);
    expect(plaetze()).toEqual(['–', '–', '–', '–', '–', '–']);
  });
});

/**
 * „Sobald das erste Spiel beendet ist, stehen die Plätze nach der Wertung da“: Punkte 3/1/1/0/0/0 nach zwei beendeten Spielen, gleiche
 * Wertung = gleiche Platzziffer (Befund C-MONITOR-TABELLE-ALLE-PLATZ-1: nicht alle „1“). Wertung: Punkte, direkter Vergleich,
 * Tordifferenz, Tore (FC Nord 2:0 SV Süd, SG Mitte 1:1 TSV West, SC Ost und DJK Berg ohne Spiel).
 */
describe('@ZM-198 nach den ersten beendeten Spielen stehen die Plätze nach der Wertung da', () => {
  const paarungen = ['N–S', 'N–M', 'N–W', 'N–O', 'N–B', 'S–M', 'S–W', 'S–O', 'S–B', 'M–W', 'M–O', 'M–B', 'W–O', 'W–B', 'O–B'];
  const turnier = (beendet: Record<string, string>): Tournament => league(
    'NSMWOB',
    paarungen.map((p) => `${p} ${beendet[p] ?? '0:0'}`).join('; '),
    { open: paarungen.filter((p) => !(p in beendet)) },
  ).tournament;
  const folien = [
    ['Alle Tabellen / Finalrunde', (t: Tournament) => zeigen(t)],
    ['Tabelle', (t: Tournament) => render(<StandingsSlide slide={slide('standings', {})} tournament={t} theme="dark" style={{}} />)],
  ] as const;

  const namen = () => screen.getAllByTestId('standings-row').map((r) => r.querySelector('[data-teamname]')?.textContent);

  for (const [folie, anzeigen] of folien) {
    it(`Folie „${folie}“, ein Spiel beendet: 1, dann vier gleiche Teams auf 2, der Verlierer auf 6`, () => {
      anzeigen(turnier({ 'N–S': '2:0' }));
      expect(plaetze()).toEqual(['1', '2', '2', '2', '2', '6']);
      expect(namen()).toEqual(['FC Nord', 'SG Mitte', 'TSV West', 'SC Ost', 'DJK Berg', 'SV Süd']);
    });

    it(`Folie „${folie}“, zwei Spiele beendet (3/1/1/0/0/0 Punkte): 1, 2, 2, 4, 4, 6`, () => {
      anzeigen(turnier({ 'N–S': '2:0', 'M–W': '1:1' }));
      expect(plaetze()).toEqual(['1', '2', '2', '4', '4', '6']);
      expect(namen()).toEqual(['FC Nord', 'SG Mitte', 'TSV West', 'SC Ost', 'DJK Berg', 'SV Süd']);
    });
  }
});
