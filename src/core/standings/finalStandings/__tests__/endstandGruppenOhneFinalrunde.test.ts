/**
 * Mehrere Gruppen ohne Finalrunde (A5-1, Record `2026-10-01_endstand-und-torschuetzen`, Befund
 * C-ENDSTAND-GRUPPEN-OHNE-FINALRUNDE): @ET-061, @ET-062, @ET-063, @ET-064, @ET-067. Erwartungen aus dem Gherkin.
 */
import { describe, expect, it } from 'vitest';
import type { Tournament } from '../../../../types/tournament';
import { testUuid, vs } from '../../../../test/matchSlotFixtures';
import { buildFinalStandingsSnapshot } from '../../../services/finishPreparation';
import { computeFinalStandings, placeNumbersValid } from '..';
import { completeGroup, decide, placed } from './finalStandingsKit';
import { H } from './hallencupKit';
import { abgeschlossen, DREIER, freieGruppen, geteilterErster, VIERER, west } from './gruppenOhneFinalrundeKit';

const platzVon = (t: Tournament, name: string): number =>
  computeFinalStandings(t).ranking.find((row) => row.teamName === name)?.place ?? Number.NaN;
const state = (t: Tournament) => computeFinalStandings(t).state;
const offen = (t: Tournament, matchId: string): Tournament => ({
  ...t, matches: t.matches.map((m) => (m.id === matchId ? { ...m, matchStatus: 'scheduled' as const, scoreA: undefined, scoreB: undefined } : m)),
});

describe('@ET-061 Zwei Gruppen ohne Finalrunde: zuerst der Gruppenplatz, dann die Wertung je Spiel', () => {
  const t = abgeschlossen(west());

  it('@ET-061 der Endstand ist fest: Mitte, Nord, Süd, Berg, West, Ufer, Tal, Ost auf 1 bis 8', () => {
    expect(state(t)).toBe('complete');
    expect(placed(computeFinalStandings(t).ranking)).toEqual([
      ['SG Mitte', 1], ['FC Nord', 2], ['SV Süd', 3], ['DJK Berg', 4], ['TSV West', 5], ['VfB Ufer', 6], ['TuS Tal', 7], ['SC Ost', 8],
    ]);
  });

  it('@ET-061 Herkunft je Platz wie im Record (Erster Gruppe B, Erster Gruppe A, …)', () => {
    expect(computeFinalStandings(t).ranking.map((row) => row.origin)).toEqual(
      ([['B', 1], ['A', 1], ['A', 2], ['B', 2], ['A', 3], ['B', 3], ['B', 4], ['A', 4]] as const)
        .map(([group, place]) => ({ kind: 'groupPlace', group, place })),
    );
  });

  it('@ET-061 der Abschluss gelingt: der zu speichernde Endstand ist derselbe', () => {
    const built = buildFinalStandingsSnapshot(t, { engineEventsById: new Map(), appVersion: 'test', computedAt: '2026-11-28T12:00:00.000+00:00' });
    expect(built.ok && built.snapshot.ranking).toEqual(computeFinalStandings(t).ranking);
  });
});

