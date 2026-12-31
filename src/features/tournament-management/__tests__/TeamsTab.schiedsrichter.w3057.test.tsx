/**
 * @W3-057 Teams pfeifen – Entfernen und Löschen über den Dialog im Reiter „Teams“: Das Ergebnis (Spiele und Wahlen von Hand)
 * kommt beim Turnier an.
 */
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import type { Match, Team, Tournament } from '../../../types/tournament';
import { teamSlot } from '../../../core/models/matchSlot';
import { hallencup } from '../../../core/standings/finalStandings/__tests__/hallencupKit';
import { testUuid } from '../../../test/testIds';

vi.mock('../../auth/hooks/useCan', () => ({ useCan: () => true }));

import { TeamsTab } from '../TeamsTab';

const teams: Team[] = ['FC Nord', 'SV Süd', 'TSV West', 'DJK Ost'].map((name, i) => ({ id: testUuid(i + 1), name }));
const game = (id: string, a: number, b: number, referee: number, extra: Partial<Match> = {}): Match =>
  ({ id, round: 1, field: 1, slotA: teamSlot(teams[a].id), slotB: teamSlot(teams[b].id), referee, ...extra });

function tournament(matches: Match[], manualAssignments: Record<string, number>): Tournament {
  return { ...hallencup({ ko: [] }), teams, matches, refereeConfig: { mode: 'teams', manualAssignments } };
}

async function removeThroughDialog(start: Tournament, teamId: string) {
  const user = userEvent.setup();
  const state = { current: start };
  function Harness() {
    const [t, setT] = useState(start);
    state.current = t;
    return <TeamsTab tournament={t} onTournamentUpdate={setT} />;
  }
  render(<Harness />);
  await user.click(screen.getByTestId(`team-expand-toggle-${teamId}`));
  await user.click(within(screen.getByTestId(`team-card-${teamId}`)).getByRole('button', { name: /teams\.delete/ }));
  const buttons = within(screen.getByTestId('team-delete-dialog')).getAllByRole('button');
  await user.click(buttons[buttons.length - 1]);
  return state.current;
}

describe('@W3-057 Team entfernen über den Dialog', () => {
  it('@W3-057 ganz gelöschtes Team: die Wahlen von Hand zeigen weiter auf dasselbe Team', async () => {
    const start = tournament([game('m1', 0, 1, 4), game('m2', 1, 3, 3)], { m1: 4, m2: 3 });
    const result = await removeThroughDialog(start, teams[2].id);
    expect(result.teams.map((t) => t.name)).toEqual(['FC Nord', 'SV Süd', 'DJK Ost']);
    expect(result.matches.map((m) => m.referee)).toEqual([3, undefined]);
    expect(result.refereeConfig?.manualAssignments).toEqual({ m1: 3 });
  });

  it('@W3-057 Team mit gespieltem Spiel: offenes Spiel ohne Schiedsrichter, auch die Wahl von Hand entfällt', async () => {
    const start = tournament(
      [game('gespielt', 2, 3, 1, { matchStatus: 'finished', scoreA: 1, scoreB: 0 }), game('offen', 0, 1, 3)],
      { offen: 3 },
    );
    const result = await removeThroughDialog(start, teams[2].id);
    expect(result.teams[2].isRemoved).toBe(true);
    expect(result.matches.map((m) => [m.id, m.referee])).toEqual([['gespielt', 1], ['offen', undefined]]);
    expect(result.refereeConfig?.manualAssignments).toEqual({});
  });
});
