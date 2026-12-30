/** @W4-053 „Gruppen & Felder“: Gruppen und Felder benennen ja, Felder je Gruppe zuweisen nein; gespeicherte Werte bleiben. */
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
vi.unmock('i18next');
vi.unmock('react-i18next');
import { initRealDeI18n } from '../../../test/realDeI18n';
await initRealDeI18n();
import { Step_GroupsAndFields } from '../Step_GroupsAndFields';
import type { Tournament, TournamentGroup } from '../../../types/tournament';

const base: Partial<Tournament> = { groupSystem: 'groupsAndFinals', numberOfGroups: 2, numberOfFields: 2, numberOfTeams: 8 };

async function openAll(formData: Partial<Tournament>) {
  const user = userEvent.setup();
  const onUpdate = vi.fn();
  render(<Step_GroupsAndFields formData={formData} onUpdate={onUpdate} />);
  for (const button of screen.getAllByRole('button')) {
    await user.click(button);
  }
  return { user, onUpdate };
}

const lastGroups = (onUpdate: ReturnType<typeof vi.fn>): TournamentGroup[] =>
  onUpdate.mock.calls.filter(([field]) => field === 'groups').at(-1)?.[1] as TournamentGroup[];

describe('@W4-053 Felder je Gruppe', () => {
  it('2 Gruppen, 2 Felder: keine Zuordnung, Gruppen und Felder bleiben benennbar', async () => {
    const { user, onUpdate } = await openAll(base);
    expect(screen.queryByText('Gruppen-Feld-Zuordnung')).toBeNull();
    expect(screen.queryAllByRole('checkbox', { hidden: true })).toHaveLength(0);
    expect(screen.getByText('Felder benennen (2)')).toBeInTheDocument();
    await user.type(screen.getAllByPlaceholderText('Löwen')[0], 'Tiger');
    expect(lastGroups(onUpdate)[0].customName).toBe('Tiger');
    expect(screen.getAllByPlaceholderText('Halle Nord')).toHaveLength(2);
  });

  it('bestehendes Turnier mit gespeicherter Einschränkung: lädt und behält sie, auch nach dem Umbenennen', async () => {
    const groups: TournamentGroup[] = [{ id: 'A', allowedFieldIds: ['field-1'] }, { id: 'B', allowedFieldIds: ['field-2'] }];
    const { user, onUpdate } = await openAll({ ...base, groups });
    await user.type(screen.getAllByPlaceholderText('Löwen')[1], 'Bären');
    expect(lastGroups(onUpdate)).toEqual([{ id: 'A', allowedFieldIds: ['field-1'] }, { id: 'B', customName: 'Bären', allowedFieldIds: ['field-2'] }]);
  });
});
