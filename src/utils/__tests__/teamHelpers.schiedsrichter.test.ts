/**
 * @W3-057 Teams pfeifen – ein gelöschtes Team ändert die Schiedsrichter der anderen Spiele nicht; Spiele, die das gelöschte
 * Team pfeifen sollte, haben keinen Schiedsrichter. Die Nummer am Spiel ist der Platz in der Teamliste.
 */
import { describe, expect, it } from 'vitest';
import type { Match, RefereeConfig, Team, Tournament } from '../../types/tournament';
import { teamSlot } from '../../core/models/matchSlot';
import { testUuid } from '../../test/testIds';
import { deleteTeamSafely } from '../teamHelpers';

const teams: Team[] = ['FC Nord', 'SV Süd', 'TSV West', 'DJK Ost', 'FC Berg', 'SC Tal'].map((name, i) => ({ id: testUuid(i + 1), name }));

/** Jede Nummer 1–6 pfeift ein Spiel, an dem Team 3 nicht beteiligt ist; dazu ein Spiel von Team 3. */
const matches: Match[] = [
  ...[1, 2, 3, 4, 5, 6].map((referee, i) => ({
    id: `m${referee}`, round: i + 1, field: 1 + (i % 2), slotA: teamSlot(teams[0].id), slotB: teamSlot(teams[1].id), referee,
  })),
  { id: 'm7', round: 7, field: 1, slotA: teamSlot(teams[2].id), slotB: teamSlot(teams[3].id), referee: 1 },
];

const refereeName = (list: readonly Team[], referee: number | undefined): string | undefined =>
  referee === undefined ? undefined : list[referee - 1]?.name;

function deleteThird(config: RefereeConfig) {
  const tournament: Pick<Tournament, 'teams' | 'matches' | 'refereeConfig'> = { teams, matches, refereeConfig: config };
  return deleteTeamSafely(tournament, teams[2].id);
}

describe('@W3-057 Team löschen im Modus „Teams pfeifen“', () => {
  it('@W3-057 jedes verbleibende Spiel pfeift dasselbe Team wie vorher, das des gelöschten hat keinen Schiedsrichter', () => {
    const result = deleteThird({ mode: 'teams' });
    expect(result.updatedMatches.map((m) => [m.id, refereeName(result.updatedTeams, m.referee)])).toEqual([
      ['m1', 'FC Nord'], ['m2', 'SV Süd'], ['m3', undefined], ['m4', 'DJK Ost'], ['m5', 'FC Berg'], ['m6', 'SC Tal'],
    ]);
  });

  it('@W3-057 eine Wahl von Hand zeigt weiter auf dasselbe Team oder entfällt', () => {
    const result = deleteThird({ mode: 'teams', manualAssignments: { m2: 2, m3: 3, m6: 6 } });
    expect(result.updatedRefereeConfig?.manualAssignments).toEqual({ m2: 2, m6: 5 });
  });

  it('@W3-057 Gegenfall „Veranstalter“: die Nummern bleiben', () => {
    const config: RefereeConfig = { mode: 'organizer', numberOfReferees: 6, manualAssignments: { m3: 3, m6: 6 } };
    const result = deleteThird(config);
    expect(result.updatedMatches.map((m) => m.referee)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(result.updatedRefereeConfig).toEqual(config);
  });
});

/** Team 3 hat gespielt (m7) und reist ab: Es bleibt als entfernt in der Liste, pfeift aber kein offenes Spiel mehr. */
const departed: Match[] = [
  { id: 'offen', round: 1, field: 1, slotA: teamSlot(teams[0].id), slotB: teamSlot(teams[1].id), referee: 3 },
  { id: 'geplant', round: 2, field: 1, slotA: teamSlot(teams[0].id), slotB: teamSlot(teams[1].id), referee: 3, matchStatus: 'scheduled' },
  { id: 'laeuft', round: 3, field: 1, slotA: teamSlot(teams[0].id), slotB: teamSlot(teams[1].id), referee: 3, matchStatus: 'running' },
  { id: 'beendet', round: 4, field: 1, slotA: teamSlot(teams[0].id), slotB: teamSlot(teams[1].id), referee: 3, matchStatus: 'finished', scoreA: 0, scoreB: 0 },
  { id: 'anderes', round: 5, field: 1, slotA: teamSlot(teams[0].id), slotB: teamSlot(teams[1].id), referee: 4 },
  { id: 'm7', round: 6, field: 1, slotA: teamSlot(teams[2].id), slotB: teamSlot(teams[3].id), referee: 1, matchStatus: 'finished', scoreA: 1, scoreB: 0 },
];

function removeDeparted(config: RefereeConfig) {
  return deleteTeamSafely({ teams, matches: departed, refereeConfig: config }, teams[2].id);
}

const refereesById = (list: readonly Match[]) => Object.fromEntries(list.map((m) => [m.id, m.referee]));

describe('@W3-057 Team mit gespieltem Spiel entfernen im Modus „Teams pfeifen“', () => {
  it('@W3-057 offene Spiele haben keinen Schiedsrichter, angepfiffene und beendete behalten ihn, nichts verrutscht', () => {
    const result = removeDeparted({ mode: 'teams' });
    expect(result.updatedTeams).toHaveLength(6);
    expect(result.updatedTeams[2].isRemoved).toBe(true);
    expect(refereesById(result.updatedMatches)).toEqual({ offen: undefined, geplant: undefined, laeuft: 3, beendet: 3, anderes: 4, m7: 1 });
  });

  it('@W3-057 eine Wahl von Hand für das entfernte Team entfällt an offenen Spielen, sonst bleibt sie', () => {
    const result = removeDeparted({ mode: 'teams', manualAssignments: { offen: 3, laeuft: 3, beendet: 3, anderes: 4 } });
    expect(result.updatedRefereeConfig?.manualAssignments).toEqual({ laeuft: 3, beendet: 3, anderes: 4 });
  });

  it('@W3-057 Gegenfall „Veranstalter“: Nummern und Wahlen bleiben', () => {
    const config: RefereeConfig = { mode: 'organizer', numberOfReferees: 4, manualAssignments: { offen: 3 } };
    const result = removeDeparted(config);
    expect(refereesById(result.updatedMatches)).toEqual(refereesById(departed));
    expect(result.updatedRefereeConfig).toEqual(config);
  });
});
