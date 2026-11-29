/**
 * Bündel B5 (hf-xos.5): Endstand für Gruppen mit Finalrunde, Record `2026-10-01_endstand-und-torschuetzen`
 * @ET-003, @ET-006, @ET-008 bis @ET-012, @ET-014, @ET-015 und `2026-10-02_ergebnisse-korrigieren` @EK-051.
 * Tests aus dem Gherkin des Records, nicht am Code abgelesen. Rot gegen den heutigen Weg (`legacyStandings`: Gruppenplatz
 * statt Wertung je Spiel für Verlierer derselben K.-o.-Runde, Teil F / A-19b) = `it.fails` mit Befund-Hinweis.
 */
import { describe, expect, it } from 'vitest';
import type { Tournament } from '../../../../types/tournament';
import { computeFinalStandings } from '..';
import type { FinalStandingRow } from '../types';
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
  // (Befund C-FINALRUNDE-AUS-STILLEM-GLEICHSTAND, Ziel @W2A-048 / GA4 A-13c). Ohne Oberfläche und Dienst ist nichts zu prüfen.
  it.todo('@ET-006 Lage „beide nicht angetreten“: die App bietet nur eine Reihenfolge mit Grund an, „Platz teilen“ nicht');
  it.todo('@ET-006 Lage „Finale als nicht ausgetragen beendet“: nur Reihenfolge mit Grund, kein „Platz teilen“');

  it('@ET-006 Gegenbeispiel: ein offenes Finale zeigt beide Finalisten vorläufig als „offen“ auf Platz 1–2, nicht als festen geteilten Platz', () => {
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
    for (const place of nachWertung) {
      expect(rows.find((row) => row.place === place)?.origin.kind).not.toBe('placementGame');
    }
    expect(rows.map((row) => row.place)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });
});

