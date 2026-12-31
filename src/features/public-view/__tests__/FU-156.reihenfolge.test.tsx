/**
 * @FU-156 Die Teamliste folgt der Eingabe der Turnierleitung – die Auswahl „Mein Team“ bleibt trotzdem alphabetisch
 * (deutsche Schreibweise) und die Gruppen-Auswahl nach Gruppen geordnet.
 */
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { Tournament } from '../../../types/tournament';
import { TeamSelectorDialog } from '../components/TeamSelectorDialog';
import { uniqueGroups } from '../publicScheduleFilters';

const teams = [
  { id: 't1', name: 'SV Süd', group: 'B' },
  { id: 't2', name: 'TSV West', group: 'B' },
  { id: 't3', name: 'Ötting', group: 'A' },
  { id: 't4', name: 'FC Nord', group: 'A' },
  { id: 't5', name: 'Petting', group: 'A' },
];

describe('@FU-156 Zuschauer-Auswahlen', () => {
  it('@FU-156 „Mein Team“ ist alphabetisch, Umlaute wie im Wörterbuch', () => {
    render(<TeamSelectorDialog teams={teams} myTeamId={null} onSelectTeam={vi.fn()} onClose={vi.fn()} />);
    const listed = screen.getAllByRole('button')
      .map((button) => teams.find((team) => button.textContent?.startsWith(team.name))?.name)
      .filter((name): name is string => name !== undefined);
    expect(listed).toEqual(['FC Nord', 'Ötting', 'Petting', 'SV Süd', 'TSV West']);
  });

  it('@FU-156 die Gruppen-Auswahl steht nach Gruppen, nicht nach dem ersten Team der Liste', () => {
    expect(uniqueGroups({ teams } as unknown as Tournament)).toEqual(['A', 'B']);
  });
});
