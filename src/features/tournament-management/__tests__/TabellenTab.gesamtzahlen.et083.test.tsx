/**
 * Reiter „Tabellen“: die Gesamtplatzierung zeigt bei Turnieren mit Finalrunde die Zahlen aus allen Spielen (@ET-083, mit
 * @ET-012/@ET-013), die Zustandszeile sagt „abgeschlossen“ nicht vor dem Abschluss (@ET-084). Regel T2-UI.
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';

vi.mock('../../auth/hooks/useCan', () => ({ useCan: () => false }));
vi.unmock('i18next');
vi.unmock('react-i18next');

import { TabellenTab } from '../TabellenTab';
import { calculateStandingsPerGroup } from '../../../utils/calculations';
import { TableSortProvider } from '../../../hooks/TableSortProvider';
import type { SortPreferenceStore } from '../../../core/standings/tableSortPreference';
import { MemoryRouter } from 'react-router-dom';
import type { Tournament } from '../../../types/tournament';
import { realI18nWrapper, scheduleAndStandings } from './openPlacementTestHelpers';
import { FINALE, gesamtzahlenCup } from './gesamtzahlenKit';

const emptyStore: SortPreferenceStore = { read: () => undefined, write: () => undefined };

async function show(tournament: Tournament, view: 'ranking' | 'groups' = 'ranking', lng: 'de' | 'en' = 'de') {
  const { schedule } = scheduleAndStandings(tournament);
  // wie in der App: Tabellen je Gruppe hintereinander
  const perGroup = calculateStandingsPerGroup(tournament);
  const Wrapper = await realI18nWrapper(lng);
  render(
    <Wrapper>
      <MemoryRouter>
        <TableSortProvider store={emptyStore}>
          <TabellenTab tournament={tournament} schedule={schedule} currentStandings={perGroup} view={view} />
        </TableSortProvider>
      </MemoryRouter>
    </Wrapper>,
  );
}

/** Zeile der Gesamtplatzierung eines Teams als Werte. */
function row(team: string) {
  const found = [...screen.getByRole('table').querySelectorAll('tbody tr')].find((r) => r.querySelectorAll('td')[1]?.textContent === team);
  if (found === undefined) { throw new Error(`keine Zeile für ${team}`); }
  const [platz, , , , sp, s, u, n, tore, diff, pkt] = [...found.querySelectorAll('td')].map((td) => td.textContent ?? '');
  return { platz, sp, s, u, n, tore, diff, pkt };
}
const teams = (): string[] => [...screen.getByRole('table').querySelectorAll('tbody tr')].map((r) => r.querySelectorAll('td')[1]?.textContent ?? '');

