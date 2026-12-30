/**
 * @W3-051 „Automatisch beheben“ steht nur da, wenn es den Konflikt löst: Die Automatik besetzt nur offene Spiele und löst
 * keinen angezeigten Konflikt – die Taste steht deshalb nie im Fenster. Beide Spiele und der Schiedsrichter stehen darin.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { initRealGlobalI18n } from '../../../test/realI18n';
import type { Match } from '../../../types/tournament';
import { createMockMatch, createMockTournament } from '../../../test/factories';
import { ScheduleEditor } from '../ScheduleEditor';

vi.unmock('i18next');
vi.unmock('react-i18next');
vi.mock('../../../hooks/useActorRole', () => ({ useActorRole: () => 'leitung' }));
beforeAll(async () => { await initRealGlobalI18n('de'); });

const um = (zeit: string): Date => new Date(`2026-10-23T${zeit}:00`);
const spiel = (id: string, zeit: string, field: number, extra: Partial<Match> = {}): Match =>
  createMockMatch({ id, field, scheduledTime: um(zeit), matchStatus: 'scheduled', ...extra });
const DOPPELT = [spiel('s1', '10:00', 1, { referee: 1, matchNumber: 1 }), spiel('s2', '10:00', 2, { referee: 1, matchNumber: 2 })];

function oeffne(matches: Match[], numberOfReferees: number): HTMLElement {
  const tournament = createMockTournament({ matches, numberOfFields: 2, groupPhaseGameDuration: 10, refereeConfig: { mode: 'organizer', numberOfReferees } });
  render(<ScheduleEditor tournament={tournament} onTournamentUpdate={vi.fn()} externalEditMode onBeforeChange={vi.fn()} hideToolbar />);
  fireEvent.click(screen.getByRole('button', { name: /Fehler \/ / }));
  return screen.getByTestId('conflict-dialog');
}
const ohneTaste = (fenster: HTMLElement): void => {
  expect(screen.queryByTestId('conflict-auto-resolve')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Automatisch beheben' })).toBeNull();
  expect(fenster.textContent).toContain('Schiedsrichter 1 ist zwei Spielen gleichzeitig zugewiesen');
};

describe('@W3-051 Fenster „Konflikte im Spielplan“', () => {
  it('@W3-051 doppelt eingeteilt und niemand offen: keine Taste, Spiele und Schiedsrichter bleiben genannt', () => {
    ohneTaste(oeffne(DOPPELT, 2));
  });

  it('@W3-051 ein offenes Spiel, für das niemand frei ist: keine Taste', () => {
    ohneTaste(oeffne([...DOPPELT, spiel('s3', '10:00', 3, { matchNumber: 3 })], 1));
  });

  it('@W3-051 auch mit einem offenen Spiel, das die Automatik besetzen könnte: keine Taste, der Konflikt wäre nicht gelöst', () => {
    ohneTaste(oeffne([...DOPPELT, spiel('s3', '10:30', 1, { matchNumber: 3 })], 2));
  });
});
