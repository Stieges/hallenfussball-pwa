/** @W1-048 Gleicher Fall im Assistenten: der Hinweis zur Verteilung nennt eigene Gruppennamen, sonst den Buchstaben. */
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { Team, Tournament, TournamentGroup } from '../../../../types/tournament';
import { GroupAssignmentNotice } from '../GroupAssignmentNotice';

vi.unmock('i18next'); vi.unmock('react-i18next');
await (await import('../../../../test/realDeI18n')).initRealDeI18n();

const teams: Team[] = ['A', 'A', 'A', 'B', 'B'].map((group, i) => ({ id: String(i), name: `Team ${String(i)}`, group }));
const hinweis = (groups?: TournamentGroup[]) => {
  const formData: Partial<Tournament> = { groupSystem: 'groupsAndFinals', numberOfGroups: 2, teams, ...(groups ? { groups } : {}) };
  render(<GroupAssignmentNotice formData={formData} onDistribute={vi.fn()} />);
  return screen.getByRole('region').textContent ?? '';
};

describe('@W1-048 Verteilung je Gruppe', () => {
  it('nennt „Gruppe Nord“ und „Gruppe Süd“', () => {
    expect(hinweis([{ id: 'A', customName: 'Gruppe Nord' }, { id: 'B', customName: 'Gruppe Süd' }])).toContain('Gruppe Nord: 3, Gruppe Süd: 2');
  });

  it('Gegenbeispiel ohne eigene Namen: „A: 3, B: 2“', () => {
    expect(hinweis()).toContain('A: 3, B: 2');
  });
});
