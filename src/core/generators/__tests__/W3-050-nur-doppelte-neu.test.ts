/**
 * @W3-050 „Eine Wahl von Hand ändert andere Spiele nur, wenn sonst jemand doppelt eingeteilt wäre“: die Wahl eines zu
 * dieser Zeit belegten Schiedsrichters (nach der Rückfrage, @W3-011). Echter Spielplan-Erzeuger.
 */
import { describe, it, expect } from 'vitest';
import type { Tournament } from '../../../types/tournament';
import { TournamentCreationService } from '../../services/TournamentCreationService';
import { generateFullSchedule, type ScheduledMatch } from '../scheduleGenerator';
import { withHandReferee } from '../handReferees';

const turnier = (sr: number): Tournament =>
  new TournamentCreationService({} as never).createDraft({
    title: 'Cup', date: '2030-01-05', timeSlot: '09:00', numberOfFields: 2, numberOfTeams: 6, groupSystem: 'roundRobin',
    refereeConfig: { mode: 'organizer', numberOfReferees: sr, maxConsecutiveMatches: 1 },
    teams: [1, 2, 3, 4, 5, 6].map((i) => ({ id: `00000000-0000-4000-8000-00000000000${String(i)}`, name: `Team ${String(i)}` })),
  });

/** Die ersten beiden Spiele laufen zur selben Zeit; das erste bekommt den Schiedsrichter des zweiten. */
function uebernimm(sr: number) {
  const t = turnier(sr);
  const vorher = generateFullSchedule(t).allMatches;
  const [erstes, zweites] = vorher;
  expect(zweites.startTime).toEqual(erstes.startTime);
  const nachher = generateFullSchedule({ ...t, refereeConfig: withHandReferee(t, vorher, erstes.id, zweites.referee!) }).allMatches;
  return { vorher, nachher, erstes, zweites };
}

const sr = (plan: ScheduledMatch[]): Array<number | undefined> => plan.map((m) => m.referee);

describe('@W3-050 Wahl eines belegten Schiedsrichters', () => {
  it('nur das gleichzeitige Spiel wird neu besetzt, mit einem freien', () => {
    const { vorher, nachher, erstes, zweites } = uebernimm(3);
    const frei = [1, 2, 3].find((n) => n !== erstes.referee && n !== zweites.referee);
    const erwartet = sr(vorher);
    erwartet[0] = zweites.referee;
    erwartet[1] = nachher[1].referee;
    expect(sr(nachher)).toEqual(erwartet);
    expect([erstes.referee, frei]).toContain(nachher[1].referee);
  });

  it('zwei Schiedsrichter: das andere Spiel bekommt den frei gewordenen', () => {
    const { vorher, nachher, erstes, zweites } = uebernimm(2);
    expect(sr(nachher)).toEqual([zweites.referee, erstes.referee, ...sr(vorher).slice(2)]);
  });

  it('Gegenbeispiel: ist das andere Spiel selbst von Hand gewählt, bleibt die bestätigte Doppelwahl', () => {
    const t = turnier(3);
    const plan = generateFullSchedule(t).allMatches;
    const eins = { ...t, refereeConfig: withHandReferee(t, plan, plan[1].id, plan[1].referee!) };
    const zwei = { ...eins, refereeConfig: withHandReferee(eins, plan, plan[0].id, plan[1].referee!) };
    expect(sr(generateFullSchedule(zwei).allMatches).slice(0, 2)).toEqual([plan[1].referee, plan[1].referee]);
  });
});
