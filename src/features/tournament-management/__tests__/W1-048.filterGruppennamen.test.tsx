/**
 * @W1-048 Gruppenfilter der Turnierverwaltung: Auswahlliste (Rechner), Filterblatt und Filtermarke (Handy) nennen die
 * eigenen Gruppennamen; Filterwert und Adresse bleiben die Gruppen-Kennung.
 * Echte Filterleiste + echter Hook + echte Filteroptionen und Filterfunktion; nur die Liste ist ein Platzhalter.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import type { Match, Team, Tournament, TournamentGroup } from '../../../types/tournament';
import { getFilterOptions, useScheduleFilters } from '../hooks/useScheduleFilters';
import { ScheduleFilterBar } from '../components/schedule-filter/ScheduleFilterBar';
import { initRealGlobalI18n } from '../../../test/realI18n';

vi.unmock('i18next');
vi.unmock('react-i18next');
const { mobile } = vi.hoisted(() => ({ mobile: { value: false } }));
vi.mock('../../../hooks/useIsMobile', () => ({ useIsMobile: () => mobile.value }));
await initRealGlobalI18n('de');

const BEIDE: TournamentGroup[] = [{ id: 'A', customName: 'Gruppe Nord' }, { id: 'B', customName: 'Gruppe Süd' }];
const NUR_B: TournamentGroup[] = [{ id: 'A' }, { id: 'B', customName: 'Gruppe Süd' }];

const m = (id: string, group: string, field: number): Match =>
  ({ id, group, field, phase: 'groupStage', matchStatus: 'scheduled' }) as unknown as Match;
const MATCHES: Match[] = [m('a1', 'A', 1), m('b1', 'B', 1), m('a2', 'A', 1), m('b2', 'B', 1)];
const TEAMS: Team[] = [];

function Harness({ groups }: { groups?: TournamentGroup[] }) {
  const options = getFilterOptions({ matches: MATCHES, ...(groups ? { groups } : {}) } as unknown as Tournament);
  const f = useScheduleFilters({ filterOptions: options });
  const shown = f.getFilteredMatches(MATCHES, TEAMS).map((x) => x.id).join(',');
  return (
    <div>
      <ScheduleFilterBar
        filters={f.filters}
        draftFilters={f.draftFilters}
        activeFilterCount={f.activeFilterCount}
        onFilterChange={f.updateFilters}
        onReset={f.resetFilters}
        isSheetOpen={f.isSheetOpen}
        onOpenSheet={f.openSheet}
        onCloseSheet={f.closeSheet}
        onApplySheet={f.applyDraft}
        onResetDraft={f.resetDraft}
        onDraftChange={f.updateDraft}
        filterOptions={options}
        matches={MATCHES}
        teams={TEAMS}
        getMatchCount={f.getMatchCount}
      />
      <output data-testid="shown">{shown}</output>
      <output data-testid="search">{useLocation().search}</output>
    </div>
  );
}

const renderAt = (entry: string, groups?: TournamentGroup[]) =>
  render(<MemoryRouter initialEntries={[entry]}><Harness groups={groups} /></MemoryRouter>);
const optionen = (testId: string) => within(screen.getByTestId(testId)).getAllByRole('option').map((o) => o.textContent);
const shown = () => screen.getByTestId('shown').textContent;
const gruppe = () => new URLSearchParams(screen.getByTestId('search').textContent ?? '').get('g');

describe('@W1-048 Gruppenfilter der Turnierverwaltung', () => {
  beforeEach(async () => {
    mobile.value = false;
    await initRealGlobalI18n('de');
  });

  it('Rechner: die Auswahlliste nennt „Gruppe Nord“ und „Gruppe Süd“', () => {
    renderAt('/s', BEIDE);
    expect(optionen('filter-group')).toEqual(['Alle Gruppen', 'Gruppe Nord', 'Gruppe Süd']);
  });

  it('Rechner: „Gruppe Nord“ wählen zeigt die Spiele der Gruppe A, die Adresse trägt „A“', () => {
    renderAt('/s', BEIDE);
    const select = screen.getByTestId('filter-group');
    const nord = within(select).getByRole<HTMLOptionElement>('option', { name: 'Gruppe Nord' });
    fireEvent.change(select, { target: { value: nord.value } });
    expect(gruppe()).toBe('A');
    expect(shown()).toBe('a1,a2');
  });

  it('Alter Link mit „A“ wählt „Gruppe Nord“ vor', () => {
    renderAt('/s?g=A', BEIDE);
    expect(screen.getByTestId<HTMLSelectElement>('filter-group').selectedOptions[0].textContent).toBe('Gruppe Nord');
    expect(shown()).toBe('a1,a2');
  });

  it('Handy: Marke und Filterblatt nennen den vollen Namen', () => {
    mobile.value = true;
    renderAt('/s?g=A', BEIDE);
    expect(screen.getByRole('button', { name: 'Filter entfernen: Gruppe Nord' })).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('schedule-filter-mobile-button'));
    expect(optionen('filter-sheet-group')).toEqual(['Alle Gruppen', 'Gruppe Nord', 'Gruppe Süd']);
  });

  it('nur eine Gruppe hat einen Namen: die andere heißt weiter „Gruppe A“', () => {
    renderAt('/s', NUR_B);
    expect(optionen('filter-group')).toEqual(['Alle Gruppen', 'Gruppe A', 'Gruppe Süd']);
  });

  it.each([['de', 'Gruppe'], ['en', 'Group']] as const)('Gegenbeispiel ohne eigene Namen (%s): „%s A“', async (lng, wort) => {
    await initRealGlobalI18n(lng);
    mobile.value = true;
    renderAt('/s?g=A');
    expect(screen.getByTestId('schedule-filter-mobile-chips').textContent).toBe(`${wort} A`);
    fireEvent.click(screen.getByTestId('schedule-filter-mobile-button'));
    expect(optionen('filter-sheet-group').slice(1)).toEqual([`${wort} A`, `${wort} B`]);
  });
});
