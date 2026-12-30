/**
 * Endstand mit Finalrunde, Rechenkern (Bündel B5b, hf-xos.13): Record `2026-10-01_endstand-und-torschuetzen`
 * @ET-010, @ET-011 bis @ET-015, @ET-017 bis @ET-019 (Wertung je Spiel, exakt), geteilter Platz bei völliger Gleichheit, Reihenfolge der Runden, Zustand `complete`
 * nur bei voll entschiedener Finalrunde, und Bestandsschutz: Turniere OHNE Finalrunde liefern denselben Endstand wie vor B5b.
 */
import { describe, expect, it } from 'vitest';
import type { Tournament } from '../../../../types/tournament';
import { FinalStandingsSnapshotSchema } from '../../../models/schemas/FinalStandingsSchema';
import { buildFinalStandingsSnapshot } from '../../../services/finishPreparation';
import { groupIds } from '../../../services/GroupCompletionService';
import { hasFinalRound } from '../../../../utils/openPlacements';
import { jgj } from '../../__tests__/decisionTestKit';
import { tournamentFromFixture } from '../../__tests__/groupCompletionKit';
import { computeFinalStandings, placeNumbersValid, type FinalStandingRow } from '..';
import { compareByCriteria, perGameCriteria, type Tally } from '../koLosers';
import { legacyStandings } from '../legacy';
import { roundRobinStandings } from '../roundRobin';
import { completeGroup } from './finalStandingsKit';
import {
  H, RECORD_KO, finale, hallencup, koMatch, platz3, semi1, semi2, type GroupResult, type HKey, type KoGame,
} from './hallencupKit';

const rowOf = (t: Tournament, key: HKey): FinalStandingRow => {
  const row = computeFinalStandings(t).ranking.find((r) => r.teamId === H[key]);
  if (row === undefined) { throw new Error(`Testlage: ${key} fehlt im Endstand`); }
  return row;
};
const tally = (games: number, points: number, goalsFor: number, goalsAgainst: number): Tally => ({ games, points, goalsFor, goalsAgainst, wins: 0, draws: 0, losses: 0 });

describe('B5b Vergleich je Spiel ist exakt (ganze Zahlen, über Kreuz)', () => {
  const criteria = perGameCriteria(undefined);

  it('4 Punkte aus 3 Spielen und 8 aus 6 gelten als gleich, 4 aus 3 steht vor 7 aus 6', () => {
    expect(compareByCriteria(tally(3, 4, 0, 0), tally(6, 8, 0, 0), criteria)).toBe(0);
    expect(compareByCriteria(tally(3, 4, 0, 0), tally(6, 7, 0, 0), criteria)).toBeLessThan(0);
    expect(compareByCriteria(tally(6, 7, 0, 0), tally(3, 4, 0, 0), criteria)).toBeGreaterThan(0);
  });

  it('Gegenbeispiel: ein gerundeter Wert (1,33 gegen 1,3333…) würde trennen, der exakte Vergleich nicht (Tordifferenz −1 aus 3 gegen −2 aus 6)', () => {
    expect(compareByCriteria(tally(3, 4, 2, 3), tally(6, 8, 4, 6), criteria)).toBe(0);
  });

  it('der direkte Vergleich ist kein Kriterium (gruppenübergreifend gibt es ihn nicht), eine abgeschaltete Wertung zählt nicht', () => {
    expect(perGameCriteria([
      { id: 'points', enabled: true }, { id: 'directComparison', enabled: true }, { id: 'goalDifference', enabled: false }, { id: 'goalsFor', enabled: true },
    ])).toHaveLength(2);
  });
});

