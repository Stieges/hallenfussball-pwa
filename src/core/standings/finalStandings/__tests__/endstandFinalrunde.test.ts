/**
 * Bündel B5 (hf-xos.5): Endstand für Gruppen mit Finalrunde, Record `2026-10-01_endstand-und-torschuetzen`
 * @ET-003, @ET-006, @ET-008 bis @ET-012, @ET-014, @ET-015 und `2026-10-02_ergebnisse-korrigieren` @EK-051.
 * Tests aus dem Gherkin des Records, nicht am Code abgelesen. Rot gegen den heutigen Weg (`legacyStandings`: Gruppenplatz
 * statt Wertung je Spiel für Verlierer derselben K.-o.-Runde, Teil F / A-19b) = `it.fails` mit Befund-Hinweis.
 */
import { describe, expect, it } from 'vitest';
import type { Tournament } from '../../../../types/tournament';
import { computeFinalStandings } from '..';
import { groupTableValues } from '../tableValues';
import type { FinalStandingRow, TableValues } from '../types';
import {
  H, NAMES, RECORD_KO, TEAMS, finale, hallencup, koMatch, platz3, platz5, platz7, semi1, semi2,
  type HKey, type KoGame, type KoResult,
} from './hallencupKit';

const byKey = (key: HKey): ((row: FinalStandingRow) => boolean) => (row) => row.teamId === H[key];

/** Platz je Team (Kurzname → Platzziffer). */
function placesOf(t: Tournament): Partial<Record<HKey, number>> {
  const result: Partial<Record<HKey, number>> = {};
  for (const row of computeFinalStandings(t).ranking) {
    const key = (Object.keys(H) as HKey[]).find((k) => H[k] === row.teamId);
    if (key !== undefined) { result[key] = row.place; }
  }
  return result;
}

const rowOf = (t: Tournament, key: HKey): FinalStandingRow => {
  const row = computeFinalStandings(t).ranking.find(byKey(key));
  if (row === undefined) { throw new Error(`Testlage: ${NAMES[key]} fehlt im Endstand`); }
  return row;
};

/** Gruppentabellenwerte direkt aus der Gruppentabelle (unabhängig von den Zeilen des Endstands). */
const groupValues = (t: Tournament, group: 'A' | 'B', key: HKey): TableValues | undefined => groupTableValues(t, group).get(H[key]);

/**
 * Werte je Spiel einer Zeile aus `perGame`. ANNAHME (Form im Type nicht eindeutig, Befund-Hinweis im Bericht): `points`,
 * `goalDiff`, `goals` sind Summen über `games` (K.-O.-Verlierer: Gruppenspiele plus verlorenes K.-o.-Spiel), „je Spiel“ = Summe / games.
 */
function jeSpiel(t: Tournament, key: HKey): { points: number; goalDiff: number; games: number } {
  const perGame = rowOf(t, key).perGame;
  if (perGame === undefined) { throw new Error(`Testlage: ${NAMES[key]} hat keine Werte je Spiel (perGame fehlt)`); }
  return { points: perGame.points / perGame.games, goalDiff: perGame.goalDiff / perGame.games, games: perGame.games };
}

const penalty = (home: number, away: number): KoResult => ({ score: [2, 2], overtime: [0, 0], penalty: [home, away] });