describe('@ET-062 Ohne Finalrunde entscheiden Punkte allein nicht', () => {
  it('@ET-062 Zeile 1: SG Mitte (Erster B, 5 Punkte) steht vor SV Süd (Zweiter A, 6 Punkte)', () => {
    const t = abgeschlossen(west({
      groupB: [['mitte', 'berg', 1, 1], ['mitte', 'ufer', 1, 1], ['mitte', 'tal', 2, 0], ['berg', 'ufer', 1, 1], ['berg', 'tal', 0, 0], ['ufer', 'tal', 0, 1]],
    }));
    expect(state(t)).toBe('complete');
    expect(platzVon(t, 'SG Mitte')).toBeLessThan(platzVon(t, 'SV Süd'));
  });

  it('@ET-062 Zeile 2: Mitte (7 aus 3) steht vor Nord (Erster einer Fünfergruppe, 9 aus 4)', () => {
    const base = west({ groupB: [['mitte', 'berg', 2, 0], ['mitte', 'ufer', 1, 0], ['mitte', 'tal', 0, 0], ['berg', 'ufer', 1, 0], ['berg', 'tal', 1, 0], ['ufer', 'tal', 1, 0]] });
    const fuenfter = { id: testUuid(960), name: 'SV Fünf', group: 'A' };
    const gruppeA = ([
      ['nord', 'west', 1, 0], ['nord', 'sued', 0, 1], ['nord', 'ost', 2, 0], ['sued', 'west', 0, 0], ['sued', 'ost', 1, 1],
      ['west', 'ost', 1, 0],
    ] as const).map(([x, y, a, b], i) => ({ id: `gA${String(i + 1)}`, x: H[x], y: H[y], a, b }));
    const gegenFuenf = ([['nord', 2, 0], ['sued', 1, 0], ['west', 1, 0], ['ost', 0, 0]] as const)
      .map(([x, a, b], i) => ({ id: `gA${String(i + 7)}`, x: H[x], y: fuenfter.id, a, b }));
    const t = abgeschlossen({
      ...base,
      teams: [...base.teams, fuenfter],
      matches: [
        ...base.matches.filter((m) => m.group === 'B'),
        ...[...gruppeA, ...gegenFuenf].map((m, i) => ({ id: m.id, round: i + 1, field: 1, ...vs(m.x, m.y), group: 'A', matchStatus: 'finished' as const, scoreA: m.a, scoreB: m.b })),
      ],
    });
    const nord = computeFinalStandings(t).ranking.find((row) => row.teamName === 'FC Nord');
    expect(nord?.tableValues).toMatchObject({ games: 4, points: 9 });
    expect(nord?.origin).toEqual({ kind: 'groupPlace', group: 'A', place: 1 });
    expect(platzVon(t, 'SG Mitte')).toBe(1);
    expect(platzVon(t, 'FC Nord')).toBe(2);
  });
});

describe('@ET-063 Ein in der Gruppe geteilter Platz bleibt ohne Finalrunde geteilt', () => {
  it('@ET-063 Ufer 5, West und Ost beide 6, Tal 8; fest', async () => {
    const basis = {
      ...west({
        groupA: [['nord', 'sued', 2, 0], ['nord', 'west', 1, 0], ['nord', 'ost', 1, 0], ['sued', 'west', 1, 0], ['sued', 'ost', 1, 0], ['west', 'ost', 0, 0]],
        groupB: [['mitte', 'berg', 2, 0], ['mitte', 'ufer', 0, 0], ['mitte', 'tal', 1, 1], ['berg', 'ufer', 1, 0], ['berg', 'tal', 1, 0], ['ufer', 'tal', 1, 0]],
      }),
      placementsToPlayOut: [1, 2],
    };
    const paar = [H.west, H.ost];
    const entschieden = await decide(basis, { groupId: 'A', teamIds: paar, order: paar, kind: 'shared' });
    const t = completeGroup(completeGroup(entschieden, 'A'), 'B');
    expect(state(t)).toBe('complete');
    expect([platzVon(t, 'VfB Ufer'), platzVon(t, 'TSV West'), platzVon(t, 'SC Ost'), platzVon(t, 'TuS Tal')]).toEqual([5, 6, 6, 8]);
    expect(placeNumbersValid(computeFinalStandings(t).ranking.map((row) => row.place))).toBe(true);
  });
});

