/**
 * Geteilte Plätze beim Sortieren über Gruppen (A5-1 Fixrunde 1, Review PR #814; Record Endstand @ET-086, @ET-087; beide gelten
 * mit und ohne Finalrunde). Erwartungen aus dem Gherkin.
 */
import { describe, expect, it } from 'vitest';
import type { Tournament } from '../../../../types/tournament';
import { testUuid, vs } from '../../../../test/matchSlotFixtures';
import { computeFinalStandings, placeNumbersValid } from '..';
import { completeGroup, decide } from './finalStandingsKit';
import { finale, H, hallencup, TEAMS, type GroupResult } from './hallencupKit';
import { abgeschlossen, freieGruppen } from './gruppenOhneFinalrundeKit';

const plaetze = (t: Tournament): Record<string, number> =>
  Object.fromEntries(computeFinalStandings(t).ranking.map((row) => [row.teamName, row.place]));

/** Gleiches Turnier, Teams und Spiele in umgekehrter Reihenfolge und die Gruppenbuchstaben getauscht. */
const vertauscht = (t: Tournament): Tournament => {
  const tausch = (group?: string): string | undefined => (group === 'A' ? 'B' : group === 'B' ? 'A' : group);
  return {
    ...t,
    teams: [...t.teams].reverse().map((team) => ({ ...team, group: tausch(team.group) })),
    matches: [...t.matches].reverse().map((m) => ({ ...m, group: tausch(m.group) })),
    groupCompletions: t.groupCompletions?.map((c) => ({ ...c, groupId: tausch(c.groupId) ?? c.groupId })),
    standingDecisions: t.standingDecisions?.map((d) => ({ ...d, groupId: tausch(d.groupId) ?? d.groupId })),
  };
};

const FUENFTER = { id: testUuid(960), name: 'SV Fünf', group: 'A' };

/** Fünfergruppe A: West–Ost und Nord–Ost „nicht ausgetragen“; West 3 Punkte aus 3 Spielen, Ost 3 aus 2, beide 1:2 Tore. */
async function fuenfergruppe(groupB: readonly GroupResult[], offenB: readonly string[] = [], ko: Parameters<typeof hallencup>[0]['ko'] = []): Promise<Tournament> {
  const base = hallencup({
    groupA: [['nord', 'sued', 1, 0], ['nord', 'west', 1, 0], ['nord', 'ost', 0, 0], ['sued', 'west', 1, 0], ['sued', 'ost', 2, 0], ['west', 'ost', 0, 0]],
    groupB, ko, teams: [...TEAMS, FUENFTER],
  });
  const gegenFuenf = ([['nord', 1, 0], ['sued', 1, 0], ['west', 1, 0], ['ost', 1, 0]] as const).map(([x, a, b], i) => ({
    id: `gA${String(i + 7)}`, round: i + 20, field: 1, ...vs(H[x], FUENFTER.id), group: 'A', matchStatus: 'finished' as const, scoreA: a, scoreB: b,
  }));
  const nichtAusgetragen = new Set(['gA3', 'gA6', ...offenB]);
  const t: Tournament = {
    ...base,
    ...(ko.length === 0 ? { finalsConfig: { preset: 'none' as const } } : {}),
    matches: [...base.matches, ...gegenFuenf].map((m) => (nichtAusgetragen.has(m.id)
      ? { ...m, matchStatus: 'skipped' as const, scoreA: undefined, scoreB: undefined } : m)),
  };
  const paar = [H.west, H.ost];
  const geteilt = await decide({ ...t, version: 1 }, { groupId: 'A', teamIds: paar, order: paar, kind: 'shared' });
  return completeGroup(completeGroup(geteilt, 'A'), 'B');
}

/** Gruppe B: Ufer Dritter mit 4 Punkten aus 3 Spielen (@ET-086). */
const UFER_VIER: readonly GroupResult[] = [
  ['mitte', 'berg', 1, 1], ['mitte', 'ufer', 1, 0], ['mitte', 'tal', 1, 0], ['berg', 'ufer', 1, 1], ['berg', 'tal', 1, 0], ['ufer', 'tal', 1, 0],
];
/** Gruppe B ohne Mitte–Ufer (gB2): Ufer 3 Punkte aus 2 Spielen, 1:2 Tore – je Spiel wie SC Ost, das bessere Team im Block. */
const UFER_WIE_OST: readonly GroupResult[] = [
  ['mitte', 'berg', 1, 0], ['mitte', 'ufer', 0, 0], ['mitte', 'tal', 1, 0], ['berg', 'ufer', 2, 0], ['berg', 'tal', 1, 0], ['ufer', 'tal', 1, 0],
];

