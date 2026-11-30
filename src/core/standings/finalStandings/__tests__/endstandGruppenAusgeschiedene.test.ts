/**
 * In der Gruppenphase Ausgeschiedene im Endstand mit Finalrunde (B5b Fixrunde 1, Record `2026-10-01_endstand-und-torschuetzen`):
 * @ET-010 (Gruppenplatz zuerst), @ET-017 (ungleiche Spielzahl: je Spiel), @ET-018 (Gleichstand über Gruppen teilt den Platz),
 * @ET-019 (Platzziffern nach geteiltem Platz); dazu das Gegenbeispiel Altdaten ohne bekannte Runde. Aus dem Gherkin abgeleitet.
 */
import { describe, expect, it } from 'vitest';
import type { Match, Team, Tournament } from '../../../../types/tournament';
import { createMockPlacementLogic, createMockTournament } from '../../../../test/factories';
import { testUuid, vs } from '../../../../test/matchSlotFixtures';
import { computeFinalStandings, placeNumbersValid } from '..';
import { H, RECORD_KO, finale, hallencup, koMatch, platz3, semi1, semi2, type GroupResult, type KoGame } from './hallencupKit';

const placesByName = (t: Tournament): Record<string, number> =>
  Object.fromEntries(computeFinalStandings(t).ranking.map((row) => [row.teamName, row.place]));
const allPlaces = (t: Tournament): number[] => computeFinalStandings(t).ranking.map((row) => row.place);

/** Gruppe B für @ET-018/@ET-019: Ufer wird Dritter mit 4 Punkten, +1, 5 Toren aus 3 Spielen – wie West (Dritter A). */
const GROUP_B_UFER_WIE_WEST: readonly GroupResult[] = [
  ['mitte', 'berg', 0, 1], ['mitte', 'ufer', 2, 0], ['mitte', 'tal', 3, 0], ['berg', 'ufer', 1, 1], ['berg', 'tal', 2, 0], ['ufer', 'tal', 4, 1],
];