describe('@ET-003 Der Sieger eines Platzierungsspiels steht vor dem Verlierer, auch bei besserer Tabelle', () => {
  const ko = (platz5Result: KoResult): KoGame[] => [...RECORD_KO, platz5(platz5Result)];

  it('@ET-003 VfB Ufer (3 Punkte) gewinnt das Strafstoßschießen 5:4 gegen TSV West (4 Punkte): Ufer Fünfter, West Sechster mit Herkunft Spiel um Platz 5', () => {
    const t = hallencup({ ko: ko(penalty(4, 5)) });
    expect(placesOf(t)).toMatchObject({ ufer: 5, west: 6 });
    expect(rowOf(t, 'ufer').origin).toEqual({ kind: 'placementGame', finalType: 'fifthSixth', role: 'winner' });
    expect(rowOf(t, 'west').origin).toEqual({ kind: 'placementGame', finalType: 'fifthSixth', role: 'loser' });
  });

  it('@ET-003 Gegenbeispiel: gewinnt TSV West das Strafstoßschießen, steht West vor Ufer', () => {
    const t = hallencup({ ko: ko(penalty(5, 4)) });
    expect(placesOf(t)).toMatchObject({ west: 5, ufer: 6 });
  });

  it('@ET-003 Gegenbeispiel: ohne Entscheidung (2:2 ohne Strafstoßschießen) steht keiner fest auf 5 oder 6', () => {
    const t = hallencup({ ko: ko({ score: [2, 2], overtime: [0, 0] }) });
    expect(rowOf(t, 'west').origin.kind).toBe('open');
    expect(rowOf(t, 'ufer').origin.kind).toBe('open');
  });
});

describe('@ET-006 Für das Finale gibt es kein „Platz teilen“', () => {
  // Es gibt im Rechenkern keine Festlegung „Plätze für das Finale“ (Nichtantritt beider, „nicht ausgetragen“ mit Grund):
  // `decisions.ts` kennt nur Blöcke je Gruppe, `sharedPlaceAllowed` bekommt keinen Finalplatz. Anforderungslücke im Code
  // (Befund C-KO-VERLIERER-NACH-GRUPPENPLATZ, dort die Anforderungslücke @ET-006). Ohne Oberfläche und Dienst ist nichts zu prüfen.
  it.todo('@ET-006 Lage „beide nicht angetreten“: die App bietet nur eine Reihenfolge mit Grund an, „Platz teilen“ nicht');
  it.todo('@ET-006 Lage „Finale als nicht ausgetragen beendet“: nur Reihenfolge mit Grund, kein „Platz teilen“');

  it('@ET-006 Gegenbeispiel: ein offenes Finale zeigt beide Finalisten nur vorläufig als „offen“ (Zustand provisional)', () => {
    const base = hallencup({ ko: [semi1({ score: [2, 1] }), semi2({ score: [3, 0] }), platz3({ score: [2, 0] })] });
    const offenesFinale = { ...koMatch(finale({ score: [0, 0] }), 20), matchStatus: 'scheduled' as const, scoreA: undefined, scoreB: undefined, decidedBy: undefined };
    const t = { ...base, matches: [...base.matches, offenesFinale] };
    expect(computeFinalStandings(t).state).toBe('provisional');
    expect(rowOf(t, 'nord').origin.kind).toBe('open');
    expect(rowOf(t, 'mitte').origin.kind).toBe('open');
  });
});

