/**
 * Hinweis „Turnierleitung hat entschieden“ (hf-pt8f PR 5, @TM-239, @TM-113, @TM-243): die Regel. Am nächsten Spiel steht der
 * Hinweis nur, wenn ein Team dort wegen einer Festlegung nach „beide nicht angetreten“ steht und das Spiel nicht angepfiffen ist.
 */
import { describe, expect, it } from 'vitest';
import { teamSlot } from '../../models/matchSlot';
import { ADV, matchById, resultOfHf1 } from '../../../test/advancementKit';
import { bothAbsentTournament, patchMatch } from '../../../test/advancementUiKit';
import type { Match, Tournament } from '../../../types/tournament';
import { buildTournamentView } from '../tournamentView';
import type { ViewOptions } from '../types';

/** Halbfinale 1 „beide“, DJK Berg festgelegt: Finale und Spiel um Platz 3 sind besetzt. */
function decided(hf1: Partial<Match> = { advanceTeamId: ADV.berg }): Tournament {
  let t = bothAbsentTournament(hf1);
  t = patchMatch(t, ADV.finale, { slotA: teamSlot(ADV.berg, resultOfHf1('winner')) });
  return patchMatch(t, ADV.platz3, { slotA: teamSlot(ADV.nord, resultOfHf1('loser')) });
}

const APP: ViewOptions = { audience: 'organizer', medium: 'app', locale: 'de' };
const marked = (t: Tournament, options: ViewOptions = APP): string[] =>
  buildTournamentView(t, options).matches.filter((m) => m.leadDecided === true).map((m) => m.id);

describe('@TM-239 wer den Hinweis trägt', () => {
  it('Halbfinale 1 „beide“, DJK Berg festgelegt → Finale und Spiel um Platz 3', () => {
    expect(marked(decided()).sort()).toEqual([ADV.finale, ADV.platz3].sort());
  });

  it.each<[string, Tournament]>([
    ['nicht festgelegt', decided({})],
    ['nur ein Team fehlte', decided({ advanceTeamId: ADV.berg, forfeitAbsent: 'A' })],
    ['Vorspiel noch nicht beendet', decided({ advanceTeamId: ADV.berg, matchStatus: 'scheduled' })],
  ])('%s → kein Hinweis', (_name, t) => {
    expect(marked(t)).toEqual([]);
  });

  it('Seite von Hand besetzt → kein Hinweis', () => {
    let t = decided();
    for (const id of [ADV.finale, ADV.platz3]) {
      const teamId = id === ADV.finale ? ADV.berg : ADV.nord;
      t = patchMatch(t, id, { slotA: { kind: 'team', teamId, assignedBy: 'reassigned' } });
    }
    expect(marked(t)).toEqual([]);
  });

  it('auf der Seite steht ein anderes Team als aus der Festlegung → kein Hinweis', () => {
    let t = patchMatch(decided(), ADV.finale, { slotA: teamSlot(ADV.nord, resultOfHf1('winner')) });
    t = patchMatch(t, ADV.platz3, { slotA: teamSlot(ADV.berg, resultOfHf1('loser')) });
    expect(marked(t)).toEqual([]);
  });

  it.each<[string, Match['matchStatus']]>([['läuft', 'running'], ['pausiert', 'paused'], ['beendet', 'finished'], ['ausgefallen', 'skipped']])(
    '@TM-243: Finale %s → nur das Spiel um Platz 3 trägt ihn noch', (_name, matchStatus) => {
      expect(marked(patchMatch(decided(), ADV.finale, { matchStatus }))).toEqual([ADV.platz3]);
    },
  );

  it('@TM-243: der Feinstatus der Engine geht vor: angepfiffen → weg', () => {
    const t = decided();
    expect(marked({ ...t, engineStatus: (id: string) => (id === ADV.finale ? 'running' : undefined) } as Tournament)).toEqual([ADV.platz3]);
  });

  it('Vorlage ohne Ergebnisse → nie', () => {
    expect(marked(decided(), { ...APP, edition: 'blank' })).toEqual([]);
  });

  it('@ZM-102: Gruppentabellen für Zuschauer aus → Hinweis bleibt', () => {
    const t = { ...decided(), hideRankingsForPublic: true };
    expect(marked(t, { audience: 'viewer', medium: 'app', locale: 'de' })).toHaveLength(2);
  });

  it.each(['viewer', 'screen'] as const)('@TM-244: Kindermodus, %s → kein Hinweis, auch wenn die Felder da sind', (audience) => {
    expect(marked({ ...decided(), hideScoresForPublic: true }, { audience, medium: 'app', locale: 'de' })).toEqual([]);
  });

  it('Testlage: das Finale trägt DJK Berg', () => {
    expect(matchById(decided(), ADV.finale).slotA).toMatchObject({ teamId: ADV.berg });
  });
});