describe('@ET-018 Trennt die Wertungsreihenfolge zwei Teams nicht, teilen sie sich den Platz (Lage G1)', () => {
  const t = hallencup({ groupB: GROUP_B_UFER_WIE_WEST, ko: [...RECORD_KO] });

  it('Lage stimmt: West (Dritter A) und Ufer (Dritter B) je 4 Punkte, Tordifferenz +1, 5 Tore, 3 Spiele', () => {
    const values = computeFinalStandings(t).ranking.filter((row) => row.teamName === 'TSV West' || row.teamName === 'VfB Ufer').map((row) => row.tableValues);
    expect(values).toEqual([
      { games: 3, goalsFor: 5, goalsAgainst: 4, goalDiff: 1, points: 4 },
      { games: 3, goalsFor: 5, goalsAgainst: 4, goalDiff: 1, points: 4 },
    ]);
  });

  it('@ET-018 West und Ufer stehen beide auf Platz 5, dahinter Platz 7 und 8; der Endstand ist fest, die App verlangt keine Entscheidung', () => {
    const result = computeFinalStandings(t);
    expect(result.state).toBe('complete');
    expect(placesByName(t)).toMatchObject({ 'TSV West': 5, 'VfB Ufer': 5 });
    expect(allPlaces(t)).toEqual([1, 2, 3, 4, 5, 5, 7, 8]);
    expect(placeNumbersValid(allPlaces(t))).toBe(true);
  });

  it('@ET-018 Gegenbeispiel: schon ein Tor mehr für Ufer trennt (Ufer 5, West 6)', () => {
    const mehr = hallencup({ groupB: [...GROUP_B_UFER_WIE_WEST.slice(0, 5), ['ufer', 'tal', 5, 1]], ko: [...RECORD_KO] });
    expect(placesByName(mehr)).toMatchObject({ 'VfB Ufer': 5, 'TSV West': 6 });
    expect(allPlaces(mehr)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });
});

describe('@ET-019 Nach einem geteilten Platz werden so viele Plätze übersprungen, wie Teams ihn teilen', () => {
  it('@ET-019 Zeile „TSV West und VfB Ufer (beide Dritter)“: 5, 5, 7, 8', () => {
    const t = hallencup({ groupB: GROUP_B_UFER_WIE_WEST, ko: [...RECORD_KO] });
    expect(placesByName(t)).toMatchObject({ 'TSV West': 5, 'VfB Ufer': 5 });
    expect(allPlaces(t).slice(4)).toEqual([5, 5, 7, 8]);
  });

  it('@ET-019 Zeile „TuS Tal und SC Ost (beide Vierter)“: West 5, Ufer 6, Tal 7, Ost 7', () => {
    // Tal und Ost: je 0 Punkte, 1:8 Tore in 3 Spielen.
    const groupB: readonly GroupResult[] = [
      ['mitte', 'berg', 2, 1], ['mitte', 'ufer', 3, 0], ['mitte', 'tal', 3, 0], ['berg', 'ufer', 2, 1], ['berg', 'tal', 3, 0], ['ufer', 'tal', 2, 1],
    ];
    const t = hallencup({ groupB, ko: [...RECORD_KO] });
    expect(placesByName(t)).toMatchObject({ 'TSV West': 5, 'VfB Ufer': 6, 'TuS Tal': 7, 'SC Ost': 7 });
    expect(allPlaces(t)).toEqual([1, 2, 3, 4, 5, 6, 7, 7]);
    expect(computeFinalStandings(t).state).toBe('complete');
  });

  it('@ET-019 Gegenbeispiel: gleiche Werte über verschiedene Gruppenplätze (Dritter gegen Vierter) teilen keinen Platz', () => {
    // Ost (Vierter A) mit denselben Werten wie ein Dritter: der Gruppenplatz geht vor, Ost steht hinter allen Dritten.
    const t = hallencup({ groupB: GROUP_B_UFER_WIE_WEST, ko: [...RECORD_KO] });
    const rows = computeFinalStandings(t).ranking;
    expect(rows.find((row) => row.teamName === 'SC Ost')?.place).toBeGreaterThan(rows.find((row) => row.teamName === 'VfB Ufer')?.place ?? 99);
  });
});

describe('@ET-017 Bei ungleicher Spielzahl wird je Spiel gerechnet', () => {
  it('@ET-017 (Lage G2) Ufer 3 Punkte aus 2 Spielen (1,50) steht vor West 4 aus 3 (1,33): Ufer 5, West 6', () => {
    // Das Spiel Berg – Ufer wird „nicht ausgetragen“ beendet: es zählt nicht, Ufer hat 2 Spiele.
    const base = hallencup({
      groupB: [['mitte', 'berg', 2, 1], ['mitte', 'ufer', 3, 0], ['mitte', 'tal', 3, 0], ['berg', 'ufer', 0, 0], ['berg', 'tal', 2, 1], ['ufer', 'tal', 2, 1]],
      ko: [...RECORD_KO],
    });
    const t: Tournament = { ...base, matches: base.matches.map((m) => (m.id === 'gB4' ? { ...m, matchStatus: 'skipped' as const, scoreA: undefined, scoreB: undefined } : m)) };
    const ufer = computeFinalStandings(t).ranking.find((row) => row.teamName === 'VfB Ufer');
    expect(ufer?.tableValues).toMatchObject({ games: 2, points: 3 });
    expect(placesByName(t)).toMatchObject({ 'VfB Ufer': 5, 'TSV West': 6 });
    expect(computeFinalStandings(t).state).toBe('complete');
  });

  it('@ET-017 Gegenbeispiel: ohne ausgefallenes Spiel (beide 3 Spiele) führt die höhere Punktzahl: West 4 vor Ufer 3', () => {
    expect(placesByName(hallencup({ ko: [...RECORD_KO] }))).toMatchObject({ 'TSV West': 5, 'VfB Ufer': 6 });
  });

  describe('Gruppe A zu 5 Teams, Gruppe B zu 4 Teams (9 Teams), Spiel um Platz 3 als einziges Platzierungsspiel', () => {
    const ID = { ...H, hafen: testUuid(948) } as const;
    type Key9 = keyof typeof ID;
    const NAME9: Record<Key9, string> = {
      nord: 'FC Nord', sued: 'SV Süd', west: 'TSV West', ost: 'SC Ost', hafen: 'SV Hafen', mitte: 'SG Mitte', berg: 'DJK Berg', ufer: 'VfB Ufer', tal: 'TuS Tal',
    };
    const GROUP9: Record<Key9, string> = {
      nord: 'A', sued: 'A', west: 'A', ost: 'A', hafen: 'A', mitte: 'B', berg: 'B', ufer: 'B', tal: 'B',
    };
    const teams: Team[] = (Object.keys(ID) as Key9[]).map((key) => ({ id: ID[key], name: NAME9[key], group: GROUP9[key] }));
    const spiele = (group: 'A' | 'B', first: number, results: ReadonlyArray<readonly [Key9, Key9, number, number]>): Match[] =>
      results.map(([x, y, a, b], i) => ({
        id: `g${group}${String(i + 1)}`, round: first + i, field: 1, ...vs(ID[x], ID[y]), group, matchStatus: 'finished' as const, scoreA: a, scoreB: b,
      }));
    // A: Nord 10, Süd 7, West 5 (4 Spiele, 1,25), Hafen 4 (4 Spiele, 1,00), Ost 1 (4 Spiele). B: Mitte 9, Berg 4, Ufer 4 (3 Spiele, 1,33), Tal 0.
    const gruppeA = spiele('A', 1, [
      ['nord', 'sued', 1, 0], ['nord', 'west', 1, 1], ['nord', 'ost', 1, 0], ['nord', 'hafen', 1, 0],
      ['sued', 'west', 1, 1], ['sued', 'ost', 1, 0], ['sued', 'hafen', 1, 0],
      ['west', 'ost', 1, 0], ['west', 'hafen', 0, 1], ['ost', 'hafen', 1, 1],
    ]);
    const gruppeB = spiele('B', 11, [
      ['mitte', 'berg', 1, 0], ['mitte', 'ufer', 1, 0], ['mitte', 'tal', 1, 0], ['berg', 'ufer', 1, 1], ['berg', 'tal', 3, 0], ['ufer', 'tal', 1, 0],
    ]);
    const ko: KoGame[] = [semi1({ score: [2, 1] }), semi2({ score: [3, 0] }), platz3({ score: [2, 0] }), finale({ score: [1, 0] })];
    const t: Tournament = createMockTournament({
      teams, matches: [...gruppeA, ...gruppeB, ...ko.map((game, i) => koMatch(game, 17 + i))],
      groupSystem: 'groupsAndFinals', numberOfGroups: 2, placementLogic: createMockPlacementLogic(),
    });

    it('@ET-017 Gruppenplatz zuerst, dann je Spiel: 5 Ufer (Dritter B, 1,33), 6 West (Dritter A, 1,25 – trotz mehr Punkten), 7 Hafen, 8 Tal, 9 Ost', () => {
      const result = computeFinalStandings(t);
      expect(result.ranking.map((row) => [row.teamName, row.place])).toEqual([
        ['FC Nord', 1], ['SG Mitte', 2], ['DJK Berg', 3], ['SV Süd', 4], ['VfB Ufer', 5], ['TSV West', 6], ['SV Hafen', 7], ['TuS Tal', 8], ['SC Ost', 9],
      ]);
      expect(result.state).toBe('complete');
      expect(result.ranking.find((row) => row.teamName === 'TSV West')?.tableValues).toMatchObject({ games: 4, points: 5 });
      expect(result.ranking.find((row) => row.teamName === 'VfB Ufer')?.tableValues).toMatchObject({ games: 3, points: 4 });
    });

    it('@ET-017 Gegenbeispiel: Hafen (Vierter A, 1,00 je Spiel) steht hinter West, obwohl er je Spiel mehr hat als Tal (Vierter B, 0,00) – und vor Ost (Fünfter)', () => {
      const places = placesByName(t);
      expect(places['SV Hafen']).toBeGreaterThan(places['TSV West']);
      expect(places['SV Hafen']).toBeLessThan(places['SC Ost']);
    });
  });
});

describe('Altdaten: K.-o.-Spiel ohne Platzierungsart und ohne bekannte Runde', () => {
  it('Halbfinale ohne `phase` (Altdaten) → Endstand bleibt vorläufig, der Verlierer wird nicht still als „Gruppenplatz“ gewertet', () => {
    const base = hallencup({ ko: [...RECORD_KO] });
    const t: Tournament = { ...base, matches: base.matches.map((m) => (m.id === 'hf1' ? { ...m, phase: undefined } : m)) };
    expect(computeFinalStandings(t).state).toBe('provisional');
  });

  it('Gegenbeispiel: mit bekannter Runde (phase semifinal) ist derselbe Endstand fest', () => {
    expect(computeFinalStandings(hallencup({ ko: [...RECORD_KO] })).state).toBe('complete');
  });
});
