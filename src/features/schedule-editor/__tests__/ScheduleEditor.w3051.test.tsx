/**
 * @W3-051 „Automatisch beheben“ steht nur da, wenn es etwas ändert: doppelt eingeteilte Schiedsrichter löst die Automatik
 * nicht – dann keine Taste; die beiden Spiele und der Schiedsrichter stehen im Fenster.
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

function oeffne(matches: Match[], numberOfReferees: number) {
  const onTournamentUpdate = vi.fn();
  const tournament = createMockTournament({ matches, numberOfFields: 2, groupPhaseGameDuration: 10, refereeConfig: { mode: 'organizer', numberOfReferees } });
  render(<ScheduleEditor tournament={tournament} onTournamentUpdate={onTournamentUpdate} externalEditMode onBeforeChange={vi.fn()} hideToolbar />);
  fireEvent.click(screen.getByRole('button', { name: /Fehler \/ / }));
  return { onTournamentUpdate };
}
const geschrieben = (onUpdate: ReturnType<typeof vi.fn>): Match[] => (onUpdate.mock.calls[0][0] as { matches: Match[] }).matches;

describe('@W3-051 Fenster „Konflikte im Spielplan“', () => {
  it('@W3-051 doppelt eingeteilt und niemand offen: keine Taste, Spiele und Schiedsrichter bleiben genannt', () => {
    oeffne(DOPPELT, 2);
    expect(screen.queryByTestId('conflict-auto-resolve')).toBeNull();
    const fenster = screen.getByTestId('conflict-dialog');
    expect(fenster.textContent).toContain('Schiedsrichter 1 ist zwei Spielen gleichzeitig zugewiesen');
  });

  it('@W3-051 ein offenes Spiel, für das niemand frei ist: keine Taste', () => {
    oeffne([...DOPPELT, spiel('s3', '10:00', 3, { matchNumber: 3 })], 1);
    expect(screen.queryByTestId('conflict-auto-resolve')).toBeNull();
  });

  it('@W3-051 ein offenes Spiel, das die Automatik besetzen kann: Taste da und wirkt', () => {
    const { onTournamentUpdate } = oeffne([...DOPPELT, spiel('s3', '10:30', 1, { matchNumber: 3 })], 2);
    fireEvent.click(screen.getByTestId('conflict-auto-resolve'));
    expect(onTournamentUpdate).toHaveBeenCalledTimes(1);
    expect(geschrieben(onTournamentUpdate).find(m => m.id === 's3')?.referee).toBeDefined();
  });

  it('@W3-051 ein angepfiffenes Spiel ohne Schiedsrichter zählt nicht (es wird nicht mehr umbesetzt): keine Taste', () => {
    oeffne([...DOPPELT, spiel('s3', '10:30', 1, { matchStatus: 'running', matchNumber: 3 })], 2);
    expect(screen.queryByTestId('conflict-auto-resolve')).toBeNull();
  });
});
