/**
 * @W4-052 – Kein anderer Spielplan der Gruppenphase ist in einem Punkt besser und in keinem schlechter
 * (Record 2026-09-27_wizard-zeitrahmen-fairness). Alle Werte zählt der Test selbst am erzeugten Plan
 * (10 Minuten Spielzeit, 2 Minuten Wechsel, Mindestpause 1 Zeitfenster).
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { generateFullSchedule } from '..';
import { TournamentCreationService } from '../../services/TournamentCreationService';
import type { ITournamentRepository } from '../../repositories/ITournamentRepository';
import type { Match, Team, Tournament } from '../../../types/tournament';
import { createMockTeams, createMockTournament } from '../../../test/factories';
import { testUuid } from '../../../test/testIds';
import {
  generateGreedyGroupPhaseSchedule,
  generateGroupPhaseSchedule,
  generateGroupPhaseScheduleWithReport,
  type GroupPhaseScheduleOptions,
} from '../fairScheduler';
import { preferTablePlan } from '../applyGroupPlanTable';
import { repeatRounds } from '../repeatRounds';
import { sucheBesserenPlan } from './besterGruppenplanSuche';
import { awayOf, homeAwayStats, homeOf, ordered, playedTimeline, scenarioOptions, signature, slotCount, teamIdsOf } from './roundsScenarioHelpers';

beforeAll(() => { vi.stubGlobal('window', { crypto: globalThis.crypto }); });
afterAll(() => { vi.unstubAllGlobals(); });

const optionen = (sizes: number[], fields: number, extra: Partial<GroupPhaseScheduleOptions> = {}): GroupPhaseScheduleOptions =>
  scenarioOptions(sizes, fields, { breakBetweenSlotsMinutes: 2, ...extra });

const slotOf = (m: Match): number => m.slot ?? m.round - 1;

function fensterJeTeam(matches: Match[]): number[][] {
  const jeTeam = new Map<string, number[]>();
  for (const m of ordered(matches)) {
    for (const id of [homeOf(m), awayOf(m)]) { jeTeam.set(id, [...(jeTeam.get(id) ?? []), slotOf(m)]); }
  }
  return [...jeTeam.values()];
}

const abstaende = (matches: Match[]): number[] => fensterJeTeam(matches).flatMap((s) => s.slice(1).map((x, i) => x - s[i]));

function werte(matches: Match[], ids: string[]): { fenster: number; abstand: number; unterschied: number; spreizung: number } {
  const mittel = fensterJeTeam(matches).map((s) => (s[s.length - 1] - s[0]) / (s.length - 1));
  return {
    fenster: slotCount(matches),
    abstand: Math.max(...abstaende(matches)),
    unterschied: playedTimeline(matches, ids).maxDiff,
    spreizung: Math.max(...mittel) - Math.min(...mittel),
  };
}

const seitenFolge = (matches: Match[]): number => Math.max(...[...homeAwayStats(matches).values()].map((s) => s.longestStreak));

/** Größter Unterschied eines Teams zwischen den benutzten Feldern. */
function feldUnterschied(matches: Match[], ids: string[]): number {
  const felder = [...new Set(matches.map((m) => m.field))];
  return Math.max(...ids.map((id) => {
    const je = felder.map((f) => matches.filter((m) => m.field === f && (homeOf(m) === id || awayOf(m) === id)).length);
    return Math.max(...je) - Math.min(...je);
  }));
}

const ZEILEN = [
  { teams: 5, felder: 2, fenster: 9, abstand: 4, unterschied: 1, spreizung: 2 / 3, feld: 2 },
  { teams: 5, felder: 3, fenster: 9, abstand: 4, unterschied: 1, spreizung: 2 / 3, feld: 2 },
  { teams: 6, felder: 2, fenster: 11, abstand: 3, unterschied: 2, spreizung: 0.25, feld: 3 },
  { teams: 6, felder: 3, fenster: 9, abstand: 2, unterschied: 1, spreizung: 0, feld: 1 },
  { teams: 7, felder: 2, fenster: 14, abstand: 3, unterschied: 1, spreizung: 0.6, feld: 4 },
  { teams: 7, felder: 3, fenster: 13, abstand: 4, unterschied: 1, spreizung: 0.4, feld: 3 },
  { teams: 7, felder: 4, fenster: 13, abstand: 4, unterschied: 1, spreizung: 0.4, feld: 3 },
  { teams: 8, felder: 2, fenster: 16, abstand: 4, unterschied: 1, spreizung: 1 / 3, feld: 1 },
  { teams: 8, felder: 3, fenster: 15, abstand: 3, unterschied: 1, spreizung: 1 / 3, feld: 3 },
];