describe('@ET-008 Welche Plätze aus Spielen und welche nach der Wertungsreihenfolge entstehen', () => {
  const finalGame = finale({ score: [1, 1], overtime: [0, 0], penalty: [4, 3] });
  const semis = [semi1({ score: [2, 1] }), semi2({ score: [3, 0] })];
  const p5 = platz5({ score: [2, 0] });
  const p7 = platz7({ score: [1, 0] });

  it.each<[string, KoGame[], number[], number[]]>([
    ['keine', [...semis, finalGame], [1, 2], [3, 4, 5, 6, 7, 8]],
    ['Platz 3', [...semis, platz3({ score: [2, 0] }), finalGame], [1, 2, 3, 4], [5, 6, 7, 8]],
    ['Platz 3, Platz 5 und Platz 7', [...semis, platz3({ score: [2, 0] }), p5, p7, finalGame], [1, 2, 3, 4, 5, 6, 7, 8], []],
  ])('@ET-008 Auswahl %s: Plätze aus Spielen %j, nach Wertungsreihenfolge %j', (_auswahl, ko, ausSpielen, nachWertung) => {
    const t = hallencup({ ko });
    const rows = computeFinalStandings(t).ranking;
    expect(rows).toHaveLength(8);
    for (const place of ausSpielen) {
      expect(rows.find((row) => row.place === place)?.origin.kind).toBe('placementGame');
    }
    for (const place of nachWertung.filter((p) => p >= 5)) {
      expect(rows.find((row) => row.place === place)?.origin.kind).toBe('groupPlace');
    }
    expect(rows.map((row) => row.place)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });
});

describe('@ET-008 ohne Platzierungsspiele: Plätze 3 und 4 nach der Wertung', () => {
  // ROT: heute Herkunft Gruppenplatz statt „Verlierer Halbfinale“ (koRound), Befund C-KO-VERLIERER-NACH-GRUPPENPLATZ.
  it.fails('@ET-008 Auswahl keine: Plätze 3 und 4 entstehen nach der Wertungsreihenfolge (Herkunft Verlierer Halbfinale) (C-KO-VERLIERER-NACH-GRUPPENPLATZ)', () => {
    const t = hallencup({ ko: [semi1({ score: [2, 1] }), semi2({ score: [3, 0] }), finale({ score: [1, 0] })] });
    const rows = computeFinalStandings(t).ranking;
    expect(rows.find((row) => row.place === 3)?.origin.kind).toBe('koRound');
    expect(rows.find((row) => row.place === 4)?.origin.kind).toBe('koRound');
  });
});

describe('@ET-009 Wer später ausscheidet, steht vor allen früher Ausgeschiedenen', () => {
  // Berg: 4 Punkte als Zweiter Gruppe B (2 Siege-Ersatz: Sieg, Remis, Niederlage) – verliert Halbfinale 1; West 4 Punkte als Dritter A.
  const groupB = [
    ['mitte', 'berg', 2, 1], ['mitte', 'ufer', 3, 0], ['mitte', 'tal', 3, 0],
    ['berg', 'ufer', 2, 1], ['berg', 'tal', 1, 1], ['ufer', 'tal', 1, 0],
  ] as const;
  const ko = [semi1({ score: [2, 1] }), semi2({ score: [3, 0] }), finale({ score: [1, 0] })];

  it('@ET-009 Berg und Süd stehen als Halbfinal-Verlierer auf 3 und 4, West auf 5, obwohl West je Spiel mehr Punkte hat als Berg (4/3 = 1,33 gegen 4/4 = 1,00)', () => {
    const t = hallencup({ groupB, ko });
    const places = placesOf(t);
    expect([places.berg, places.sued].sort()).toEqual([3, 4]);
    expect(places.west).toBe(5);
    expect(groupValues(t, 'A', 'west')).toMatchObject({ points: 4, games: 3 });
    expect(groupValues(t, 'B', 'berg')).toMatchObject({ points: 4, games: 3 });
  });
});

describe('@ET-010 In der Gruppenphase Ausgeschiedene – zuerst zählt der Gruppenplatz', () => {
  // Gruppe A: alle vier 4 Punkte und Tordifferenz 0; Tore: Nord 8, Süd 7, West 6, Ost 5 (Dritter West, Vierter Ost mit TD 0).
  const groupA = [
    ['nord', 'sued', 3, 2], ['sued', 'west', 3, 2], ['west', 'ost', 1, 0], ['ost', 'nord', 3, 2],
    ['nord', 'west', 3, 3], ['sued', 'ost', 2, 2],
  ] as const;

  it('@ET-010 Endstand 5 West (Dritter A), 6 Ufer (Dritter B), 7 Ost (Vierter A), 8 Tal (Vierter B)', () => {
    const t = hallencup({ groupA, ko: [...RECORD_KO] });
    expect(placesOf(t)).toMatchObject({ west: 5, ufer: 6, ost: 7, tal: 8 });
    expect(rowOf(t, 'west').origin).toEqual({ kind: 'groupPlace', group: 'A', place: 3 });
    expect(rowOf(t, 'ufer').origin).toEqual({ kind: 'groupPlace', group: 'B', place: 3 });
    expect(rowOf(t, 'ost').origin).toEqual({ kind: 'groupPlace', group: 'A', place: 4 });
    expect(rowOf(t, 'tal').origin).toEqual({ kind: 'groupPlace', group: 'B', place: 4 });
  });

  it('@ET-010 Gegenbeispiel: Ost steht hinter Ufer, obwohl Ost mehr Punkte (4 gegen 3) und die bessere Tordifferenz (0 gegen −3) hat', () => {
    const t = hallencup({ groupA, ko: [...RECORD_KO] });
    const places = placesOf(t);
    expect(places.ost).toBeGreaterThan(places.ufer ?? 99);
    expect(rowOf(t, 'ost').tableValues).toMatchObject({ points: 4, goalDiff: 0 });
    expect(rowOf(t, 'ufer').tableValues).toMatchObject({ points: 3, goalDiff: -3 });
  });
});

describe('@ET-011 Ohne Spiel um Platz 3 entfällt beim Ordnen der direkte Vergleich', () => {
  // Gruppe A: Nord und Süd je 6 Punkte, TD Nord +2, Süd +5; Nord Erster durch das 2:1 im direkten Spiel.
  const groupA = [
    ['nord', 'sued', 2, 1], ['nord', 'ost', 3, 0], ['west', 'nord', 2, 0],
    ['sued', 'west', 4, 0], ['sued', 'ost', 3, 1], ['west', 'ost', 0, 1],
  ] as const;
  const ko = [
    semi1({ score: [0, 3] }), // Nord verliert gegen Berg
    semi2({ score: [2, 1] }), // Süd verliert gegen Mitte
    finale({ score: [1, 0] }, 'berg', 'mitte'),
  ];

  it('@ET-011 Lage stimmt: Nord ist Gruppenerster durch den direkten Vergleich, Süd hat die bessere Tordifferenz', () => {
    const t = hallencup({ groupA, ko });
    expect(groupValues(t, 'A', 'nord')).toMatchObject({ points: 6, goalDiff: 2 });
    expect(groupValues(t, 'A', 'sued')).toMatchObject({ points: 6, goalDiff: 5 });
  });

  // ROT: heutiger Weg ordnet Verlierer derselben K.-o.-Runde nach Gruppenplatz (Nord vor Süd); der Record: Wertung je Spiel,
  // ohne direkten Vergleich und ohne Vorrang des Gruppenplatzes. Befund C-KO-VERLIERER-NACH-GRUPPENPLATZ / A-19b.
  it.fails('@ET-011 Süd ist Dritter und Nord Vierter, weder der direkte Vergleich noch der Gruppenplatz ändert daran etwas (C-KO-VERLIERER-NACH-GRUPPENPLATZ)', () => {
    const t = hallencup({ groupA, ko });
    expect(placesOf(t)).toMatchObject({ sued: 3, nord: 4 });
  });

  it.fails('@ET-011 beide Halbfinal-Verlierer tragen die Herkunft „Verlierer Halbfinale“ (C-KO-VERLIERER-NACH-GRUPPENPLATZ)', () => {
    const t = hallencup({ groupA, ko });
    expect(rowOf(t, 'sued').origin).toEqual({ kind: 'koRound', round: 'semi' });
    expect(rowOf(t, 'nord').origin).toEqual({ kind: 'koRound', round: 'semi' });
  });

  it('@ET-011 Gegenbeispiel: mit Spiel um Platz 3 entscheidet dieses Spiel (Sieger Dritter), nicht die Wertung', () => {
    const t = hallencup({ groupA, ko: [...ko, platz3({ score: [1, 0] }, 'nord', 'sued')] });
    expect(placesOf(t)).toMatchObject({ nord: 3, sued: 4 });
  });
});

describe('@ET-012 Verlierer derselben K.-o.-Runde – alle Spiele zählen, auch die Verlängerung', () => {
  const ko = [
    semi1({ score: [2, 1] }),
    semi2({ score: [1, 1], overtime: [3, 0] }), // nach der regulären Zeit 1:1, nach Verlängerung 4:1 für Mitte
    finale({ score: [1, 0] }),
  ];

  // ROT: gleiche Ursache wie @ET-011 (Gruppenplatz statt Wertung je Spiel); heute steht Süd (Gruppenwertung) vorn.
  it.fails('@ET-012 Berg (1,50 Punkte, TD 0,00 je Spiel) ist Dritter, Süd (1,50 Punkte, TD −0,25 je Spiel) Vierter (C-KO-VERLIERER-NACH-GRUPPENPLATZ)', () => {
    expect(placesOf(hallencup({ ko }))).toMatchObject({ berg: 3, sued: 4 });
  });

  it.fails('@ET-012 Werte je Spiel: Berg 1,50 Punkte und Tordifferenz 0,00, Süd 1,50 Punkte und −0,25 (4 Spiele) (C-KO-VERLIERER-NACH-GRUPPENPLATZ)', () => {
    const t = hallencup({ ko });
    expect(jeSpiel(t, 'berg')).toMatchObject({ games: 4 });
    expect(jeSpiel(t, 'berg').points).toBeCloseTo(1.5, 2);
    expect(jeSpiel(t, 'berg').goalDiff).toBeCloseTo(0, 2);
    expect(jeSpiel(t, 'sued').points).toBeCloseTo(1.5, 2);
    expect(jeSpiel(t, 'sued').goalDiff).toBeCloseTo(-0.25, 2);
  });

  it('@ET-012 Gegenbeispiel: nach den Gruppenspielen allein stünde Süd vorn (6 Punkte, +2 gegen 6 Punkte, +1)', () => {
    const t = hallencup({ ko });
    expect(groupValues(t, 'A', 'sued')).toMatchObject({ points: 6, goalDiff: 2 });
    expect(groupValues(t, 'B', 'berg')).toMatchObject({ points: 6, goalDiff: 1 });
  });
});

describe('@ET-014 Ein verlorenes K.-o.-Spiel zählt mit seinem Ergebnis vor dem Strafstoßschießen', () => {
  // Rivale: Berg verliert Halbfinale 1 nach 1:1 im Strafstoßschießen (1 Punkt) → gesamt 7 Punkte, TD +1, 6 Tore in 4 Spielen.
  // Süd (Gruppe 6 Punkte, TD +2, 5 Tore) verliert Halbfinale 2 mit dem Verlauf der Zeile; wer vorn steht, zeigt die Rechnung.
  const bergRemis = semi1({ score: [1, 1], overtime: [0, 0], penalty: [4, 3] });
  const finaleMitte = finale({ score: [1, 0] });
  const dritterNach = (suedVerlust: KoResult): Partial<Record<HKey, number>> =>
    placesOf(hallencup({ ko: [bergRemis, semi2(suedVerlust), finaleMitte] }));

  // ROT: der heutige Weg ordnet Verlierer derselben Runde nach Gruppenwertung (Süd 6/+2 vor Berg 6/+1), nicht nach Spielen.
  it.fails.each<[string, KoResult]>([
    ['1:2 nach der regulären Spielzeit: 0 Punkte, Tore 1:2 (Süd gesamt 6 Punkte, +1) – Berg (7, +1) vorn', { score: [2, 1] }],
    ['1:1 regulär, 1:2 in der Verlängerung: 0 Punkte, Tore 1:2 – Berg vorn', { score: [1, 1], overtime: [1, 0] }],
    ['Nichtantritt mit der Wertung 0:2: 0 Punkte, Tore 0:2 (Süd gesamt 6 Punkte, 0) – Berg vorn', { score: [2, 0], forfeit: 'B' }],
  ])('@ET-014 %s (C-KO-VERLIERER-NACH-GRUPPENPLATZ)', (_verlauf, suedVerlust) => {
    expect(dritterNach(suedVerlust)).toMatchObject({ berg: 3, sued: 4 });
  });

  it('@ET-014 1:1 nach Verlängerung, 3:4 im Strafstoßschießen: Süd (7 Punkte, +2) steht vor Berg (7, +1)', () => {
    expect(dritterNach({ score: [1, 1], overtime: [0, 0], penalty: [4, 3] })).toMatchObject({ sued: 3, berg: 4 });
  });

  // Dann-Werte je Zeile: „<Punkte> Punkte und die Tore <Tore>“ aus dem Spiel. Süd hat aus der Gruppe 6 Punkte, 5:3 Tore, 3 Spiele;
  // Summen mit dem Spiel (Annahme siehe `jeSpiel`): Punkte 6 + P, Tore 5 + gf, Tordifferenz 2 + gf − ga, 4 Spiele.
  it.fails.each<[string, KoResult, number, number, number]>([
    ['1:2 nach der regulären Spielzeit: 0 Punkte, Tore 1:2', { score: [2, 1] }, 0, 1, 2],
    ['nach 1:1 mit 1:2 in der Verlängerung: 0 Punkte, Tore 1:2', { score: [1, 1], overtime: [1, 0] }, 0, 1, 2],
    ['nach 1:1 nach Verlängerung mit 3:4 im Strafstoßschießen: 1 Punkt, Tore 1:1', { score: [1, 1], overtime: [0, 0], penalty: [4, 3] }, 1, 1, 1],
    ['wegen Nichtantritts mit der Wertung 0:2: 0 Punkte, Tore 0:2', { score: [2, 0], forfeit: 'B' }, 0, 0, 2],
  ])('@ET-014 Werte aus dem Spiel %s (C-KO-VERLIERER-NACH-GRUPPENPLATZ)', (_verlauf, suedVerlust, punkte, toreFuer, toreGegen) => {
    const t = hallencup({ ko: [bergRemis, semi2(suedVerlust), finaleMitte] });
    const perGame = rowOf(t, 'sued').perGame;
    expect(perGame).toMatchObject({ games: 4, points: 6 + punkte, goals: 5 + toreFuer, goalDiff: 2 + toreFuer - toreGegen });
  });

  it('@ET-014 Gegenbeispiel: das Ergebnis vor dem Strafstoßschießen zählt – Tore des Schießens ändern nichts (3:4 oder 0:9 gleich)', () => {
    const a = dritterNach({ score: [1, 1], overtime: [0, 0], penalty: [4, 3] });
    const b = dritterNach({ score: [1, 1], overtime: [0, 0], penalty: [9, 0] });
    expect(a).toEqual(b);
  });
});

describe('@ET-015 Verlierer derselben K.-o.-Runde – ein Remis vor dem Strafstoßschießen bringt einen Punkt', () => {
  const ko = [
    semi1({ score: [2, 1] }), // Berg (Gruppe 6 Punkte, TD +1) verliert 1:2 nach der regulären Spielzeit
    semi2({ score: [1, 1], overtime: [0, 0], penalty: [4, 3] }), // Süd (6 Punkte, TD +2) verliert im Strafstoßschießen
    finale({ score: [1, 0] }),
  ];

  // Die Reihenfolge allein trennt richtige und falsche Rechnung nicht (auch ohne Punkt für das Remis steht Süd über die Tordifferenz
  // vorn); sie trennen die Punkte je Spiel im folgenden Test.
  it('@ET-015 Süd ist Dritter, Berg Vierter', () => {
    expect(placesOf(hallencup({ ko }))).toMatchObject({ sued: 3, berg: 4 });
  });

  it.fails('@ET-015 Werte je Spiel: Süd 1,75 Punkte, Berg 1,50 Punkte (je 4 Spiele); nicht 1,50 wie bei „Niederlage ohne Punkt“ (C-KO-VERLIERER-NACH-GRUPPENPLATZ)', () => {
    const t = hallencup({ ko });
    expect(jeSpiel(t, 'sued').games).toBe(4);
    expect(jeSpiel(t, 'sued').points).toBeCloseTo(1.75, 2);
    expect(jeSpiel(t, 'sued').points).not.toBeCloseTo(1.5, 2);
    expect(jeSpiel(t, 'berg').points).toBeCloseTo(1.5, 2);
  });

  // ROT: Herkunft „Verlierer Halbfinale“ fehlt im heutigen Weg (Gruppenplatz), siehe @ET-011.
  it.fails('@ET-015 beide Verlierer tragen die Herkunft „Verlierer Halbfinale“ (C-KO-VERLIERER-NACH-GRUPPENPLATZ)', () => {
    expect(rowOf(hallencup({ ko }), 'sued').origin).toEqual({ kind: 'koRound', round: 'semi' });
  });
});

describe('@EK-051 Eine Korrektur ohne neuen Sieger ordnet die Ausgeschiedenen im Endstand trotzdem neu', () => {
  // Zwei Gruppen mit je zwei Teams; Mitte und Süd haben in den übrigen Spielen dieselben Punkte und Tore (je 0 Punkte, 0:1).
  const gruppeA = [['nord', 'sued', 1, 0]] as const;
  const gruppeB = [['west', 'mitte', 1, 0]] as const;
  const vierIds = new Set<string>([H.nord, H.sued, H.west, H.mitte]);
  const vier = TEAMS.filter((team) => vierIds.has(team.id)).map((team) => ({ ...team, group: team.id === H.nord || team.id === H.sued ? 'A' : 'B' }));
  const turnier = (hf1: KoResult): Tournament => hallencup({
    teams: vier, groupA: gruppeA, groupB: gruppeB,
    ko: [semi1(hf1, 'nord', 'mitte'), semi2({ score: [4, 2] }, 'west', 'sued'), finale({ score: [1, 0] }, 'nord', 'west')],
  });

  // ROT: der heutige Weg kennt keine Wertung je Spiel für K.-o.-Verlierer; vorher steht Süd vor Mitte (Reihenfolge der Teams),
  // erwartet ist Mitte vor Süd (TD −1 gegen −2 je Spiel). Nach der Korrektur auf 5:1 erwartet das Gherkin Süd vor Mitte.
  // Befund C-KO-VERLIERER-NACH-GRUPPENPLATZ (A-19b).
  it.fails('@EK-051 Mitte (verlor 1:2) steht vor Süd (verlor 2:4); nach der Korrektur von Halbfinale 1 auf 5:1 führt der Endstand Süd vor Mitte, das Finale bleibt unverändert besetzt (C-KO-VERLIERER-NACH-GRUPPENPLATZ)', () => {
    const vorher = placesOf(turnier({ score: [2, 1] }));
    expect(vorher.mitte).toBeLessThan(vorher.sued ?? 0);
    const nachher = placesOf(turnier({ score: [5, 1] }));
    expect(nachher).toMatchObject({ nord: 1, west: 2 });
    expect(nachher.sued).toBeLessThan(nachher.mitte ?? 0);
  });

  // Ob die Korrektur das Finale neu besetzt, entscheidet der Korrekturdienst, nicht die Rechenfunktion des Endstands; ohne ihn
  // prüft ein Test hier nur sich selbst.
  it.todo('@EK-051 Wird Halbfinale 1 über den Korrekturdienst auf 5:1 korrigiert, wird im Finale nichts neu besetzt (Korrekturdienst, nicht Rechenkern)');
});

describe('Abnahme hf-xos.5: Endstand mit Finalrunde ist fest, wenn alles entschieden ist', () => {
  // ROT: `legacyStandings` liefert für Gruppen mit Finalrunde immer `provisional` (legacy.ts, Schnitt N); der Abschluss
  // blockt deshalb mit PROVISIONAL (finishPreparation.ts, Befund C-FINALRUNDE-NICHT-ABSCHLIESSBAR, Bündel 6).
  it.fails('Abnahme hf-xos.5 (kein Szenario im Record, ET-042 nennt nur „vorläufig vor dem Abschluss“): alle Spiele des Hallencup Nord entschieden → Zustand complete, jedes der 8 Teams genau einmal (C-FINALRUNDE-NICHT-ABSCHLIESSBAR)', () => {
    const result = computeFinalStandings(hallencup({ ko: [...RECORD_KO] }));
    expect(result.ranking).toHaveLength(8);
    expect(result.state).toBe('complete');
  });

  it('Gegenbeispiel: mit offenem Finale bleibt der Endstand vorläufig', () => {
    const offen = hallencup({ ko: RECORD_KO.filter((g) => g.id !== 'finale') });
    expect(computeFinalStandings(offen).state).toBe('provisional');
  });
});
