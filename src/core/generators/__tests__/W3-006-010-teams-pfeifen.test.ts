/** „Teams pfeifen“: die fünf Regeln @W3-006 bis @W3-010 (Record Turniertag vorbereiten). */
import { describe, it, expect } from 'vitest';
import {
  einsaetze, nummer, offen, plan, spiel, teamsAB, turnier, verstoesse, zuteilen, TEAMS_PFEIFEN,
} from './teamRefereeKit';
import { assignReferees } from '../refereeAssigner';

describe('@W3-006 gern direkt nach dem eigenen Spiel', () => {
  it('der Gast des Vorspiels geht vor einem freien Team mit kleinerem Listenplatz', () => {
    const r = zuteilen([spiel(0, 'EF'), spiel(1, 'AB'), spiel(2, 'EC')], teamsAB(6));
    expect(r.get('s1f1')).toBe(nummer('F'));
  });

  it('6 Teams, 1 Feld: ab Spiel 2 pfeift immer ein Team aus dem Spiel davor', () => {
    const t = turnier(6, 1);
    const p = plan(t);
    const ausDemSpielDavor = p.slice(1).filter((m, i) => m.referee !== undefined
      && [p[i].originalTeamA, p[i].originalTeamB].includes(t.teams[m.referee - 1].id));
    expect(ausDemSpielDavor).toHaveLength(14);
  });
});

describe('@W3-007 nie während eines eigenen Spiels', () => {
  it('8 Teams, 3 Felder: weder eigene Partie noch Überschneidung noch zwei Spiele zugleich', () => {
    const t = turnier(8, 3);
    const p = plan(t);
    expect(verstoesse(p, t.teams)).toEqual([]);
    expect(p.some((m) => m.referee !== undefined)).toBe(true);
  });

  it('beendetes Spiel, das sich überschneidet, hält weder Team noch Schiedsrichter fest', () => {
    const teams = teamsAB(6).map((team, i) => (i === 2 || i === 3 ? { ...team, isRemoved: true } : team));
    const r = zuteilen([spiel(0, 'AB'), spiel(0, 'EF', { field: 2, released: true, referee: nummer('A') })], teams);
    expect(r.get('s0f1')).toBe(nummer('E'));
  });

  it('Gegenbeispiel: läuft das andere Spiel noch, ist niemand frei', () => {
    const r = zuteilen([spiel(0, 'AB'), spiel(0, 'CD', { field: 2 })], teamsAB(4));
    expect([...r.values()]).toEqual([undefined, undefined]);
  });

  it('ein entferntes Team pfeift nie, die Nummern der anderen bleiben', () => {
    const teams = teamsAB(4).map((team, i) => (i === 0 ? { ...team, isRemoved: true } : team));
    const r = zuteilen([spiel(0, 'BC')], teams);
    expect(r.get('s0f1')).toBe(nummer('D'));
  });
});

describe('@W3-008 direkt vor dem eigenen Spiel nur, wenn kein anderes Team frei ist', () => {
  it('B ist frei und spielt nicht direkt danach → B', () => {
    expect(zuteilen([spiel(1, 'CD'), spiel(2, 'AE')], teamsAB(5)).get('s1f1')).toBe(nummer('B'));
  });

  it('das geht vor „so gleich oft wie möglich“', () => {
    const r = zuteilen([spiel(0, 'DE', { referee: nummer('A') }), spiel(1, 'CD'), spiel(2, 'BE')], teamsAB(5));
    expect(r.get('s1f1')).toBe(nummer('A'));
  });

  it('alle anderen spielen oder pfeifen → A trotz des nächsten Spiels, das zweite Spiel bleibt offen', () => {
    const r = zuteilen([spiel(0, 'CD'), spiel(0, 'BE', { field: 2 }), spiel(1, 'AC')], teamsAB(5));
    expect(r.get('s0f1')).toBe(nummer('A'));
    expect(r.get('s0f2')).toBeUndefined();
  });
});

