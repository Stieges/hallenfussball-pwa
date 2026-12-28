/**
 * @W3-036: „Aber ändert Olli danach Teams, Spielzeit oder Felder, weist die App darauf hin, dass die Hand-Zuteilung neu
 * gemacht werden muss.“ Die Wahl darf dabei nie an einem anderen Spiel landen. Echter Spielplan-Erzeuger.
 */
import { describe, it, expect } from 'vitest';
import type { Tournament } from '../../../types/tournament';
import { TournamentCreationService } from '../../services/TournamentCreationService';
import { generateFullSchedule } from '../scheduleGenerator';
import { withHandReferee } from '../handReferees';

const team = (i: number) => ({ id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`, name: `Team ${String(i)}` });

const basis = (mode: 'organizer' | 'teams' = 'organizer'): Tournament =>
  new TournamentCreationService({} as never).createDraft({
    title: 'Cup', date: '2030-01-05', timeSlot: '09:00', numberOfFields: 2, numberOfTeams: 6, groupSystem: 'roundRobin',
    refereeConfig: mode === 'organizer' ? { mode, numberOfReferees: 4 } : { mode },
    teams: [1, 2, 3, 4, 5, 6].map(team),
  });

/** Wählt beim vierten Spiel den Schiedsrichter 4 und liefert Turnier samt Paarung. */
function mitWahl(mode: 'organizer' | 'teams' = 'organizer') {
  const tournament = basis(mode);
  const plan = generateFullSchedule(tournament).allMatches;
  const spiel = plan[3];
  return {
    tournament: { ...tournament, refereeConfig: withHandReferee(tournament, plan, spiel.id, 4) },
    paarung: [spiel.slotA, spiel.slotB],
  };
}

const handzuteilungen = (tournament: Tournament) => {
  const schedule = generateFullSchedule(tournament);
  const manual = Object.entries(schedule.refereeConfig?.manualAssignments ?? {});
  return {
    stale: schedule.staleHandReferees,
    spiele: manual.map(([id, referee]) => {
      const m = schedule.allMatches.find((x) => x.id === id)!;
      return { paarung: [m.slotA, m.slotB], referee };
    }),
  };
};

describe.each(['organizer', 'teams'] as const)('@W3-036 unverändert (%s)', (mode) => {
  it('eine Neuerzeugung mit gleichen Angaben trifft wieder dieselbe Paarung', () => {
    const { tournament, paarung } = mitWahl(mode);
    expect(handzuteilungen(tournament)).toEqual({ stale: 0, spiele: [{ paarung, referee: 4 }] });
  });

  it('ein anderes Datum, ein späterer Beginn oder ein neuer Titel ändern die Wahl nicht', () => {
    const { tournament, paarung } = mitWahl(mode);
    const spaeter = { ...tournament, title: 'Anderer Cup', date: '2030-02-02', timeSlot: '11:00' };
    expect(handzuteilungen(spaeter)).toEqual({ stale: 0, spiele: [{ paarung, referee: 4 }] });
  });
});

describe('@W3-036 geänderte Angaben: melden, nirgends anwenden', () => {
  const faelle: Array<[string, (t: Tournament) => Partial<Tournament>]> = [
    ['ein Team mehr', (t) => ({ teams: [...t.teams, team(7)], numberOfTeams: 7 })],
    ['ein Team weniger', (t) => ({ teams: t.teams.slice(0, 5), numberOfTeams: 5 })],
    ['andere Spieldauer', () => ({ groupPhaseGameDuration: 12 })],
    ['andere Pause', () => ({ groupPhaseBreakDuration: 5 })],
    ['ein Feld weniger', () => ({ numberOfFields: 1 })],
    ['ein Feld mehr', () => ({ numberOfFields: 3 })],
    ['weniger Schiedsrichter als die Wahl', (t) => ({ refereeConfig: { ...t.refereeConfig!, numberOfReferees: 3 } })],
    ['anderer Schiedsrichter-Modus', (t) => ({ refereeConfig: { ...t.refereeConfig!, mode: 'teams' } })],
  ];

  it.each(faelle)('%s', (_name, aendern) => {
    const { tournament } = mitWahl();
    expect(handzuteilungen({ ...tournament, ...aendern(tournament) })).toEqual({ stale: 1, spiele: [] });
  });

  it('im Modus „Teams pfeifen“ zählt die Reihenfolge der Teams (die Nummer meint die Stelle in der Liste)', () => {
    const { tournament } = mitWahl('teams');
    expect(handzuteilungen({ ...tournament, teams: [...tournament.teams].reverse() }).spiele).toEqual([]);
  });
});

describe('@W3-036 Wahl ändern und zurücknehmen', () => {
  it('eine zweite Wahl für dasselbe Spiel ersetzt die erste, zurücknehmen lässt nichts liegen', () => {
    const tournament = basis();
    const plan = generateFullSchedule(tournament).allMatches;
    const eins = { ...tournament, refereeConfig: withHandReferee(tournament, plan, plan[3].id, 4) };
    const zwei = { ...eins, refereeConfig: withHandReferee(eins, plan, plan[3].id, 2) };
    expect(zwei.refereeConfig?.handAssignments?.map((h) => h.referee)).toEqual([2]);
    expect(withHandReferee(zwei, plan, plan[3].id, null)?.handAssignments).toEqual([]);
  });

  it('alte gespeicherte Einträge ohne passendes Spiel stören nicht und verschwinden aus dem Plan', () => {
    const tournament = { ...basis(), refereeConfig: { mode: 'organizer' as const, numberOfReferees: 2, manualAssignments: { weg: 2 } } };
    const schedule = generateFullSchedule(tournament);
    expect(schedule.refereeConfig?.manualAssignments).toEqual({});
    expect(schedule.staleHandReferees).toBe(0);
  });
});

describe('@W3-036 drei Runden: zwei Spiele derselben Paarung', () => {
  const runden = () => {
    const tournament = { ...basis(), numberOfFields: 1, numberOfRounds: 3, teams: basis().teams.slice(0, 4), numberOfTeams: 4 };
    const plan = generateFullSchedule(tournament).allMatches;
    const paar = (m: (typeof plan)[number]) => JSON.stringify([m.slotA, m.slotB]);
    const erstes = plan.find((m) => plan.some((o) => o.id !== m.id && paar(o) === paar(m)))!;
    const zweites = plan.find((o) => o.id !== erstes.id && paar(o) === paar(erstes))!;
    return { tournament, plan, erstes, zweites };
  };
  const waehle = (t: Tournament, plan: ReturnType<typeof runden>['plan'], id: string, sr: number | null): Tournament =>
    ({ ...t, refereeConfig: withHandReferee(t, plan, id, sr) });
  const gewaehlt = (t: Tournament) => {
    const schedule = generateFullSchedule(t);
    const manual = schedule.refereeConfig?.manualAssignments ?? {};
    return schedule.allMatches.filter((m) => m.id in manual).map((m) => [m.matchNumber, manual[m.id]]);
  };

  it('die zweite Wahl löscht die erste nicht', () => {
    const { tournament, plan, erstes, zweites } = runden();
    const beide = waehle(waehle(tournament, plan, erstes.id, 2), plan, zweites.id, 1);
    expect(gewaehlt(beide)).toEqual([[erstes.matchNumber, 2], [zweites.matchNumber, 1]]);
  });

  it('Zurücknehmen trifft nur das angetippte Spiel', () => {
    const { tournament, plan, erstes, zweites } = runden();
    const beide = waehle(waehle(tournament, plan, erstes.id, 2), plan, zweites.id, 1);
    expect(gewaehlt(waehle(beide, plan, zweites.id, null))).toEqual([[erstes.matchNumber, 2]]);
  });

  it('eine überholte Wahl derselben Paarung wird durch die neue ersetzt', () => {
    const { tournament, plan, erstes } = runden();
    const alt = waehle(tournament, plan, erstes.id, 2);
    const laenger = { ...alt, groupPhaseGameDuration: 12 };
    const neuerPlan = generateFullSchedule(laenger).allMatches;
    const spiel = neuerPlan.find((m) => m.matchNumber === erstes.matchNumber)!;
    const neu = waehle(laenger, neuerPlan, spiel.id, 1);
    expect(neu.refereeConfig?.handAssignments).toHaveLength(1);
    expect(generateFullSchedule(neu).staleHandReferees).toBe(0);
  });
});