describe('@ET-064 Solange etwas offen ist, bleibt der Endstand vorläufig', () => {
  const t = completeGroup(offen(west(), 'gB3'), 'A');

  it('@ET-064 Gruppe A abgeschlossen, in B ein Spiel offen → vorläufig, nichts wird gespeichert', () => {
    expect(state(t)).toBe('provisional');
    const built = buildFinalStandingsSnapshot(t, { engineEventsById: new Map(), appVersion: 'test', computedAt: '2026-11-28T12:00:00.000+00:00' });
    expect(built).toMatchObject({ ok: false, blocker: { code: 'PROVISIONAL' } });
  });

  it('@ET-064 Gegenbeispiel: nach dem Spiel und dem Abschluss beider Gruppen ist er fest', () => {
    expect(state(abgeschlossen(west()))).toBe('complete');
  });

  it('@ET-064 Ergebnis nach dem Gruppenabschluss geändert (veraltet) → wieder vorläufig', () => {
    const fertig = abgeschlossen(west());
    const veraltet = { ...fertig, groupCompletions: fertig.groupCompletions?.map((c) => (c.groupId === 'B' ? { ...c, stale: true } : c)) };
    expect(state(veraltet)).toBe('provisional');
  });

  it('@ET-064 die Tabelle weicht vom Gruppenabschluss ab (Ergebnis geändert, noch nicht als veraltet gemeldet) → vorläufig', () => {
    const fertig = abgeschlossen(west());
    const korrigiert = { ...fertig, matches: fertig.matches.map((m) => (m.id === 'gB1' ? { ...m, scoreA: 0, scoreB: 5 } : m)) };
    expect(state(korrigiert)).toBe('provisional');
  });

  it('@ET-064 eine Gruppe ohne Spiele oder ein Team ohne Gruppe: vorläufig, kein Team verschwindet', () => {
    const fertig = abgeschlossen(west());
    const ohneSpieleB = { ...fertig, matches: fertig.matches.filter((m) => m.group !== 'B'), groupCompletions: fertig.groupCompletions?.filter((c) => c.groupId === 'A') };
    expect(state(ohneSpieleB)).toBe('provisional');
    expect(computeFinalStandings(ohneSpieleB).ranking).toHaveLength(8);
    const ohneGruppe = { ...fertig, teams: [...fertig.teams, { id: testUuid(961), name: 'SV Neu' }] };
    expect(state(ohneGruppe)).toBe('provisional');
    expect(computeFinalStandings(ohneGruppe).ranking.map((row) => row.teamName)).toContain('SV Neu');
    expect(computeFinalStandings(ohneGruppe).ranking).toHaveLength(9);
  });

  it('@ET-064 offener Gleichstand in einer Gruppe wird auch vorläufig nie still geteilt', () => {
    // A: West und Ost trennt nichts (offen, keine Entscheidung).
    const t2 = west({
      groupA: [['nord', 'sued', 2, 0], ['nord', 'west', 1, 0], ['nord', 'ost', 1, 0], ['sued', 'west', 1, 0], ['sued', 'ost', 1, 0], ['west', 'ost', 0, 0]],
      groupB: [['mitte', 'berg', 2, 0], ['mitte', 'ufer', 1, 0], ['mitte', 'tal', 1, 0], ['berg', 'ufer', 1, 0], ['berg', 'tal', 1, 0], ['ufer', 'tal', 0, 0]],
    });
    const places = computeFinalStandings(t2).ranking.filter((row) => row.teamName === 'TSV West' || row.teamName === 'SC Ost').map((row) => row.place);
    expect(new Set(places).size).toBe(2);
  });

  it('@ET-064 ein offen gleichstehendes Team teilt auch mit einem gleichen Team einer anderen Gruppe keinen Platz', () => {
    // A3 und A4 trennt nichts (offen); B3 hat dieselben Werte je Spiel (1 Punkt, 0:3 Tore) und steht in seiner Gruppe fest.
    const rows = computeFinalStandings(freieGruppen([
      { group: 'A', size: 4, results: '1-2 2:0; 1-3 2:0; 1-4 2:0; 2-3 1:0; 2-4 1:0; 3-4 0:0' },
      { group: 'B', size: 4, results: '1-2 2:0; 1-3 2:0; 1-4 3:0; 2-3 1:0; 2-4 1:0; 3-4 0:0' },
    ])).ranking;
    const thirds = rows.filter((row) => row.origin.kind === 'groupPlace' && row.origin.place === 3);
    // Gruppendritte sind A3, A4 (offen gleich) und B3 – drei verschiedene Plätze.
    expect(thirds.map((row) => row.teamName).sort()).toEqual(['A3', 'A4', 'B3']);
    expect(new Set(thirds.map((row) => row.place)).size).toBe(3);
  });
});