describe('B5b Verlierer derselben K.-o.-Runde teilen den Platz, wenn die Wertung nicht trennt', () => {
  // Berg (Gruppe 6 Punkte, 5:4) verliert Halbfinale 1 0:1, Süd (6 Punkte, 5:3) verliert Halbfinale 2 0:2: beide 6 Punkte, +0, 5 Tore in 4 Spielen.
  const ko = [semi1({ score: [1, 0] }), semi2({ score: [2, 0] }), finale({ score: [1, 0] })];

  it('Form von @ET-018 für K.-o.-Verlierer (Record: Platz teilen): Berg und Süd beide auf Platz 3, der Nächste auf Platz 5; die Platzziffern folgen der Regel', () => {
    const t = hallencup({ ko });
    expect(rowOf(t, 'berg').place).toBe(3);
    expect(rowOf(t, 'sued').place).toBe(3);
    const ranking = computeFinalStandings(t).ranking;
    expect(ranking.map((row) => row.place)).toEqual([1, 2, 3, 3, 5, 6, 7, 8]);
    expect(placeNumbersValid(ranking.map((row) => row.place))).toBe(true);
  });

  it('Gegenbeispiel: schon ein Tor mehr trennt (Süd verliert 1:2: Tordifferenz +1 statt 0, Süd Dritter, Berg Vierter)', () => {
    const t = hallencup({ ko: [semi1({ score: [1, 0] }), semi2({ score: [2, 1] }), finale({ score: [1, 0] })] });
    expect(computeFinalStandings(t).ranking.map((row) => row.place)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(rowOf(t, 'sued').place).toBe(3);
    expect(rowOf(t, 'berg').place).toBe(4);
  });
});

describe('B5b spätere Runde steht vor früherer, Herkunft je Runde', () => {
  // Viertelfinale vor den Halbfinals: Nord–Tal, Mitte–Ost, Süd–Ufer, Berg–West, jeweils 1:0 für den Erstgenannten.
  const viertel = (id: string, home: HKey, away: HKey): KoGame => ({ id, home, away, result: { score: [1, 0] }, phase: 'quarterfinal', label: id });
  const ko = [
    viertel('vf1', 'nord', 'tal'), viertel('vf2', 'mitte', 'ost'), viertel('vf3', 'sued', 'ufer'), viertel('vf4', 'berg', 'west'),
    semi1({ score: [2, 1] }), semi2({ score: [3, 0] }), platz3({ score: [2, 0] }), finale({ score: [1, 0] }),
  ];

  it('Viertelfinal-Verlierer stehen auf 5 bis 8 mit Herkunft Viertelfinale, nach Wertung je Spiel (West 4/4 vor Ufer 3/4 vor Tal und Ost)', () => {
    const t = hallencup({ ko });
    const ranking = computeFinalStandings(t).ranking;
    expect(ranking.map((row) => [row.place, row.teamId])).toEqual([
      [1, H.nord], [2, H.mitte], [3, H.berg], [4, H.sued], [5, H.west], [6, H.ufer], [7, H.tal], [8, H.ost],
    ]);
    expect(ranking.slice(4).map((row) => row.origin)).toEqual(Array(4).fill({ kind: 'koRound', round: 'quarter' }));
    expect(ranking.slice(4).map((row) => row.perGame?.games)).toEqual([4, 4, 4, 4]);
    expect(ranking.slice(4).every((row) => row.tableValues === undefined)).toBe(true);
    expect(computeFinalStandings(t).state).toBe('complete');
  });
});

describe('B5b Zustand complete', () => {
  it('fest bei voll entschiedener Finalrunde; ein Eintrag je Team, keine offene Herkunft', () => {
    const result = computeFinalStandings(hallencup({ ko: [...RECORD_KO] }));
    expect(result.state).toBe('complete');
    expect(new Set(result.ranking.map((row) => row.teamId)).size).toBe(8);
    expect(result.ranking.some((row) => row.origin.kind === 'open')).toBe(false);
  });

  it('Gegenbeispiel: Finalrunde gewählt, aber noch keine K.-o.-Spiele erzeugt (alle Gruppenspiele entschieden) → vorläufig', () => {
    const t = { ...hallencup({ ko: [] }), finalsConfig: { preset: 'top-4' as const } };
    expect(hasFinalRound(t)).toBe(true);
    expect(computeFinalStandings(t).state).toBe('provisional');
  });

  it('Gegenbeispiel: ein Gruppenspiel noch offen → vorläufig', () => {
    const t = hallencup({ ko: [...RECORD_KO] });
    const matches = t.matches.map((m) => (m.id === 'gA1' ? { ...m, matchStatus: 'scheduled' as const, scoreA: undefined, scoreB: undefined } : m));
    expect(computeFinalStandings({ ...t, matches }).state).toBe('provisional');
  });

  it('Gegenbeispiel: Halbfinale 1:1 ohne Entscheidung → vorläufig', () => {
    const t = hallencup({ ko: [semi1({ score: [1, 1] }), semi2({ score: [3, 0] }), platz3({ score: [2, 0] }), finale({ score: [1, 0] })] });
    expect(computeFinalStandings(t).state).toBe('provisional');
  });

  it('Gegenbeispiel: ein offener Gleichstand unter den in der Gruppenphase Ausgeschiedenen wird nie still zu einem festen Platz', () => {
    // West und Ost gleich in allen Kriterien (je 1 Punkt, 1:3 Tore, ihr Spiel 1:1) – ohne Entscheidung der Turnierleitung.
    const groupA: readonly GroupResult[] = [
      ['nord', 'sued', 1, 0], ['nord', 'west', 1, 0], ['nord', 'ost', 1, 0], ['sued', 'west', 1, 0], ['sued', 'ost', 1, 0], ['west', 'ost', 1, 1],
    ];
    const t = hallencup({ groupA, ko: [...RECORD_KO] });
    expect(computeFinalStandings(t).state).toBe('provisional');
  });

  it('Folge für den Abschluss: der Endstand des Hallencup Nord lässt sich als Snapshot bauen (Form gültig, Platzziffern gültig)', () => {
    const t = hallencup({ ko: [semi1({ score: [2, 1] }), semi2({ score: [3, 0] }), finale({ score: [1, 0] })] });
    const built = buildFinalStandingsSnapshot(t, { appVersion: '1.0.0', computedAt: '2026-11-30T10:00:00.000+00:00' });
    expect(built.ok).toBe(true);
    if (built.ok) {
      expect(FinalStandingsSnapshotSchema.safeParse(built.snapshot).success).toBe(true);
      expect(placeNumbersValid(built.snapshot.ranking.map((row) => row.place))).toBe(true);
      expect(built.snapshot.ranking.filter((row) => row.origin.kind === 'koRound')).toHaveLength(2);
    }
  });

  it('Gegenbeispiel: mit offenem Finale blockt der Abschluss weiter mit PROVISIONAL', () => {
    const t = hallencup({ ko: RECORD_KO.filter((g) => g.id !== 'finale') });
    expect(buildFinalStandingsSnapshot(t, { appVersion: '1.0.0', computedAt: '2026-11-30T10:00:00.000+00:00' })).toEqual({ ok: false, blocker: { code: 'PROVISIONAL' } });
  });
});

/** Der Weg vor B5b: Jeder gegen jeden → Tabelle, sonst `legacyStandings` (Referenz für den Bestandsschutz). */
function alterWeg(t: Parameters<typeof computeFinalStandings>[0]): ReturnType<typeof computeFinalStandings> {
  const groups = groupIds(t);
  return !hasFinalRound(t) && groups.length === 1 ? roundRobinStandings(t, groups[0]) : legacyStandings(t);
}

describe('B5b Bestandsschutz mit FEST erwarteten Endständen (unabhängig vom Code des alten Weges)', () => {
  const D6 = 'M–N 1:0; M–U 2:0; M–S 1:0; M–W 3:1; M–O 1:0; N–U 1:1; N–S 2:0; N–W 1:0; N–O 4:0; U–S 0:1; U–W 2:2; U–O 1:0; S–W 1:0; S–O 0:0; W–O 2:1';
  // von Hand: Mitte 15, Nord 10, Süd 7, Ufer 5, West 4, Ost 1 Punkte
  const SECHS: Array<[string, number]> = [['SG Mitte', 1], ['FC Nord', 2], ['SV Süd', 3], ['VfB Ufer', 4], ['TSV West', 5], ['SC Ost', 6]];

  it('1 Gruppe, 6 Teams, alle Spiele entschieden: Plätze wie von Hand gerechnet, vorläufig bis zum Abschluss der Gruppe', () => {
    const result = computeFinalStandings(jgj('MNUSWO', D6));
    expect(result.state).toBe('provisional');
    expect(result.ranking.map((row) => [row.teamName, row.place])).toEqual(SECHS);
  });

  it('1 Gruppe, 6 Teams, Gruppe abgeschlossen: fest, dieselben Plätze, Herkunft Platz der Tabelle, Punkte aus der Tabelle', () => {
    const result = computeFinalStandings(completeGroup(jgj('MNUSWO', D6)));
    expect(result.state).toBe('complete');
    expect(result.ranking.map((row) => [row.teamName, row.place, row.tableValues?.points])).toEqual(
      [['SG Mitte', 1, 15], ['FC Nord', 2, 10], ['SV Süd', 3, 7], ['VfB Ufer', 4, 5], ['TSV West', 5, 4], ['SC Ost', 6, 1]]);
    expect(result.ranking.every((row, i) => row.origin.kind === 'groupPlace' && row.origin.place === i + 1)).toBe(true);
  });

  it('Nikolaus-Format (echt erzeugt): Petting und Otting offen gleichauf auf 3, vorläufig', () => {
    const result = computeFinalStandings(tournamentFromFixture('nikolaus'));
    expect(result.state).toBe('provisional');
    expect(result.ranking.map((row) => [row.teamName, row.place])).toEqual([
      ['DJK Kammer', 1], ['TSV Waging 1', 2], ['TSV Petting', 3], ['DJK Otting', 3], ['TSV 1921 Fridolfing', 5], ['TSV Waging 2', 6],
    ]);
  });

  it('2 Gruppen ohne Finalrunde: bleibt vorläufig, Gruppenplatz zuerst (Ersten, Zweiten, Dritten, Vierten)', () => {
    const result = computeFinalStandings(hallencup({ ko: [] }));
    expect(result.state).toBe('provisional');
    expect(result.ranking.map((row) => [row.teamName, row.place])).toEqual([
      ['SG Mitte', 1], ['FC Nord', 2], ['SV Süd', 3], ['DJK Berg', 4], ['TSV West', 5], ['VfB Ufer', 6], ['TuS Tal', 7], ['SC Ost', 8],
    ]);
  });
});

describe('B5b Bestandsschutz: Turniere ohne Finalrunde liefern denselben Endstand wie vor der Änderung', () => {
  const DATEN_6 = 'M–N 1:0; M–U 2:0; M–S 1:0; M–W 3:1; M–O 1:0; N–U 1:1; N–S 2:0; N–W 1:0; N–O 4:0; U–S 0:1; U–W 2:2; U–O 1:0; S–W 1:0; S–O 0:0; W–O 2:1';
  const formate: Array<[string, Tournament]> = [
    ['1 Gruppe, 6 Teams, alle Spiele entschieden, Gruppe nicht abgeschlossen (wie die Turniere vom 28./29.11.)', jgj('MNUSWO', DATEN_6)],
    ['1 Gruppe, 6 Teams, Gruppe abgeschlossen', completeGroup(jgj('MNUSWO', DATEN_6))],
    ['1 Gruppe, 6 Teams, erst die Hälfte gespielt', jgj('MNUSWO', 'M–N 1:0; M–U 2:0; M–S 1:0; M–W 3:1; M–O 1:0; N–U 1:1; N–S 2:0; N–W 1:0')],
    ['Nikolaus-Turnier (echt erzeugt, 6 Teams)', { ...tournamentFromFixture('nikolaus'), version: 1 }],
    ['2 Gruppen à 4 Teams, nur Gruppenphase, alle Spiele entschieden', hallencup({ ko: [] })],
  ];

  it.each(formate)('%s', (_name, t) => {
    expect(hasFinalRound(t)).toBe(false);
    expect(computeFinalStandings(t)).toEqual(alterWeg(t));
  });

  // A5-1 (@ET-062, @ET-064): hier ändert sich die Reihenfolge bewusst. Mitte hat 6 Punkte aus 2 Spielen (3,00), Nord 7 aus 3
  // (2,33); Zweite: Süd und Berg je 2,00 Punkte, Süd mit dem besseren Torverhältnis je Spiel; Vierte: Tal −1,00 vor Ost −2,33.
  it('2 Gruppen à 4 Teams, nur Gruppenphase, ein Spiel offen: je Spiel gerechnet, vorläufig', () => {
    const base = hallencup({ ko: [] });
    const t = { ...base, matches: base.matches.map((m) => (m.id === 'gB3' ? { ...m, matchStatus: 'scheduled' as const, scoreA: undefined, scoreB: undefined } : m)) };
    const result = computeFinalStandings(t);
    expect(result.state).toBe('provisional');
    expect(result.ranking.map((row) => [row.teamName, row.place])).toEqual([
      ['SG Mitte', 1], ['FC Nord', 2], ['SV Süd', 3], ['DJK Berg', 4], ['TSV West', 5], ['VfB Ufer', 6], ['TuS Tal', 7], ['SC Ost', 8],
    ]);
  });

  it('die Vergleichsformate enthalten feste und vorläufige Endstände (der Vergleich prüft beide Zustände)', () => {
    const states = new Set(formate.map(([, t]) => computeFinalStandings(t).state));
    expect(states).toEqual(new Set(['complete', 'provisional']));
  });

  it('Gegenbeispiel: dasselbe Turnier mit Finalrunde geht den neuen Weg (K.-o.-Verlierer mit Herkunft koRound)', () => {
    const t = hallencup({ ko: [semi1({ score: [2, 1] }), semi2({ score: [3, 0] }), finale({ score: [1, 0] })] });
    expect(computeFinalStandings(t)).not.toEqual(alterWeg(t));
  });

  it('K.-o.-Spiel als Datenbeispiel: ein einzelnes beendetes K.-o.-Spiel ohne Phase bleibt im Rest (keine Runde bekannt)', () => {
    const base = hallencup({ ko: [] });
    const ohnePhase = { ...koMatch({ id: 'x1', home: 'nord', away: 'berg', result: { score: [1, 0] } }, 13), phase: undefined };
    const t = { ...base, matches: [...base.matches, ohnePhase] };
    expect(computeFinalStandings(t).ranking.some((row) => row.origin.kind === 'koRound')).toBe(false);
  });
});