describe('@ET-083 Gesamtplatzierung mit Finalrunde: Zahlen aus allen Spielen', () => {
  it('@ET-083 @ET-012 DJK Berg auf Platz 3: 4 Spiele, 6 Punkte, Differenz 0', async () => {
    await show(gesamtzahlenCup());
    expect(row('DJK Berg')).toMatchObject({ platz: '3', sp: '4', s: '2', u: '0', n: '2', pkt: '6', diff: '0' });
  });

  it('@ET-083 @ET-012 SV Süd dahinter: 4 Spiele, 6 Punkte, Differenz −1 (Tore der Verlängerung zählen)', async () => {
    await show(gesamtzahlenCup());
    expect(row('SV Süd')).toMatchObject({ platz: '4', sp: '4', s: '2', u: '0', n: '2', pkt: '6', diff: '−1' });
  });

  it('@ET-083 @ET-013 Halbfinale 1:1, 5:4 im Strafstoßschießen: Unentschieden, Strafstoßtore zählen nicht', async () => {
    await show(gesamtzahlenCup({ hf1: { score: [1, 1], penalty: [5, 4] } }));
    expect(row('DJK Berg')).toMatchObject({ sp: '4', s: '2', u: '1', n: '1', pkt: '7', diff: '+1' });
    expect(row('DJK Berg').tore).toBe('6:5');
  });

  it('@ET-083 Gegenbeispiel: in der Gruppe ausgeschiedene Teams behalten ihre Zahlen (TSV West)', async () => {
    await show(gesamtzahlenCup());
    expect(row('TSV West')).toMatchObject({ sp: '3', s: '1', u: '1', n: '1', pkt: '4', diff: '+1' });
  });

  it('@ET-083 Sortieren nach Spalten nutzt die gezeigten Zahlen (Tordifferenz: Berg 0 vor Süd −1)', async () => {
    await show(gesamtzahlenCup());
    fireEvent.click(screen.getByTestId('sort-head-gesamt-diff'));
    expect(teams().indexOf('DJK Berg')).toBeLessThan(teams().indexOf('SV Süd'));
  });

  it('@ET-083 Gegenbeispiel: die Tabelle der Gruppe zeigt weiter nur die Gruppenspiele', async () => {
    await show(gesamtzahlenCup(), 'groups');
    const berg = screen.getAllByRole('row').find((r) => r.textContent?.includes('DJK Berg'));
    expect(berg).toBeDefined();
    const cells = within(berg!).getAllByRole('cell').map((c) => c.textContent);
    expect(cells).toContain('3');
    expect(cells).not.toContain('4');
  });
});

const ZUSTAND = [
  { lng: 'de' as const, nicht: 'Finalrunde noch nicht gestartet', laeuft: (c: number) => `Finalrunde läuft (${String(c)} von 3 Spielen entschieden)`, alle: 'Alle Spiele der Finalrunde sind entschieden', abgeschlossen: /abgeschlossen/i },
  { lng: 'en' as const, nicht: 'Final round not started yet', laeuft: (c: number) => `Final round in progress (${String(c)} of 3 matches decided)`, alle: 'All final round matches are decided', abgeschlossen: /tournament completed/i },
];

describe.each(ZUSTAND)('@ET-084 Zustandszeile der Finalrunde ($lng)', ({ lng, nicht, laeuft, alle, abgeschlossen }) => {
  it('@ET-084 alle Finalspiele entschieden, nicht abgeschlossen: Zeile nennt die Spiele, nirgends „abgeschlossen“', async () => {
    await show(gesamtzahlenCup({ finale: FINALE }), 'ranking', lng);
    expect(screen.getByTestId('final-round-status')).toHaveTextContent(alle);
    expect(document.body.textContent).not.toMatch(abgeschlossen);
  });

  it('@ET-084 kein Finalspiel entschieden und keines läuft: noch nicht gestartet', async () => {
    await show(gesamtzahlenCup({ hf1: 'offen', hf2: 'offen' }), 'ranking', lng);
    expect(screen.getByTestId('final-round-status')).toHaveTextContent(nicht);
  });

  it('@ET-084 erstes Halbfinale läuft, keines entschieden: läuft (0 von 3)', async () => {
    await show(gesamtzahlenCup({ hf1: 'laeuft', hf2: 'offen' }), 'ranking', lng);
    expect(screen.getByTestId('final-round-status')).toHaveTextContent(laeuft(0));
  });

  it('@ET-084 einige entschieden: läuft (2 von 3)', async () => {
    await show(gesamtzahlenCup(), 'ranking', lng);
    expect(screen.getByTestId('final-round-status')).toHaveTextContent(laeuft(2));
  });
});

describe('@ET-084 Gegenbeispiel', () => {
  it('@ET-084 abgeschlossenes Turnier: gespeicherter Endstand, keine Zustandszeile', async () => {
    await show({ ...gesamtzahlenCup({ finale: FINALE }), lifecycleStatus: 'finished', finishedAt: '2026-11-28T12:10:00.000Z' }, 'ranking');
    expect(screen.queryByTestId('final-round-status')).toBeNull();
    expect(screen.queryByTestId('place-medal')).toBeNull();
  });
});
