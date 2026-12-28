/**
 * Abschluss, wenn ein Team entfernt ist (Record `2026-10-01_endstand-und-torschuetzen`, @ET-074, @ET-075).
 * „Schon entfernt“ (Altstand) wird von Hand gesetzt: `deleteTeamSafely` entfernt ein Finalrunden-Team nicht mehr (@ET-073).
 */
import { describe, expect, it } from 'vitest';
import type { Tournament } from '../../../types/tournament';
import { deleteTeamSafely } from '../../../utils/teamHelpers';
import { computeFinalStandings } from '../../standings/finalStandings';
import { H, RECORD_KO, TEAMS, hallencup, type HKey } from '../../standings/finalStandings/__tests__/hallencupKit';
import { prepareFinish } from '../finishPreparation';
import { preflightFor } from './finishKit';

const prepare = (t: Tournament) => prepareFinish({
  tournament: t, preflight: preflightFor(t), reviews: [], ownPending: 0, appVersion: '2.3.0', computedAt: '2026-11-28T15:30:00.000Z',
});
const markRemoved = (t: Tournament, ...keys: HKey[]): Tournament => ({
  ...t, teams: t.teams.map((x) => (keys.some((k) => H[k] === x.id) ? { ...x, isRemoved: true } : x)),
});
const restoreAll = (t: Tournament): Tournament => ({ ...t, teams: t.teams.map((x) => ({ ...x, isRemoved: false })) });
const name = (key: HKey) => TEAMS.find((x) => x.id === H[key])?.name;

describe('@ET-074 Entferntes, in der Gruppenphase ausgeschiedenes Team', () => {
  it('TSV West entfernt: die übrigen 7 in unveränderter Reihenfolge auf 1 bis 7, der Abschluss wird gesendet', () => {
    const start = hallencup({ ko: RECORD_KO });
    const removal = deleteTeamSafely(start, H.west);
    const t = { ...start, teams: removal.updatedTeams, matches: removal.updatedMatches };
    const ranking = computeFinalStandings(t).ranking;
    const before = computeFinalStandings(start).ranking.filter((r) => r.teamId !== H.west);

    expect(ranking.map((r) => r.place)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(ranking.map((r) => r.teamName)).toEqual(before.map((r) => r.teamName));
    expect(t.matches.filter((m) => m.isFinal)).toEqual(start.matches.filter((m) => m.isFinal));
    expect(prepare(t).ok).toBe(true);
  });
});

describe('@ET-075 Ist ein Team eines Platzierungsspiels schon entfernt, nennt der Abschluss den Ausweg', () => {
  it.each<[string, HKey]>([
    ['Sieger Finale', 'nord'], ['Verlierer Finale', 'mitte'], ['Sieger Spiel um Platz 3', 'berg'], ['Verlierer Spiel um Platz 3', 'sued'],
  ])('%s entfernt: vor dem Speichern „wiederherstellen“, danach gelingt der Abschluss', (_label, key) => {
    const t = markRemoved(hallencup({ ko: RECORD_KO }), key);
    expect(prepare(t)).toEqual({ ok: false, blocker: { code: 'TEAM_REMOVED', names: [name(key)] } });
    expect(prepare(restoreAll(t)).ok).toBe(true);
  });

  it('beide Finalisten entfernt: beide Namen', () => {
    const t = markRemoved(hallencup({ ko: RECORD_KO }), 'nord', 'mitte');
    expect(prepare(t)).toEqual({ ok: false, blocker: { code: 'TEAM_REMOVED', names: [name('nord'), name('mitte')] } });
  });

  it('ohne Finalrunde bleibt ein entferntes Team ohne Folgen', () => {
    const t = markRemoved({ ...hallencup({ ko: [] }), groupSystem: 'roundRobin', numberOfGroups: 1 }, 'west');
    const result = prepare(t);
    expect(result.ok ? null : result.blocker.code).not.toBe('TEAM_REMOVED');
  });

  it('ist das Platzierungsspiel schon gelöscht, verspricht die App nicht, dass Wiederherstellen hilft', () => {
    const start = hallencup({ ko: RECORD_KO });
    const t = markRemoved({ ...start, matches: start.matches.filter((m) => m.id !== 'finale') }, 'nord');
    expect(prepare(t)).toEqual({ ok: false, blocker: { code: 'PROVISIONAL' } });
  });
});