describe('@W3-009 so gleich oft wie möglich', () => {
  it.each([[6, 1], [6, 2]])('%i Teams, %i Feld(er): jedes Team 2- bis 3-mal', (teams, felder) => {
    const counts = einsaetze(plan(turnier(teams, felder)), teams);
    expect(Math.min(...counts)).toBeGreaterThanOrEqual(2);
    expect(Math.max(...counts)).toBeLessThanOrEqual(3);
  });

  it.each([[8, 3], [7, 1]])('%i Teams, %i Feld(er): der Ausgleich gibt jedem Team 3 Einsätze', (teams, felder) => {
    expect(einsaetze(plan(turnier(teams, felder)), teams)).toEqual(Array.from({ length: teams }, () => 3));
  });

  it('die Reihenfolge der Spiele in der Liste ändert nichts', () => {
    const t = turnier(9, 3);
    const spiele = plan(t).map((m) => ({ ...m, referee: undefined }));
    const vor = new Map(assignReferees(spiele, t.teams, TEAMS_PFEIFEN).map((m) => [m.id, m.referee]));
    const rueck = new Map(assignReferees([...spiele].reverse(), t.teams, TEAMS_PFEIFEN).map((m) => [m.id, m.referee]));
    expect(rueck).toEqual(vor);
  });
});

describe('@W3-010 ohne freies Team bleibt das Spiel offen', () => {
  it('4 Teams, 2 Felder: alle 6 Spiele offen', () => {
    const p = plan(turnier(4, 2));
    expect(p).toHaveLength(6);
    expect(offen(p)).toBe(6);
  });

  it('die Paarung eines Finalspiels steht noch nicht fest: 8 Teams, 2 Gruppen, Halbfinale → 4 offen', () => {
    const p = plan(turnier(8, 2, { finalsConfig: { preset: 'top-4' } }, 2));
    const finale = p.filter((m) => m.phase !== 'groupStage');
    expect(finale).toHaveLength(4);
    expect(offen(finale)).toBe(4);
    expect(offen(p)).toBe(4);
  });

  it('7 Teams, 2 Felder, Feld 2 um 3 Minuten versetzt: durch Umbesetzen bleibt nichts offen', () => {
    const t = turnier(7, 2);
    const versetzt = plan(t).map((m) => (m.field === 2
      ? { ...m, referee: undefined, startTime: new Date(m.startTime.getTime() + 180_000), endTime: new Date(m.endTime.getTime() + 180_000) }
      : { ...m, referee: undefined }));
    const r = assignReferees(versetzt, t.teams, TEAMS_PFEIFEN);
    expect(offen(r)).toBe(0);
    expect(verstoesse(r, t.teams)).toEqual([]);
  });
});

/** Review #845: die alte Regel teilte in 14 von 2557 frischen Plänen dasselbe Team zwei gleichzeitigen Spielen zu. */
describe('@W3-007 Stichprobe mit Halbzeitpause und eigener Spielzeit der Finalrunde', () => {
  const formen: Array<[string, ReturnType<typeof turnier>]> = [];
  for (let teams = 3; teams <= 12; teams++) {
    for (let felder = 1; felder <= 4; felder++) {
      for (const mehr of [{}, { minRestSlots: 0, groupPhaseBreakDuration: 0 }, { gamePeriods: 2, halftimeBreak: 3 }]) {
        formen.push([`${String(teams)}/${String(felder)} ${JSON.stringify(mehr)}`, turnier(teams, felder, mehr)]);
      }
    }
  }
  for (const teams of [8, 9, 10, 12, 16]) {
    for (let felder = 1; felder <= 4; felder++) {
      for (const gruppen of teams >= 16 ? [2, 4] : [2]) {
        formen.push([`${String(teams)}/${String(felder)} ${String(gruppen)} Gruppen, Finale länger`, turnier(teams, felder, {
          finalsConfig: { preset: 'top-4' }, gamePeriods: 2, halftimeBreak: 2, finalRoundGameDuration: 17, finalRoundBreakDuration: 4,
        }, gruppen)]);
      }
    }
  }

  it(`${String(formen.length)} Formen: nie während eines eigenen Spiels, nie doppelt`, { timeout: 60_000 }, () => {
    const fehler = formen.flatMap(([name, t]) => verstoesse(plan(t), t.teams).map((v) => `${name}: ${v}`));
    expect(fehler).toEqual([]);
  });
});