describe('@ET-067 Zwei völlig gleiche Gruppenerste teilen Platz 1', () => {
  const t = geteilterErster();

  it('@ET-067 FC Nord und SG Mitte auf 1, der beste Zweite auf 3; fest, ohne Entscheidung', () => {
    expect(state(t)).toBe('complete');
    expect([platzVon(t, 'FC Nord'), platzVon(t, 'SG Mitte')]).toEqual([1, 1]);
    expect(placed(computeFinalStandings(t).ranking).slice(2, 3)).toEqual([['SV Süd', 3]]);
    expect(t.standingDecisions ?? []).toEqual([]);
    expect(placeNumbersValid(computeFinalStandings(t).ranking.map((row) => row.place))).toBe(true);
  });

  it('@ET-067 drei Gruppen (4, 4, 3 Teams), alle Ersten gleich: 1, 1, 1, dann 4; 11 Teams genau einmal', () => {
    // Je Spiel gleich: Sieger jeweils 3 Punkte und +2 Tore.
    const drei = abgeschlossen(freieGruppen([
      { group: 'A', size: 4, results: VIERER }, { group: 'B', size: 4, results: VIERER }, { group: 'C', size: 3, results: DREIER },
    ]));
    const rows = computeFinalStandings(drei).ranking;
    expect(state(drei)).toBe('complete');
    expect(rows.slice(0, 4).map((row) => row.place)).toEqual([1, 1, 1, 4]);
    expect(rows.slice(0, 3).map((row) => row.teamName).sort()).toEqual(['A1', 'B1', 'C1']);
    expect(new Set(rows.map((row) => row.teamId)).size).toBe(11);
    expect(rows).toHaveLength(11);
    // ungleich große Gruppen: der Vierte steht hinter allen Dritten
    expect(rows.slice(-2).map((row) => row.origin)).toEqual([expect.objectContaining({ place: 4 }), expect.objectContaining({ place: 4 })]);
  });
});

describe('@ET-064 Teams ohne gewertetes Spiel', () => {
  // Anforderung geändert (@ET-087, 29.12.2026): zwei Teams ohne gewertetes Spiel teilen jetzt den Platz.
  it('stehen hinter den übrigen mit demselben Gruppenplatz; untereinander teilen sie (@ET-087)', () => {
    const basis = freieGruppen([
      { group: 'A', size: 2, results: '1-2 0:1' }, { group: 'B', size: 2, results: '1-2 1:0' }, { group: 'C', size: 1, results: '' },
      { group: 'D', size: 1, results: '' },
    ]);
    const rows = computeFinalStandings(basis).ranking;
    const firsts = rows.filter((row) => row.origin.kind === 'groupPlace' && row.origin.place === 1);
    expect(firsts.slice(0, 2).map((row) => row.teamName).sort()).toEqual(['A2', 'B1']);
    const places = new Map(rows.map((row) => [row.teamName, row.place]));
    expect(places.get('C1')).toBe(places.get('D1'));
    expect(places.get('A2')).toBe(places.get('B1'));
    expect(places.get('C1')).toBeGreaterThan(places.get('B1') ?? 99);
  });
});

describe('@ET-061 Ein entferntes Team rückt die übrigen nicht in der Gruppe auf', () => {
  it('@ET-061 TSV West nach den Gruppenspielen entfernt: Mitte, Nord, Süd, Berg, Ufer, Tal, Ost auf 1 bis 7, fest', () => {
    const fertig = abgeschlossen(west());
    const ohneWest = {
      ...fertig,
      teams: fertig.teams.map((team) => (team.name === 'TSV West' ? { ...team, isRemoved: true } : team)),
    };
    expect(state(ohneWest)).toBe('complete');
    expect(placed(computeFinalStandings(ohneWest).ranking)).toEqual([
      ['SG Mitte', 1], ['FC Nord', 2], ['SV Süd', 3], ['DJK Berg', 4], ['VfB Ufer', 5], ['TuS Tal', 6], ['SC Ost', 7],
    ]);
  });
});