describe('@W4-052 bester Spielplan für eine Gruppe mit 5 bis 8 Teams', () => {
  it.each(ZEILEN)('@W4-052 $teams Teams auf $felder Feldern: $fenster Fenster, Abstand $abstand, Unterschied $unterschied', (z) => {
    const base = optionen([z.teams], z.felder);
    const ids = teamIdsOf(base);
    const plan = generateGroupPhaseSchedule(base);
    const ist = werte(plan, ids);

    expect({ ...ist, spreizung: 0 }).toEqual({ fenster: z.fenster, abstand: z.abstand, unterschied: z.unterschied, spreizung: 0 });
    expect(ist.spreizung).toBeCloseTo(z.spreizung);
    expect(feldUnterschied(plan, ids)).toBe(z.feld);
    const paare = plan.map((m) => [homeOf(m), awayOf(m)].sort().join('-'));
    expect(paare).toHaveLength((z.teams * (z.teams - 1)) / 2);
    expect(new Set(paare).size).toBe(paare.length);
    for (let s = 0; s < ist.fenster; s++) {
      const imFenster = plan.filter((m) => slotOf(m) === s);
      const teams = imFenster.flatMap((m) => [homeOf(m), awayOf(m)]);
      expect(new Set(teams).size).toBe(teams.length);
      expect(new Set(imFenster.map((m) => m.field)).size).toBe(imFenster.length);
      expect(imFenster.every((m) => m.field >= 1 && m.field <= z.felder)).toBe(true);
    }
    expect(Math.min(...abstaende(plan))).toBeGreaterThanOrEqual(2);
    expect(seitenFolge(plan)).toBeLessThanOrEqual(2);
    for (const s of homeAwayStats(plan).values()) { expect(Math.abs(s.home - s.away)).toBeLessThanOrEqual(1); }
    const bisher = werte(generateGreedyGroupPhaseSchedule(base), ids);
    expect(ist.fenster).toBeLessThanOrEqual(bisher.fenster);
    expect(ist.abstand).toBeLessThanOrEqual(bisher.abstand);
    expect(ist.unterschied).toBeLessThanOrEqual(bisher.unterschied);
    expect(ist.spreizung).toBeLessThanOrEqual(bisher.spreizung + 1e-9);
  });

  it('@W4-052 6 Teams auf 2 Feldern: 11 Fenster (130 Min), längste Wartezeit 26 Min, Unterschied 2, Spreizung 0,25', () => {
    const base = optionen([6], 2);
    const ist = werte(generateGroupPhaseSchedule(base), teamIdsOf(base));
    expect(ist.fenster * 12 - 2).toBe(130);
    expect(ist.abstand * 12 - 10).toBe(26);
    expect(ist.unterschied).toBe(2);
    expect(ist.spreizung).toBeCloseTo(0.25);
  });

  it('@W4-052 6 Teams auf 2 Feldern: vollständige Suche findet keinen Plan, der besser ist und nirgends schlechter', () => {
    expect(sucheBesserenPlan({ fenster: 11, abstand: 3, unterschied: 2, spreizung: 0.25 })).toBeNull();
  }, 60_000);

  it('@W4-052 die Suche findet einen besseren Plan, wo es ihn gibt (gegen den bisherigen 13/5/3/0,5)', () => {
    expect(sucheBesserenPlan({ fenster: 13, abstand: 5, unterschied: 3, spreizung: 0.5 })).not.toBeNull();
  }, 60_000);
});

describe('@W4-052 Eröffnung durch den Veranstalter ändert die Werte nicht', () => {
  it.each(ZEILEN)('@W4-052 @W4-042 $teams Teams auf $felder Feldern: jedes Team als Veranstalter', (z) => {
    const base = optionen([z.teams], z.felder);
    const ids = teamIdsOf(base);
    const ohne = werte(generateGroupPhaseSchedule(base), ids);
    for (const id of ids) {
      const { matches, notices } = generateGroupPhaseScheduleWithReport({ ...base, hostTeamIds: [id] });
      const first = ordered(matches)[0];
      expect([homeOf(first), first.field]).toEqual([id, 1]);
      expect(werte(matches, ids)).toEqual(ohne);
      expect(notices.filter((n) => n.kind === 'hostOpeningCosts')).toEqual([]);
    }
  });
});

