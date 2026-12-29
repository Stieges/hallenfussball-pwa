/**
 * Abschluss, wenn in einem Spiel ohne Festlegung ein entferntes Team steht (hf-pt8f, @ET-075): „Weiterkommen festlegen“
 * wird dort nicht angeboten, deshalb nennt der Abschluss den Weg „wiederherstellen“ statt „ist noch offen“.
 */
import { describe, expect, it } from 'vitest';
import { ADV } from '../../../test/advancementKit';
import { bothAbsentAt, bothAbsentTournament } from '../../../test/advancementUiKit';
import type { Tournament } from '../../../types/tournament';
import type { FinishItem } from '../../repositories/lifecycleRpc';
import { prepareFinish } from '../finishPreparation';
import { preflightFor } from './finishKit';

const undecided = (matchId: string): FinishItem => ({ kind: 'match_undecided', matchId, matchNumber: 11 });
const prepare = (t: Tournament, matchId: string) => prepareFinish({
  tournament: t, preflight: { ...preflightFor(t), items: [undecided(matchId)] }, reviews: [], ownPending: 0, appVersion: '2.3.0', computedAt: '2026-11-28T15:30:00.000Z',
});
const remove = (t: Tournament, teamId: string): Tournament => ({
  ...t, teams: t.teams.map((team) => (team.id === teamId ? { ...team, isRemoved: true } : team)),
});

describe('@ET-075 entferntes Team in einem Spiel ohne Festlegung', () => {
  it.each([
    ['Finale', bothAbsentAt(ADV.finale), ADV.finale, ADV.berg],
    ['Halbfinale', bothAbsentTournament(), ADV.hf1, ADV.nord],
  ])('%s: der Abschluss nennt Grund und Weg', (_name, tournament, matchId, teamId) => {
    const name = tournament.teams.find((team) => team.id === teamId)?.name;
    expect(prepare(remove(tournament, teamId), matchId)).toEqual({ ok: false, blocker: { code: 'TEAM_REMOVED', names: [name] } });
  });

  it('Gegenbeispiel: ohne entferntes Team bleibt der Eintrag in der Liste', () => {
    expect(prepare(bothAbsentAt(ADV.finale), ADV.finale)).toMatchObject({ ok: false, blocker: { code: 'OPEN_ITEMS' } });
  });
});
