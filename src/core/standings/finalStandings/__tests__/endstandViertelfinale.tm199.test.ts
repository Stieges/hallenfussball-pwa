/**
 * @TM-199 (Record Turniermodi): Die Verlierer der Viertelfinals stehen ohne Platzierungsspiel auf den Plätzen 5 bis 8
 * nach Wertung je Spiel (3/1/0), auch wenn einer von ihnen Gruppenerster war. `:teil`: 3 Gruppen gibt es bis B1.5 nur als
 * gespeicherte Spiele, 4 Gruppen kommen aus der neuen Vorlage (Schalter an).
 */
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../../generators/finalsSwitches', () => ({
  FINALS_NEW_TEMPLATES_ENABLED: true, FINALS_ALLOCATION_ENABLED: false, FINALS_ROUND_OF_16_ENABLED: false,
}));

import { computeFinalStandings } from '..';
import { testUuid, vs } from '../../../../test/matchSlotFixtures';
import type { Match, Tournament } from '../../../../types/tournament';
import { cup, fourGroupCup, groupGames, LOSERS, nameOf, PATTERNS, played, teamId, teamsFor } from './tm199Kit';

const places5to8 = (t: Tournament): string[] =>
  computeFinalStandings(t).ranking.filter((r) => r.place >= 5 && r.place <= 8).map((r) => `${String(r.place)}. ${r.teamName}`);

const EXPECTED = ['5. SV Süd', '6. DJK Berg', '7. TuS Tal', '8. SC Mühle'];
const noPlacementGames = (t: Tournament): boolean => t.matches.every((m) => m.finalType !== 'fifthSixth' && m.finalType !== 'seventhEighth');

describe('@TM-199:teil Verlierer der Viertelfinals auf den Plätzen 5 bis 8 nach Wertung je Spiel', () => {
  it('@TM-199:teil 3 Gruppen (gespeicherte Spiele)', () => {
    const groups = ['A', 'B', 'C'];
    const teams = teamsFor(groups, [
      { group: 'A', rank: 1, name: 'SC Mühle' }, { group: 'B', rank: 2, name: 'SV Süd' },
      { group: 'C', rank: 2, name: 'DJK Berg' }, { group: 'C', rank: 3, name: 'TuS Tal' },
    ]);
    const team = (group: string, rank: number): string => teamId(groups, group, rank);
    const ko = (id: number, label: string, home: string, away: string, phase: string, finalType?: Match['finalType']): Match => played({
      id: testUuid(700 + id), round: 20 + id, field: 1, isFinal: true, label, phase,
      ...(finalType === undefined ? {} : { finalType }), ...vs(home, away),
    }, nameOf(teams, home) !== '' && LOSERS.includes(nameOf(teams, home)) ? 'B' : 'A');
    const matches = [
      ...groupGames(groups, [PATTERNS.even, PATTERNS.secondSeven, PATTERNS.sixAndFive]),
      ko(1, 'Viertelfinale 1', team('A', 1), team('C', 1), 'quarterfinal'),
      ko(2, 'Viertelfinale 2', team('B', 1), team('C', 2), 'quarterfinal'),
      ko(3, 'Viertelfinale 3', team('A', 2), team('B', 2), 'quarterfinal'),
      ko(4, 'Viertelfinale 4', team('A', 3), team('C', 3), 'quarterfinal'),
      ko(5, '1. Halbfinale', team('C', 1), team('B', 1), 'semifinal'),
      ko(6, '2. Halbfinale', team('A', 2), team('A', 3), 'semifinal'),
      ko(7, 'Spiel um Platz 3', team('B', 1), team('A', 3), 'final', 'thirdPlace'),
      ko(8, 'Finale', team('C', 1), team('A', 2), 'final', 'final'),
    ];
    // Verlierer der Viertelfinals sind genau die vier genannten Teams
    const losers = matches.filter((m) => m.phase === 'quarterfinal').map((m) => {
      const side = (m.scoreA ?? 0) > (m.scoreB ?? 0) ? m.slotB : m.slotA;
      return side?.kind === 'team' ? nameOf(teams, side.teamId) : '';
    });
    expect([...losers].sort()).toEqual([...LOSERS].sort());
    const t = cup(teams, matches, 3);

    expect(places5to8(t)).toEqual(EXPECTED);
    expect(noPlacementGames(t)).toBe(true);
  });

  it('@TM-199:teil 4 Gruppen (Finalrunde aus der Vorlage)', () => {
    const t = fourGroupCup();
    const quarterLosers = t.matches.filter((m) => m.phase === 'quarterfinal').map((m) => {
      const side = (m.scoreA ?? 0) > (m.scoreB ?? 0) ? m.slotB : m.slotA;
      return side?.kind === 'team' ? nameOf(t.teams, side.teamId) : '';
    });

    expect([...quarterLosers].sort()).toEqual([...LOSERS].sort());
    expect(places5to8(t)).toEqual(EXPECTED);
    expect(noPlacementGames(t)).toBe(true);
  });
});
