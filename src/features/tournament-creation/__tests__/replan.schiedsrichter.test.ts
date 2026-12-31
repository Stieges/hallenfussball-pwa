/**
 * @W3-057 Neuplanen mit entferntem Team, Modus „Teams pfeifen“: Der Generator kennt nur die aktiven Teams, gespeichert wird
 * die ganze Teamliste. Die Nummer am Spiel muss das eingeteilte Team in der ganzen Liste meinen.
 */
import { describe, expect, it } from 'vitest';
import type { RefereeMode, Tournament } from '../../../types/tournament';
import { testUuid } from '../../../test/testIds';
import { applyReplan, buildReplanPreview } from '../utils/replan';

const tournament = (mode: RefereeMode): Tournament => ({
  id: 't-ref', title: 'Hallencup Nord', sport: 'football', tournamentType: 'classic', mode: 'classic', groupSystem: 'roundRobin',
  date: '2030-01-01', timeSlot: '09:00', startDate: '2030-01-01', startTime: '09:00',
  numberOfTeams: 6, numberOfFields: 2, groupPhaseGameDuration: 10, groupPhaseBreakDuration: 2, placementLogic: [],
  teams: [1, 2, 3, 4, 5, 6].map((n) => ({ id: testUuid(n), name: `FC ${n}`, ...(n === 2 ? { isRemoved: true } : {}) })),
  matches: [], status: 'published', pointSystem: { win: 3, draw: 1, loss: 0 },
  refereeConfig: { mode, numberOfReferees: 3 },
  createdAt: '2026-10-04T08:00:00Z', updatedAt: '2026-10-04T08:00:00Z',
}) as unknown as Tournament;

function replan(mode: RefereeMode) {
  const before = tournament(mode);
  const preview = buildReplanPreview(before);
  if (preview.status !== 'preview') { throw new Error('keine Vorschau'); }
  return { before, preview, after: applyReplan(before, preview) };
}

describe('@W3-057 Neuplanen im Modus „Teams pfeifen“', () => {
  it('@W3-057 die gespeicherte Nummer meint das eingeteilte Team, nie das entfernte', () => {
    const { before, preview, after } = replan('teams');
    const active = before.teams.filter((t) => !t.isRemoved);
    const planned = preview.schedule.allMatches.map((m) => (m.referee === undefined ? undefined : active[m.referee - 1].id));
    const stored = after.matches.map((m) => (m.referee === undefined ? undefined : before.teams[m.referee - 1].id));
    expect(planned.some((id) => id !== undefined && id !== before.teams[0].id)).toBe(true);
    expect(stored).toEqual(planned);
    expect(after.matches.map((m) => m.referee)).not.toContain(2);
  });

  it('@W3-057 Gegenfall „Veranstalter“: die Nummern des Plans bleiben', () => {
    const { preview, after } = replan('organizer');
    expect(after.matches.map((m) => m.referee)).toEqual(preview.schedule.allMatches.map((m) => m.referee));
  });
});