describe('@W4-052 Gegenbeispiele: außerhalb der Tabelle bleibt der bisherige Plan', () => {
  it.each([
    { fall: 'Mindestpause 0', base: optionen([6], 2, { minRestSlotsPerTeam: 0 }) },
    { fall: 'Mindestpause 2', base: optionen([6], 2, { minRestSlotsPerTeam: 2 }) },
    { fall: '8 Teams auf 4 Feldern', base: optionen([8], 4) },
    { fall: '9 Teams auf 2 Feldern', base: optionen([9], 2) },
    { fall: '2 Gruppen zu je 4 Teams auf 2 Feldern', base: optionen([4, 4], 2) },
  ])('$fall', ({ base }) => {
    expect(signature(generateGroupPhaseSchedule(base))).toBe(signature(generateGreedyGroupPhaseSchedule(base)));
  });

  it('6 Teams mit Spieldauer 0 wirft weiter denselben Fehler', () => {
    const base = optionen([6], 2, { slotDurationMinutes: 0 });
    const fehler = (lauf: () => unknown): string => {
      try { lauf(); } catch (error) { return (error as Error).message; }
      return 'kein Fehler';
    };
    const bisher = fehler(() => generateGreedyGroupPhaseSchedule(base));
    expect(bisher).not.toBe('kein Fehler');
    expect(fehler(() => generateGroupPhaseSchedule(base))).toBe(bisher);
  });
});

describe('@W4-052 preferTablePlan: nie schlechter als bisher', () => {
  const base = optionen([6], 3);
  const bisher = generateGreedyGroupPhaseSchedule(base);
  const neu = generateGroupPhaseSchedule(base);
  const laenger = neu.map((m) => (slotOf(m) === 8 ? { ...m, slot: 9, round: 10 } : m));

  it('schlechter in einem Wert → falsch, auch wenn bisher dreimal dieselbe Seite vorkommt', () => {
    expect(seitenFolge(bisher)).toBe(3);
    expect(preferTablePlan(bisher, laenger, 1)).toBe(false);
  });

  it('gleiche Werte und Seite höchstens 2× → falsch', () => {
    expect(preferTablePlan(neu, neu, 1)).toBe(false);
  });

  it('gleiche Werte, bisher dreimal dieselbe Seite → wahr', () => {
    expect(werte(neu, teamIdsOf(base))).toEqual(werte(bisher, teamIdsOf(base)));
    expect(preferTablePlan(bisher, neu, 1)).toBe(true);
  });
});

