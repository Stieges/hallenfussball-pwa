/**
 * „Team entfernen“ im Reiter „Teams“ (Record `2026-10-01_endstand-und-torschuetzen`, @ET-073, @ET-074, @ET-076).
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import type { Match, Tournament } from '../../../types/tournament';
import {
  GROUP_A, H, finale, hallencup, platz3, semi1, semi2,
} from '../../../core/standings/finalStandings/__tests__/hallencupKit';

vi.mock('../../auth/hooks/useCan', () => ({ useCan: () => true }));

import { TeamsTab } from '../TeamsTab';

const unplayed = (m: Match): Match => ({
  id: m.id, round: m.round, field: m.field, slotA: m.slotA, slotB: m.slotB, group: m.group, isFinal: m.isFinal,
  finalType: m.finalType, phase: m.phase, label: m.label, matchStatus: 'scheduled',
});
const withUnplayed = (t: Tournament, ids: string[]): Tournament =>
  ({ ...t, matches: t.matches.map((m) => (ids.includes(m.id) ? unplayed(m) : m)) });

async function clickRemove(start: Tournament, teamId: string) {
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
  return { user, state };
}

const finalRound = () => hallencup({ ko: [semi1({ score: [2, 1] }), semi2({ score: [3, 0] }), platz3({ score: [0, 0] }), finale({ score: [0, 0] })] });

describe('@ET-073 Ein Team in der Finalrunde lässt sich nicht entfernen', () => {
  it.each<[string, Tournament, string]>([
    ['noch nicht angepfiffen', withUnplayed(finalRound(), ['platz3', 'finale']), 'teams.removalBlocked.open'],
    ['beendet', finalRound(), 'teams.removalBlocked.done'],
  ])('Finale %s: die App sagt warum, nichts ändert sich', async (_label, start, hint) => {
    const { user, state } = await clickRemove(start, H.nord);

    const dialog = screen.getByTestId('team-removal-blocked-dialog');
    expect(dialog).toHaveTextContent('teams.removalBlocked.reason');
    expect(dialog).toHaveTextContent(hint);
    // Screenreader: die Begründung ist die Beschreibung des Dialogs, nicht nur irgendwo darin
    expect(dialog.closest('[aria-describedby]') ?? dialog.querySelector('[aria-describedby]')).toHaveAccessibleDescription(new RegExp(`teams\\.removalBlocked\\.reason.*${hint.replace(/\./g, '\\.')}`));
    expect(screen.queryByTestId('team-delete-dialog')).not.toBeInTheDocument();
    await user.click(screen.getByTestId('team-removal-blocked-close'));
    expect(screen.queryByTestId('team-removal-blocked-dialog')).not.toBeInTheDocument();
    expect(state.current).toBe(start);
  });
});

describe('@ET-076 Vor dem Entfernen sagt die App, dass offene Gruppenspiele nicht zurückkommen', () => {
  const groupPhase = () => withUnplayed(hallencup({ groupA: GROUP_A, ko: [] }), ['gA4', 'gA5']); // Süd: 1 gespielt, 2 offen

  it('der Satz steht im Dialog, bevor etwas passiert', async () => {
    const start = groupPhase();
    const { state } = await clickRemove(start, H.sued);

    expect(screen.getByTestId('team-delete-dialog')).toHaveTextContent('teams.deleteDialog.openMatchesGone');
    expect(state.current).toBe(start);
  });

  it('@ET-074 sind alle Spiele gespielt, fehlt der Satz und das Team lässt sich entfernen', async () => {
    const start = hallencup({ ko: [] });
    const { user, state } = await clickRemove(start, H.west);

    const dialog = screen.getByTestId('team-delete-dialog');
    expect(dialog).not.toHaveTextContent('openMatchesGone');
    const buttons = within(dialog).getAllByRole('button');
    await user.click(buttons[buttons.length - 1]);
    expect(state.current.teams.find((x) => x.id === H.west)?.isRemoved).toBe(true);
    expect(state.current.matches).toEqual(start.matches);
  });
});
