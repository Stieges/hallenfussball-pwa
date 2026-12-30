/**
 * @ET-088 in beiden Ansichten des Reiters „Tabellen“ nach dem ersten Halbfinale: Gesamtplatzierung und vorläufiger Endstand
 * zeigen DJK Berg hinter den Teams im Rennen, ohne Medaille 1 oder 2, und für jedes Team dieselben Zahlen. Regel T2-UI.
 */
import { describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';

vi.mock('../../auth/hooks/useCan', () => ({ useCan: () => false }));
vi.unmock('i18next');
vi.unmock('react-i18next');

import { TabellenTab } from '../TabellenTab';
import { calculateStandingsPerGroup } from '../../../utils/calculations';
import { TableSortProvider } from '../../../hooks/TableSortProvider';
import type { SortPreferenceStore } from '../../../core/standings/tableSortPreference';
import { MemoryRouter } from 'react-router-dom';
import { closeGroup, firstSemiPlayed, groupBRunning } from '../../../core/standings/finalStandings/__tests__/imRennenKit';
import { realI18nWrapper, scheduleAndStandings } from './openPlacementTestHelpers';

const emptyStore: SortPreferenceStore = { read: () => undefined, write: () => undefined };
const AUSSER_BERG = ['FC Nord', 'SG Mitte', 'SV Süd'];

async function show(view: 'ranking' | 'final', tournament = firstSemiPlayed()) {
  const { schedule } = scheduleAndStandings(tournament);
  const Wrapper = await realI18nWrapper('de');
  render(
    <Wrapper>
      <MemoryRouter>
        <TableSortProvider store={emptyStore}>
          <TabellenTab tournament={tournament} schedule={schedule} currentStandings={calculateStandingsPerGroup(tournament)} view={view} />
        </TableSortProvider>
      </MemoryRouter>
    </Wrapper>,
  );
}

interface Zahlen { platz: string; sp: string; diff: string; pkt: string }

function gesamtplatzierung(): Map<string, Zahlen & { medaille: string | null }> {
  return new Map([...screen.getByRole('table').querySelectorAll('tbody tr')].map((row) => {
    const cells = [...row.querySelectorAll('td')];
    const text = cells.map((td) => td.textContent ?? '');
    return [text[1], { platz: text[0], sp: text[4], diff: text[9], pkt: text[10], medaille: within(row as HTMLElement).getByTestId('place-medal').getAttribute('data-medal') }];
  }));
}

function endstand(): Array<{ team: string; platz: string; sp: string | null; diff: string | null; pkt: string | null }> {
  return screen.getAllByTestId('final-standing-row').map((row) => {
    // leere Zelle = keine Zahl
    const text = (id: string) => {
      const value = within(row).queryByTestId(id)?.textContent ?? '';
      return value === '' ? null : value;
    };
    return {
      team: within(row).getByTestId('final-standing-team').textContent ?? '',
      platz: row.getAttribute('data-place') ?? '',
      sp: text('final-standing-games'),
      diff: text('final-standing-diff'),
      pkt: text('final-standing-points'),
    };
  });
}

describe('@ET-088 Reiter „Tabellen“ nach dem ersten Halbfinale', () => {
  it('@ET-088 Gesamtplatzierung: DJK Berg hinter Nord, Mitte und Süd, ohne Medaille 1 oder 2', async () => {
    await show('ranking');
    const rows = gesamtplatzierung();
    const berg = rows.get('DJK Berg');
    for (const team of AUSSER_BERG) {
      expect(Number(rows.get(team)?.platz)).toBeLessThan(Number(berg?.platz));
    }
    expect(berg?.platz).toBe('4');
    // die Platzzelle steht in jeder Zeile; die Medaille sagt `data-medal`
    expect(berg?.medaille).toBe('none');
  });

  it('@ET-088 vorläufiger Endstand: DJK Berg hinter Nord, Mitte und Süd', async () => {
    await show('final');
    const rows = endstand();
    const platz = (team: string) => Number(rows.find((r) => r.team === team)?.platz);
    for (const team of AUSSER_BERG) {
      expect(platz(team)).toBeLessThan(platz('DJK Berg'));
    }
    expect(platz('DJK Berg')).toBe(4);
  });

  it('@ET-088 beide Ansichten zeigen für jedes Team dieselben Zahlen', async () => {
    await show('ranking');
    const gesamt = gesamtplatzierung();
    cleanup();
    await show('final');
    const rows = endstand();
    expect(rows).toHaveLength(8);
    for (const row of rows) {
      const other = gesamt.get(row.team);
      expect(other?.platz).toBe(row.platz);
      // Der Endstand zeigt Zahlen oder keine (ausgeschieden in der K.-o.-Runde), nie andere
      if (row.sp !== null) {
        expect({ team: row.team, sp: row.sp, diff: row.diff, pkt: row.pkt }).toEqual({ team: row.team, sp: other?.sp, diff: other?.diff, pkt: other?.pkt });
      }
    }
    expect(rows.filter((r) => r.sp === null).map((r) => r.team)).toEqual(['DJK Berg']);
  });
});

describe('@ET-089 Reiter „Tabellen“, Gruppe A abgeschlossen, Gruppe B spielt noch', () => {
  it('@ET-089 Gesamtplatzierung: TSV West hinter Nord, Süd und allen Teams aus B, ohne Medaille', async () => {
    await show('ranking', closeGroup(groupBRunning(true), 'A'));
    const rows = gesamtplatzierung();
    const west = rows.get('TSV West');
    for (const team of ['FC Nord', 'SV Süd', 'SG Mitte', 'DJK Berg', 'VfB Ufer', 'TuS Tal']) {
      expect(Number(rows.get(team)?.platz)).toBeLessThan(Number(west?.platz));
    }
    expect(west?.medaille).toBe('none');
  });
});