describe('@ET-009 Wer später ausscheidet, steht vor allen früher Ausgeschiedenen', () => {
  // Berg: 4 Punkte als Zweiter Gruppe B (2 Siege-Ersatz: Sieg, Remis, Niederlage) – verliert Halbfinale 1; West 4 Punkte als Dritter A.
  const groupB = [
    ['mitte', 'berg', 2, 1], ['mitte', 'ufer', 3, 0], ['mitte', 'tal', 3, 0],
    ['berg', 'ufer', 2, 1], ['berg', 'tal', 1, 1], ['ufer', 'tal', 1, 0],
  ] as const;
  const ko = [semi1({ score: [2, 1] }), semi2({ score: [3, 0] }), finale({ score: [1, 0] })];

  it('@ET-009 Berg und Süd stehen als Halbfinal-Verlierer auf 3 und 4, West auf 5, obwohl West je Spiel mehr Punkte hat als Berg', () => {
    const t = hallencup({ groupB, ko });
    const places = placesOf(t);
    expect([places.berg, places.sued].sort()).toEqual([3, 4]);
    expect(places.west).toBe(5);
  });

  it('@ET-009 Gegenbeispiel: West steht hinter beiden Halbfinal-Verlierern, auch wenn die Punkte je Spiel höher sind (1,33 gegen 1,00)', () => {
    const places = placesOf(hallencup({ groupB, ko }));
    expect(places.west).toBeGreaterThan(places.berg ?? 99);
    expect(places.west).toBeGreaterThan(places.sued ?? 99);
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
    expect(rowOf(t, 'nord').tableValues).toMatchObject({ points: 6, goalDiff: 2 });
    expect(rowOf(t, 'sued').tableValues).toMatchObject({ points: 6, goalDiff: 5 });
  });

  // ROT: heutiger Weg ordnet Verlierer derselben K.-o.-Runde nach Gruppenplatz (Nord vor Süd); der Record: Wertung je Spiel,
  // ohne direkten Vergleich und ohne Vorrang des Gruppenplatzes. Befund C-FINALRUNDE-AUS-STILLEM-GLEICHSTAND / A-19b.
  it.fails('@ET-011 Süd ist Dritter und Nord Vierter, weder der direkte Vergleich noch der Gruppenplatz ändert daran etwas (C-FINALRUNDE-AUS-STILLEM-GLEICHSTAND)', () => {
    const t = hallencup({ groupA, ko });
    expect(placesOf(t)).toMatchObject({ sued: 3, nord: 4 });
  });

  it.fails('@ET-011 beide Halbfinal-Verlierer tragen die Herkunft „Verlierer Halbfinale“ (C-FINALRUNDE-AUS-STILLEM-GLEICHSTAND)', () => {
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
  it.fails('@ET-012 Berg (1,50 Punkte, TD 0,00 je Spiel) ist Dritter, Süd (1,50 Punkte, TD −0,25 je Spiel) Vierter (C-FINALRUNDE-AUS-STILLEM-GLEICHSTAND)', () => {
    expect(placesOf(hallencup({ ko }))).toMatchObject({ berg: 3, sued: 4 });
  });

  it('@ET-012 Gegenbeispiel: nach den Gruppenspielen allein stünde Süd vorn (6 Punkte, +2 gegen 6 Punkte, +1)', () => {
    const t = hallencup({ ko });
    expect(rowOf(t, 'sued').tableValues).toMatchObject({ points: 6, goalDiff: 2 });
    expect(rowOf(t, 'berg').tableValues).toMatchObject({ points: 6, goalDiff: 1 });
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
  ])('@ET-014 %s (C-FINALRUNDE-AUS-STILLEM-GLEICHSTAND)', (_verlauf, suedVerlust) => {
    expect(dritterNach(suedVerlust)).toMatchObject({ berg: 3, sued: 4 });
  });

  it('@ET-014 1:1 nach Verlängerung, 3:4 im Strafstoßschießen: 1 Punkt, Tore 1:1 (Süd gesamt 7 Punkte, +2) – Süd vor Berg (7, +1)', () => {
    expect(dritterNach({ score: [1, 1], overtime: [0, 0], penalty: [4, 3] })).toMatchObject({ sued: 3, berg: 4 });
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

  it('@ET-015 Süd (1,75 Punkte je Spiel) ist Dritter, Berg (1,50 Punkte je Spiel) Vierter', () => {
    expect(placesOf(hallencup({ ko }))).toMatchObject({ sued: 3, berg: 4 });
  });

  it('@ET-015 Gegenbeispiel: verlöre Süd 1:2 regulär (kein Punkt), stünde Süd mit 1,50 Punkten bei Gleichstand vor Berg nur über die Tordifferenz', () => {
    const verlust = [semi1({ score: [2, 1] }), semi2({ score: [2, 1] }), finale({ score: [1, 0] })];
    expect(placesOf(hallencup({ ko: verlust }))).toMatchObject({ sued: 3, berg: 4 });
  });

  // ROT: Herkunft „Verlierer Halbfinale“ fehlt im heutigen Weg (Gruppenplatz), siehe @ET-011.
  it.fails('@ET-015 beide Verlierer tragen die Herkunft „Verlierer Halbfinale“ (C-FINALRUNDE-AUS-STILLEM-GLEICHSTAND)', () => {
    expect(rowOf(hallencup({ ko }), 'sued').origin).toEqual({ kind: 'koRound', round: 'semi' });
  });
});

describe('@EK-051 Eine Korrektur ohne neuen Sieger ordnet die Ausgeschiedenen im Endstand trotzdem neu', () => {
  // Zwei Gruppen mit je zwei Teams; Mitte und Süd haben in den übrigen Spielen dieselben Punkte und Tore (je 0 Punkte, 0:1).
  const gruppeA = [['nord', 'sued', 1, 0]] as const;
  const gruppeB = [['west', 'mitte', 1, 0]] as const;
  const vier = TEAMS.filter((team) => [H.nord, H.sued, H.west, H.mitte].includes(team.id as never)).map((team) => ({
    ...team, group: team.id === H.nord || team.id === H.sued ? 'A' : 'B',
  })).sort((x, y) => (x.id === H.mitte ? -1 : y.id === H.mitte ? 1 : 0)); // Mitte zuerst: Eingabereihenfolge bevorzugt vor Süd
  const turnier = (hf1: KoResult): Tournament => hallencup({
    teams: vier, groupA: gruppeA, groupB: gruppeB,
    ko: [semi1(hf1, 'nord', 'mitte'), semi2({ score: [4, 2] }, 'west', 'sued'), finale({ score: [1, 0] }, 'nord', 'west')],
  });

  it('@EK-051 vor der Korrektur: Mitte (verlor 1:2, TD −1) steht vor Süd (verlor 2:4, TD −2)', () => {
    const places = placesOf(turnier({ score: [2, 1] }));
    expect(places.mitte).toBeLessThan(places.sued ?? 0);
  });

  // ROT: heute ordnen Gruppenplatz und Gesamtwertung Mitte und Süd (beide Zweite, gleiche Gruppenbilanz) in Eingabereihenfolge;
  // eine Neuordnung nach den K.-o.-Spielen findet nicht statt (A-19b, Befund C-FINALRUNDE-AUS-STILLEM-GLEICHSTAND).
  it.fails('@EK-051 nach der Korrektur von Halbfinale 1 auf 5:1 für Nord führt der Endstand Süd vor Mitte; das Finale bleibt unverändert besetzt (C-FINALRUNDE-AUS-STILLEM-GLEICHSTAND)', () => {
    const vorher = turnier({ score: [2, 1] });
    const nachher = turnier({ score: [5, 1] });
    expect(placesOf(nachher)).toMatchObject({ nord: 1, west: 2 });
    const places = placesOf(nachher);
    expect(places.sued).toBeLessThan(places.mitte ?? 0);
    expect(placesOf(vorher).mitte).toBeLessThan(placesOf(vorher).sued ?? 0);
  });

  it('@EK-051 Gegenbeispiel: das Finale bleibt nach der Korrektur ohne neuen Sieger gleich besetzt (Nord und West auf 1 und 2)', () => {
    expect(placesOf(turnier({ score: [5, 1] }))).toMatchObject({ nord: 1, west: 2 });
  });
});

describe('Abnahme hf-xos.5: Endstand mit Finalrunde ist fest, wenn alles entschieden ist', () => {
  // ROT: `legacyStandings` liefert für Gruppen mit Finalrunde immer `provisional` (legacy.ts, Schnitt N); der Abschluss
  // blockt deshalb mit PROVISIONAL (finishPreparation.ts, Befund C-FINALRUNDE-NICHT-ABSCHLIESSBAR, Bündel 6).
  it.fails('Alle Spiele des Hallencup Nord entschieden → Zustand complete, jedes der 8 Teams genau einmal (C-FINALRUNDE-NICHT-ABSCHLIESSBAR)', () => {
    const result = computeFinalStandings(hallencup({ ko: [...RECORD_KO] }));
    expect(result.ranking).toHaveLength(8);
    expect(result.state).toBe('complete');
  });

  it('Gegenbeispiel: mit offenem Finale bleibt der Endstand vorläufig', () => {
    const offen = hallencup({ ko: RECORD_KO.filter((g) => g.id !== 'finale') });
    expect(computeFinalStandings(offen).state).toBe('provisional');
  });
});
