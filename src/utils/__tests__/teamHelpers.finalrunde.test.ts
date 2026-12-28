/**
 * „Team entfernen“ in der Finalrunde (Record `2026-10-01_endstand-und-torschuetzen`, @ET-073, @ET-074).
 * Die Regel sitzt in `deleteTeamSafely`, das Reiter „Teams“ und Assistent gemeinsam nutzen.
 */
import { describe, expect, it } from 'vitest';
import type { Match, Tournament } from '../../types/tournament';
import {
  GROUP_A, H, RECORD_KO, finale, hallencup, platz3, semi1, semi2,
} from '../../core/standings/finalStandings/__tests__/hallencupKit';
import { groupRank } from '../../test/matchSlotFixtures';
import { deleteTeamSafely } from '../teamHelpers';

const scheduled = (m: Match): Match => ({
  id: m.id, round: m.round, field: m.field, slotA: m.slotA, slotB: m.slotB, isFinal: m.isFinal, finalType: m.finalType,
  phase: m.phase, label: m.label, matchStatus: 'scheduled',
});
const open = (t: Tournament, ids: string[]): Tournament => ({ ...t, matches: t.matches.map((m) => (ids.includes(m.id) ? scheduled(m) : m)) });

function expectBlocked(t: Tournament, teamId: string, stage: 'open' | 'running' | 'done') {
  const result = deleteTeamSafely(t, teamId);
  expect(result.success).toBe(false);
  expect(result.blocked).toBe(stage);
  expect(result.updatedTeams).toEqual(t.teams);
  expect(result.updatedMatches).toEqual(t.matches);
  expect(result.removedMatchIds).toEqual([]);
}

describe('@ET-073 Ein Team in der Finalrunde lässt sich nicht entfernen', () => {
  it('Finale noch nicht angepfiffen', () => {
    expectBlocked(open(hallencup({ ko: [finale({ score: [0, 0] })] }), ['finale']), H.nord, 'open');
  });

  it('Finale beendet', () => {
    expectBlocked(hallencup({ ko: RECORD_KO }), H.nord, 'done');
  });

  it('Halbfinale noch nicht angepfiffen', () => {
    expectBlocked(open(hallencup({ ko: [semi1({ score: [0, 0] }), semi2({ score: [3, 0] })] }), ['hf1']), H.berg, 'open');
  });

  it('Spiel um Platz 3 beendet', () => {
    expectBlocked(hallencup({ ko: [platz3({ score: [2, 0] })] }), H.sued, 'done');
  });

  it('Halbfinale beendet und Finale noch offen: es gilt „offen“', () => {
    const t = hallencup({ ko: [semi1({ score: [2, 1] }), finale({ score: [0, 0] })] });
    expectBlocked(open(t, ['finale']), H.nord, 'open');
  });

  it('Finale läuft', () => {
    const t = hallencup({ ko: [finale({ score: [1, 0] })] });
    const running = { ...t, matches: t.matches.map((m) => (m.id === 'finale' ? { ...m, matchStatus: 'running' as const } : m)) };
    expectBlocked(running, H.nord, 'running');
  });

  it('offene Seite ohne Team: der Platzhalter sperrt niemanden, das feststehende Team bleibt gesperrt', () => {
    const t = open(hallencup({ ko: [finale({ score: [0, 0] })] }), ['finale']);
    const halfOpen = { ...t, matches: t.matches.map((m) => (m.id === 'finale' ? { ...m, slotB: groupRank('A', 1) } : m)) };
    expectBlocked(halfOpen, H.nord, 'open');
    expect(deleteTeamSafely(halfOpen, H.mitte).success).toBe(true);
  });
});

describe('@ET-074 Ein in der Gruppenphase ausgeschiedenes Team lässt sich weiter entfernen', () => {
  it('TSV West: entfernt, kein Spiel der Finalrunde fehlt', () => {
    const t = hallencup({ groupA: GROUP_A, ko: RECORD_KO });
    const result = deleteTeamSafely(t, H.west);
    expect(result.success).toBe(true);
    expect(result.blocked).toBeNull();
    expect(result.updatedTeams.find((team) => team.id === H.west)?.isRemoved).toBe(true);
    expect(result.updatedMatches.filter((m) => m.isFinal)).toEqual(t.matches.filter((m) => m.isFinal));
  });
});
