import { describe, expect, it } from 'vitest';
import { records, shootouts, tournamentNumbers } from '../figures';
import { cleanSheets } from '../rankings';
import { NIKO, NIKO_TEAMS, nikoMatch, nikolausturnier } from './nikolausturnier';

const only = (...matches: ReturnType<typeof nikoMatch>[]) => nikolausturnier({ teams: NIKO_TEAMS, matches });

describe('@DR-066 Turnier in Zahlen', () => {
  it('@DR-066 24 Spiele, 71 Tore, 2,96 Tore je Spiel, 9 Karten', () => {
    const numbers = tournamentNumbers(nikolausturnier());
    expect(numbers).toMatchObject({ matches: 24, goals: 71, cards: 9 });
    expect(numbers.goalsPerMatch?.toFixed(2)).toBe('2.96');
  });
});

describe('@DR-066 Rekorde und Strafstoßschießen', () => {
  it('@DR-066 höchster Sieg ist FC Nord – SV Süd 6:0; das torreichste Spiel steht mit Ergebnis', () => {
    const { biggestWin, mostGoals } = records(nikolausturnier());
    expect(biggestWin).toEqual([expect.objectContaining({ nameA: 'FC Nord', nameB: 'SV Süd', goalsA: 6, goalsB: 0 })]);
    expect(mostGoals).toEqual([expect.objectContaining({ nameA: 'DJK Berg', nameB: 'TSV West', goalsA: 5, goalsB: 4 })]);
  });

  it('@DR-066 Strafstoßschießen: Anzahl 1, Ergebnis 4:3', () => {
    expect(shootouts(nikolausturnier())).toEqual([expect.objectContaining({ nameA: 'FC Nord', nameB: 'SG Mitte', a: 4, b: 3 })]);
  });

  it('@DR-072 gleich hohe Siege werden alle genannt', () => {
    const { biggestWin } = records(only(nikoMatch(1, NIKO.nord, NIKO.sued, 3, 0), nikoMatch(2, NIKO.berg, NIKO.tal, 0, 3), nikoMatch(3, NIKO.west, NIKO.ost, 4, 2)));
    expect(biggestWin.map(m => m.nameA)).toEqual(['FC Nord', 'DJK Berg']);
  });

  it('nur Unentschieden: kein höchster Sieg', () => {
    expect(records(only(nikoMatch(1, NIKO.nord, NIKO.sued, 2, 2))).biggestWin).toEqual([]);
  });
});

describe('@DR-066 Tore der Verlängerung zählen, Strafstöße nicht', () => {
  it('1:1 regulär, 1:0 Verlängerung: 3 Tore, Endergebnis 2:1, kein Zu-null für den Verlierer', () => {
    const t = only(nikoMatch(1, NIKO.nord, NIKO.sued, 1, 1, { overtimeScoreA: 1, overtimeScoreB: 0, decidedBy: 'overtime' }));
    expect(tournamentNumbers(t).goals).toBe(3);
    expect(records(t).biggestWin).toEqual([expect.objectContaining({ goalsA: 2, goalsB: 1 })]);
    expect(cleanSheets(t).find(r => r.teamName === 'SV Süd')?.value).toBe(0);
  });

  it('Gegenbeispiel: 1:1 mit Strafstoßschießen 4:3 sind 2 Tore', () => {
    const t = only(nikoMatch(1, NIKO.nord, NIKO.sued, 1, 1, { decidedBy: 'penalty', penaltyScoreA: 4, penaltyScoreB: 3 }));
    expect(tournamentNumbers(t).goals).toBe(2);
  });
});

describe('@DR-065 Zahlen folgen dem gespeicherten Ergebnis', () => {
  it('@DR-065 wird das gespeicherte Ergebnis desselben Turniers geändert, ändern sich „Tore“ und „Rekorde“ (nichts zwischengespeichert)', () => {
    const t = only(nikoMatch(1, NIKO.nord, NIKO.sued, 2, 0));
    expect(tournamentNumbers(t).goals).toBe(2);
    const [match] = t.matches;
    match.scoreA = 7;
    expect(tournamentNumbers(t).goals).toBe(7);
    expect(records(t).biggestWin).toEqual([expect.objectContaining({ goalsA: 7 })]);
  });
});

describe('Wertung und ausgefallenes Spiel zählen nirgends', () => {
  it('Gegenbeispiel: weder Spiele noch Tore noch Rekorde noch Zu-null', () => {
    const t = only(
      nikoMatch(1, NIKO.nord, NIKO.sued, 9, 0, { decidedBy: 'forfeit', forfeitAbsent: 'B' }),
      nikoMatch(2, NIKO.berg, NIKO.tal, 8, 0, { matchStatus: 'skipped' }),
    );
    expect(tournamentNumbers(t)).toMatchObject({ matches: 0, goals: 0, goalsPerMatch: null });
    expect(records(t)).toEqual({ biggestWin: [], mostGoals: [] });
    expect(cleanSheets(t)).toEqual([]);
    expect(shootouts(t)).toEqual([]);
  });
});