describe('@W4-052 mit mehreren Runden und Finalrunde', () => {
  const grund = { groupPhaseGameDuration: 10, groupPhaseBreakDuration: 2, minRestSlots: 1, finalsConfig: { preset: 'none' as const }, finals: { final: false, thirdPlace: false, fifthSixth: false, seventhEighth: false } };

  it('@W4-052 @TM-152 6 Teams auf 2 Feldern, 2 Runden: höchstens 23 Fenster, mindestens 14 Minuten Pause, Seiten getauscht', () => {
    const teams = createMockTeams(6, 1);
    const turnier = (rounds: number): Tournament => createMockTournament({
      ...grund, teams, numberOfTeams: 6, numberOfGroups: 1, numberOfFields: 2, groupSystem: 'roundRobin', numberOfRounds: rounds,
    });
    const eine = generateFullSchedule(turnier(1)).allMatches;
    const zwei = generateFullSchedule(turnier(2)).allMatches;
    const lage = (m: (typeof zwei)[number]): string => `${m.slot}:${m.field}:${m.homeTeam}-${m.awayTeam}`;

    expect(slotCount(eine as unknown as Match[])).toBe(11);
    expect(zwei).toHaveLength(30);
    expect(Math.max(...zwei.map((m) => m.slot ?? 0)) + 1).toBeLessThanOrEqual(23);
    const runde1 = zwei.filter((m) => (m.slot ?? 0) < 11);
    expect(runde1.map(lage).sort()).toEqual(eine.map(lage).sort());
    const runde2 = zwei.filter((m) => (m.slot ?? 0) >= 11);
    expect(runde2.map((m) => `${m.awayTeam}-${m.homeTeam}`).sort()).toEqual(runde1.map((m) => `${m.homeTeam}-${m.awayTeam}`).sort());
    for (const team of teams) {
      const spiele = zwei.filter((m) => m.originalTeamA === team.id || m.originalTeamB === team.id)
        .sort((a, b) => a.startTime.getTime() - b.startTime.getTime());
      expect(spiele).toHaveLength(10);
      spiele.slice(1).forEach((m, i) => {
        expect((m.startTime.getTime() - spiele[i].endTime.getTime()) / 60_000).toBeGreaterThanOrEqual(14);
      });
    }
  });

  /** Spielplan wie in der App (Rundenzahl aus dem Turnier) und derselbe ohne Tabelle, als Lage je Spiel. */
  const mitRunden = (size: number, fields: number, rounds: number): { app: string[]; ohneTabelle: string[]; fenster: number } => {
    const teams = createMockTeams(size, 1);
    const turnier = createMockTournament({
      ...grund, teams, numberOfTeams: size, numberOfGroups: 1, numberOfFields: fields, groupSystem: 'roundRobin', numberOfRounds: rounds,
    });
    const app = generateFullSchedule(turnier).allMatches;
    const base = optionen([size], fields, { groups: new Map([['all', teams]]) });
    const bisher = repeatRounds(generateGreedyGroupPhaseSchedule(base), rounds, {
      minRestSlots: 1, slotDurationMinutes: 10, breakBetweenSlotsMinutes: 2, startTime: base.startTime,
    });
    return {
      app: app.map((m) => `${m.slot}:${m.field}:${m.originalTeamA}-${m.originalTeamB}`).sort(),
      ohneTabelle: bisher.map((m) => `${slotOf(m)}:${m.field}:${homeOf(m)}-${awayOf(m)}`).sort(),
      fenster: Math.max(...app.map((m) => m.slot ?? 0)) + 1,
    };
  };

  it.each([[5, 2], [5, 3], [7, 2]].flatMap(([size, fields]) => [2, 3].map((rounds) => ({ size, fields, rounds }))))(
    '@W4-052 $size Teams auf $fields Feldern, $rounds Runden: Plan wie bisher, weil die Tabelle über die Runden schlechter wäre',
    ({ size, fields, rounds }) => {
      const { app, ohneTabelle } = mitRunden(size, fields, rounds);
      expect(app).toEqual(ohneTabelle);
    },
  );

  it.each([{ size: 6, fields: 2, fenster: 23 }, { size: 8, fields: 3, fenster: 31 }])(
    '@W4-052 $size Teams auf $fields Feldern, 2 Runden: der Zeitgewinn der Tabelle bleibt ($fenster Fenster)',
    ({ size, fields, fenster }) => {
      const plan = mitRunden(size, fields, 2);
      expect(plan.fenster).toBe(fenster);
      expect(plan.app).not.toEqual(plan.ohneTabelle);
    },
  );

  it.each([[5, 2], [7, 2]])('@W4-052 %i Teams auf %i Feldern, 1 Runde: es gilt weiter die Tabelle', (size, fields) => {
    const plan = mitRunden(size, fields, 1);
    expect(plan.app).not.toEqual(plan.ohneTabelle);
  });

  it('@W4-052 @W4-026:teil Finalrunde beginnt 14 statt 5 Minuten nach dem letzten Gruppenspiel des besten Plans (Mindestpause 1)', async () => {
    const teams: Team[] = [1, 2, 3, 4, 5, 6].map((n) => ({ id: testUuid(n), name: `Team ${n}`, group: 'A' }));
    const published = await new TournamentCreationService({ save: vi.fn(() => Promise.resolve()) } as unknown as ITournamentRepository).publish({
      title: 'Hallencup Nord', date: '2026-11-14', timeSlot: '10:00', numberOfFields: 2, numberOfTeams: 6, numberOfGroups: 1,
      groupSystem: 'groupsAndFinals', groupPhaseGameDuration: 10, groupPhaseBreakDuration: 2, minRestSlots: 1,
      finalsConfig: { preset: 'top-4' }, breakBetweenPhases: 5, teams,
    });
    const { allMatches } = generateFullSchedule(published);
    const gruppe = allMatches.filter((m) => m.phase === 'groupStage');
    const ende = Math.max(...gruppe.map((m) => m.endTime.getTime()));
    const finale = allMatches.filter((m) => m.phase !== 'groupStage');

    expect(gruppe).toHaveLength(15);
    expect(Math.max(...gruppe.map((m) => m.slot ?? 0)) + 1).toBe(11);
    expect(finale.length).toBeGreaterThan(0);
    expect((Math.min(...finale.map((m) => m.startTime.getTime())) - ende) / 60_000).toBe(14); // @W4-026, ergänzt 2026-12-26
  });
});