describe('@ET-086 Ein geteilter Gruppenplatz bleibt auch bei ungleich vielen Spielen geteilt', () => {
  it('@ET-086 ohne Finalrunde: TSV West und SC Ost beide 5, VfB Ufer 7; fest', async () => {
    const t = await fuenfergruppe(UFER_VIER);
    const rows = computeFinalStandings(t).ranking;
    const zeile = (name: string) => rows.find((row) => row.teamName === name);
    expect(zeile('TSV West')?.tableValues).toMatchObject({ games: 3, points: 3 });
    expect(zeile('SC Ost')?.tableValues).toMatchObject({ games: 2, points: 3 });
    expect(zeile('VfB Ufer')?.tableValues).toMatchObject({ games: 3, points: 4 });
    expect(computeFinalStandings(t).state).toBe('complete');
    expect(plaetze(t)).toMatchObject({ 'TSV West': 5, 'SC Ost': 5, 'VfB Ufer': 7 });
    expect(placeNumbersValid(rows.map((row) => row.place))).toBe(true);
  });

  it('@ET-086 gleiche Plätze bei vertauschten Teams und Gruppen', async () => {
    const t = await fuenfergruppe(UFER_VIER);
    expect(plaetze(vertauscht(t))).toEqual(plaetze(t));
  });

  it('@ET-086 hat der andere Dritte genau die Werte des besseren Teams im Block, teilen alle drei', async () => {
    const t = await fuenfergruppe(UFER_WIE_OST, ['gB2']);
    expect(plaetze(t)).toMatchObject({ 'TSV West': 5, 'SC Ost': 5, 'VfB Ufer': 5, 'TuS Tal': 8 });
    expect(plaetze(vertauscht(t))).toEqual(plaetze(t));
  });

  it('@ET-086 mit Finalrunde: der Block der in der Gruppe Ausgeschiedenen bleibt ebenso geteilt', async () => {
    const t = await fuenfergruppe(UFER_VIER, [], [finale({ score: [1, 0] })]);
    expect(computeFinalStandings(t).state).toBe('complete');
    expect(plaetze(t)).toMatchObject({ 'TSV West': 5, 'SC Ost': 5, 'VfB Ufer': 7 });
  });

  it('@ET-064 offen gleichstehende Teams teilen nie; die gleichen Teams anderer Gruppen teilen in jeder Reihenfolge', () => {
    const t = freieGruppen([
      { group: 'A', size: 4, results: '1-2 2:0; 1-3 2:0; 1-4 2:0; 2-3 1:0; 2-4 1:0; 3-4 0:0' },
      { group: 'B', size: 4, results: '1-2 2:0; 1-3 2:0; 1-4 3:0; 2-3 1:0; 2-4 1:0; 3-4 0:0' },
      { group: 'C', size: 4, results: '1-2 2:0; 1-3 2:0; 1-4 3:0; 2-3 1:0; 2-4 1:0; 3-4 0:0' },
    ]);
    for (const fall of [t, { ...t, teams: [...t.teams].reverse(), matches: [...t.matches].reverse() }]) {
      const p = plaetze(fall);
      expect(p.B3).toBe(p.C3);
      expect(new Set([p.A3, p.A4, p.B3]).size).toBe(3);
    }
  });
});

/** Gruppe zu dritt: 1 und 2 spielen remis (Platz 1 geteilt), der Dritte hat kein gewertetes Spiel. */
async function dritteOhneSpiel(ohneSpiel: readonly string[]): Promise<Tournament> {
  const basis = freieGruppen(['A', 'B'].map((group) => ({
    group, size: 3, results: ohneSpiel.includes(group) ? '1-2 1:1; 1-3 0:0; 2-3 0:0' : '1-2 2:0; 1-3 2:0; 2-3 1:0',
  })));
  let t: Tournament = {
    ...basis, version: 1, placementsToPlayOut: [],
    matches: basis.matches.map((m) => (ohneSpiel.includes(m.group ?? '') && /-[23]$/.test(m.id)
      ? { ...m, matchStatus: 'skipped' as const, scoreA: undefined, scoreB: undefined } : m)),
  };
  // Je Gruppe einzeln eingetragen und zusammengeführt: der Testhelfer vergibt sonst zweimal dieselbe Kennung.
  const entscheidungen = await Promise.all(ohneSpiel.map(async (group) => {
    const paar = t.teams.filter((team) => team.group === group).slice(0, 2).map((team) => team.id);
    const danach = await decide(t, { groupId: group, teamIds: paar, order: paar, kind: 'shared' });
    return (danach.standingDecisions ?? []).map((d) => ({ ...d, id: `${d.id}-${group}` }));
  }));
  t = { ...t, standingDecisions: entscheidungen.flat() };
  return abgeschlossen(t);
}

describe('@ET-087 Zwei Gruppendritte ohne ein gewertetes Spiel teilen den Platz', () => {
  it('@ET-087 beide Dritten auf Platz 5, fest, in jeder Reihenfolge', async () => {
    const t = await dritteOhneSpiel(['A', 'B']);
    expect(computeFinalStandings(t).ranking.find((row) => row.teamName === 'A3')?.tableValues).toMatchObject({ games: 0 });
    expect(computeFinalStandings(t).state).toBe('complete');
    expect(plaetze(t)).toMatchObject({ A3: 5, B3: 5 });
    expect(plaetze(vertauscht(t))).toEqual(plaetze(t));
  });

  it('@ET-087 ein Dritter mit gewerteten Spielen steht vor einem Dritten ohne', async () => {
    const p = plaetze(await dritteOhneSpiel(['B']));
    expect(p.A3).toBe(5);
    expect(p.B3).toBe(6);
  });

  it('@ET-087 mit Finalrunde: zwei Dritte ohne gewertetes Spiel teilen ebenso', async () => {
    const basis = await dritteOhneSpiel(['A', 'B']);
    const [a1, b1] = ['A1', 'B1'].map((name) => basis.teams.find((team) => team.name === name)!.id);
    const t: Tournament = {
      ...basis, finalsConfig: { preset: 'final-only' },
      matches: [...basis.matches, { id: 'finale', round: 9, field: 1, ...vs(a1, b1), isFinal: true, finalType: 'final' as const, matchStatus: 'finished' as const, scoreA: 1, scoreB: 0, decidedBy: 'regular' as const }],
    };
    const p = plaetze(t);
    expect(p.A3).toBe(p.B3);
  });
});
