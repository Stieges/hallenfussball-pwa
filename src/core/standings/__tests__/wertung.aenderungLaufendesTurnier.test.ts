/**
 * Ist-Aufnahme zum Befund C-WERTUNG-AENDERN-IM-LAUFENDEN-TURNIER (hf-xos.18), Ebene Core.
 * Punkteschema und Wertungsreihenfolge lassen sich im laufenden Turnier ändern; die Folgen waren nie getestet.
 * Aus dem Gherkin abgeleitet, nicht am Code abgelesen:
 *   @W2A-006 (`2026-09-27_wizard-regelinhalte`), @TM-106, @TM-107, @TM-018, @TM-019 (`2026-10-01_turniermodi`).
 * Rot gegen die Anforderung = `it.fails` mit Befund-Verweis. Kein Produktivcode.
 */
import { describe, expect, it } from 'vitest';
import type { Match, Team, Tournament } from '../../../types/tournament';
import { createMockTournament } from '../../../test/factories';
import { groupRank, testUuid, vs } from '../../../test/matchSlotFixtures';
import { applyCompleteGroup } from '../../repositories/localGroupCompletion';
import { groupState } from '../../services/GroupCompletionService';
import { completionEffect, planCompletion } from '../../services/groupCompletionPlan';
import { pendingSlot, slotTeamId } from '../../models/matchSlot';
import { OVERALL_GROUP } from '../../models/standingsGroups';
import { rankTournamentGroup } from '../tournamentTable';
import { BFV_ORDER, GD_FIRST_ORDER, POINTS_210, POINTS_310 } from './fixtures';

/** Ergebnis `[Heim-Index, Gast-Index, Tore Heim, Tore Gast]` innerhalb der Gruppe. */
type Ergebnis = readonly [number, number, number, number];

interface Gruppe {
  teams: Team[];
  matches: Match[];
}

/** Gruppe mit beendeten Spielen; Team-IDs ab `seed`, Spiel-IDs mit Gruppenpräfix. */
function gruppe(group: string, seed: number, namen: readonly string[], ergebnisse: readonly Ergebnis[]): Gruppe {
  const teams = namen.map((name, i): Team => ({ id: testUuid(seed + i), name, group }));
  const matches = ergebnisse.map(([h, g, a, b], i): Match => ({
    id: `${group}-${i + 1}`, round: i + 1, field: 1, ...vs(teams[h].id, teams[g].id),
    matchStatus: 'finished', scoreA: a, scoreB: b, decidedBy: 'regular', group,
  }));
  return { teams, matches };
}

const NORD = testUuid(200);
const SUED = testUuid(201);

/**
 * Gruppe A: FC Nord und SV Süd je 6 Punkte; Nord gewann das direkte Spiel 1:0, Süd hat die bessere Tordifferenz.
 * Mit „Punkte, direkter Vergleich, Tordifferenz, Tore“ führt Nord, mit „Punkte, Tordifferenz, Tore, direkter Vergleich“ Süd.
 */
const GRUPPE_A = gruppe('A', 200, ['FC Nord', 'SV Süd', 'TSV West', 'SC Ost'], [
  [0, 1, 1, 0], [0, 2, 1, 0], [0, 3, 0, 1], [1, 2, 5, 0], [1, 3, 5, 0], [2, 3, 2, 0],
]);

const halbfinale = (): Match[] => [
  { id: 'hf1', round: 1, field: 1, slotA: groupRank('A', 1), slotB: groupRank('B', 2), isFinal: true, label: '1. Halbfinale', matchStatus: 'scheduled' },
  { id: 'hf2', round: 2, field: 1, slotA: groupRank('B', 1), slotB: groupRank('A', 2), isFinal: true, label: '2. Halbfinale', matchStatus: 'scheduled' },
];

const turnier = (extra: Partial<Tournament> = {}): Tournament => createMockTournament({
  status: 'published', groupSystem: 'groupsAndFinals', pointSystem: POINTS_310, placementLogic: BFV_ORDER,
  teams: GRUPPE_A.teams, matches: [...GRUPPE_A.matches, ...halbfinale()], ...extra,
});

const seite = (t: Tournament, id: string, side: 'slotA' | 'slotB') => t.matches.find((m) => m.id === id)![side];
const punkteVon = (t: Tournament, group: string, teamId: string): number | undefined =>
  rankTournamentGroup(t, group).rows.find((r) => r.team.id === teamId)?.points;
const reihenfolge = (t: Tournament, group: string): string[] => rankTournamentGroup(t, group).rows.map((r) => r.team.id);

/** Gruppe A über den Abschluss geschlossen (Reihenfolge der Tabelle bei geltender Wertung). */
function abgeschlossen(): Tournament {
  const offen = turnier();
  const plan = planCompletion(offen, 'A');
  if (plan.code !== 'READY') {
    throw new Error(`Testlage: Gruppe A nicht abschließbar (${plan.code})`);
  }
  const { tournament } = applyCompleteGroup(offen, plan.request);
  if (tournament === undefined) {
    throw new Error('Testlage: Abschluss liefert kein Turnier');
  }
  return tournament;
}

describe('Befund C-WERTUNG-AENDERN-IM-LAUFENDEN-TURNIER, Ebene Core: Wertung im laufenden Turnier ändern', () => {
  it('Testlage: unter BFV führt FC Nord, unter „Tordifferenz zuerst“ führt SV Süd (sonst beweisen die Tests nichts)', () => {
    expect(reihenfolge(turnier(), 'A').slice(0, 2)).toEqual([NORD, SUED]);
    expect(reihenfolge(turnier({ placementLogic: GD_FIRST_ORDER }), 'A').slice(0, 2)).toEqual([SUED, NORD]);
  });

  it('@W2A-006 [Core] Punkteschema 3/1/0 → 2/1/0 im laufenden Turnier: die Tabelle wird sofort neu berechnet (FC Nord 6 → 4 Punkte)', () => {
    const laufend = turnier();
    expect(punkteVon(laufend, 'A', NORD)).toBe(6);
    const geaendert: Tournament = { ...laufend, pointSystem: POINTS_210 };
    expect(punkteVon(geaendert, 'A', NORD)).toBe(4);
    expect(punkteVon(geaendert, 'A', SUED)).toBe(4);
  });

  it('@TM-107 [Core] vor dem ersten Gruppenabschluss ändert das Punkteschema nur die Tabelle: Besetzung der Finalrunde und Zustand bleiben', () => {
    const vorher = turnier();
    expect(groupState(vorher, 'A')).toBe('finished');
    const nachher: Tournament = { ...vorher, pointSystem: POINTS_210 };
    expect(punkteVon(nachher, 'A', NORD)).toBe(4); // Tabelle sofort neu
    expect(groupState(nachher, 'A')).toBe('finished'); // nichts abgeschlossen, nichts veraltet, nichts zu bestätigen
    expect(seite(nachher, 'hf1', 'slotA')).toEqual(pendingSlot({ kind: 'groupRank', group: 'A', rank: 1 }));
    expect(seite(nachher, 'hf2', 'slotB')).toEqual(pendingSlot({ kind: 'groupRank', group: 'A', rank: 2 }));
  });

  it('@TM-106 [Core] Wertungsreihenfolge nach dem Abschluss ändern: Vorschau zeigt SV Süd im Halbfinale 1 und FC Nord im Halbfinale 2; nach dem Bestätigen sind beide neu besetzt (reassigned), Gruppe A bleibt abgeschlossen', () => {
    const geschlossen = abgeschlossen();
    expect(slotTeamId(seite(geschlossen, 'hf1', 'slotA'))).toBe(NORD); // Ausgangslage: 1. FC Nord, 2. SV Süd
    expect(slotTeamId(seite(geschlossen, 'hf2', 'slotB'))).toBe(SUED);
    const geaendert: Tournament = { ...geschlossen, placementLogic: GD_FIRST_ORDER };

    const plan = planCompletion(geaendert, 'A');
    expect(plan.code).toBe('READY');
    if (plan.code !== 'READY') {
      return;
    }
    const vorschau = completionEffect(plan.preview, 'A', plan.request.ranking).map((e) => [e.label, e.side, e.teamId]);
    expect(vorschau).toEqual([['1. Halbfinale', 'A', SUED], ['2. Halbfinale', 'B', NORD]]);

    const { tournament, result } = applyCompleteGroup(geaendert, plan.request);
    expect(slotTeamId(seite(tournament!, 'hf1', 'slotA'))).toBe(SUED);
    expect(slotTeamId(seite(tournament!, 'hf2', 'slotB'))).toBe(NORD);
    expect(result.status === 'ok' && result.changed.map((c) => [c.matchId, c.side, c.result])).toEqual([
      ['hf1', 'A', 'reassigned'], ['hf2', 'B', 'reassigned'],
    ]);
    expect(groupState(tournament!, 'A')).toBe('completed');
  });

  // Befund C-WERTUNG-AENDERN-IM-LAUFENDEN-TURNIER (hf-xos.18): @TM-106 nicht gebaut – die Änderung der Wertungsreihenfolge
  // lässt den Abschluss unberührt (Rangfolge eingefroren, @ET-022); nichts erkennt, dass die Besetzung nicht mehr zur Tabelle passt.
  it.fails('@TM-106 [Core] nach der Änderung der Wertungsreihenfolge erkennt die App die Abweichung: Gruppe A „abgeschlossen“ mit Marke „Besetzung prüfen“ (stale), der Dialog steht an', () => {
    const geaendert: Tournament = { ...abgeschlossen(), placementLogic: GD_FIRST_ORDER };
    expect(reihenfolge(geaendert, 'A').slice(0, 2)).toEqual([SUED, NORD]); // Tabelle zeigt die neue Reihenfolge
    expect(groupState(geaendert, 'A')).toBe('stale'); // heute: 'completed', Besetzung bleibt still bei der alten Reihenfolge
  });
});

/** 12 Teams in drei Gruppen; je Gruppe stehen Erster und Zweiter fest, die Zweiten sind die Frage. */
function dreiGruppen(a: Gruppe, b: Gruppe, c: Gruppe, punktesystem: Tournament['pointSystem'], ko: Match[]): Tournament {
  return createMockTournament({
    status: 'published', groupSystem: 'groupsAndFinals', pointSystem: punktesystem, placementLogic: BFV_ORDER,
    teams: [...a.teams, ...b.teams, ...c.teams], matches: [...a.matches, ...b.matches, ...c.matches, ...ko],
  });
}

/** „Erster Gruppe C gegen bester Zweiter“ – Herkunft „bestSecond“ wie im vorhandenen Vorlagen-Schema (`tournamentSchemas.ts`). */
const halbfinale2 = (): Match => ({
  id: 'hf2', round: 1, field: 1, slotA: groupRank('C', 1), slotB: groupRank('bestSecond', 2), isFinal: true,
  label: '2. Halbfinale', matchStatus: 'scheduled',
});

function schliesse(t: Tournament, group: string): Tournament {
  const plan = planCompletion(t, group);
  if (plan.code !== 'READY') {
    throw new Error(`Testlage: Gruppe ${group} nicht abschließbar (${plan.code})`);
  }
  return applyCompleteGroup(t, plan.request).tournament!;
}

// Gruppen zu je 4 Teams: 1. Platz vorn, 2. Platz an Index 1. IDs: A ab 500, B ab 600, C ab 700.
// A: Nord, Süd (7 Punkte: 1:1 gegen Nord, zwei Siege), West, Ost – Nord führt nach Tordifferenz bei gleichen 7 Punkten.
const A4 = gruppe('A', 500, ['FC Nord', 'SV Süd', 'TSV West', 'SC Ost'], [
  [0, 1, 1, 1], [0, 2, 2, 0], [0, 3, 2, 0], [1, 2, 1, 0], [1, 3, 1, 0], [2, 3, 1, 0],
]);
// B: Berg 9 Punkte, Ufer 6 (Siege gegen Hafen und Tal, Niederlage gegen Berg).
const B4 = gruppe('B', 600, ['DJK Berg', 'VfB Ufer', 'SV Hafen', 'TuS Tal'], [
  [0, 1, 1, 0], [0, 2, 1, 0], [0, 3, 1, 0], [1, 2, 1, 0], [1, 3, 1, 0], [2, 3, 1, 0],
]);
// C: Mitte 9 Punkte, Mühle 4 (Sieg, Unentschieden, Niederlage gegen Mitte).
const C4 = gruppe('C', 700, ['SG Mitte', 'SC Mühle', 'TSV Au', 'SV Eck'], [
  [0, 1, 1, 0], [0, 2, 1, 0], [0, 3, 1, 0], [1, 2, 1, 0], [1, 3, 1, 1], [2, 3, 1, 0],
]);

describe('Befund C-WERTUNG-AENDERN-IM-LAUFENDEN-TURNIER, Ebene Core: „Bester Zweiter“ nach der Wertungsreihenfolge', () => {
  const zweite4 = (): Tournament => dreiGruppen(A4, B4, C4, POINTS_310, [halbfinale2()]);

  it('Testlage @TM-018: die Zweiten haben SV Süd 7, VfB Ufer 6, SC Mühle 4 Punkte', () => {
    const t = zweite4();
    expect([punkteVon(t, 'A', A4.teams[1].id), punkteVon(t, 'B', B4.teams[1].id), punkteVon(t, 'C', C4.teams[1].id)]).toEqual([7, 6, 4]);
    expect([reihenfolge(t, 'A')[1], reihenfolge(t, 'B')[1], reihenfolge(t, 'C')[1]]).toEqual([A4.teams[1].id, B4.teams[1].id, C4.teams[1].id]);
  });

  // Befund C-WERTUNG-AENDERN-IM-LAUFENDEN-TURNIER (hf-xos.18): „bester Zweiter“ ist nicht gebaut – die Herkunft einer Spielseite
  // kennt nur Gruppenrang und Spielergebnis (`SlotSourceSchema`), `placeFollowUps` besetzt nur je eine Gruppe, es gibt keinen Vergleich über Gruppen.
  it.fails('@TM-018 [Core] 3 Gruppen zu je 4 Teams, 3/1/0: nach dem Abschluss der letzten Gruppe ist die Gastseite von Halbfinale 2 „SV Süd“', () => {
    const nachAbschluss = ['A', 'B', 'C'].reduce(schliesse, zweite4());
    expect(slotTeamId(seite(nachAbschluss, 'hf2', 'slotB'))).toBe(A4.teams[1].id);
  });

  it('@TM-018 [Core] Vergleich der drei Zweiten über die Gruppen nach „Punkte“ (gruppenübergreifende Tabelle): SV Süd vor VfB Ufer vor SC Mühle', () => {
    const zweite = [A4.teams[1].id, B4.teams[1].id, C4.teams[1].id];
    const alle = reihenfolge(zweite4(), OVERALL_GROUP).filter((id) => zweite.includes(id));
    expect(alle).toEqual(zweite);
  });
});

describe('Befund C-WERTUNG-AENDERN-IM-LAUFENDEN-TURNIER, Ebene Core: „Bester Zweiter“ bei ungleich großen Gruppen', () => {
  // A: 5 Teams. Nord 10 Punkte, SV Süd 8 aus 4 Spielen (zwei Siege, zwei Unentschieden). Indizes: 0 Nord, 1 Süd, 2 West, 3 Ost, 4 Tal.
  const A5 = gruppe('A', 500, ['FC Nord', 'SV Süd', 'TSV West', 'SC Ost', 'TuS Tal'], [
    [0, 1, 1, 1], [0, 2, 2, 0], [0, 3, 2, 0], [0, 4, 2, 0],
    [1, 2, 0, 0], [1, 3, 1, 0], [1, 4, 1, 0],
    [2, 3, 1, 0], [2, 4, 2, 0], [3, 4, 1, 0],
  ]);
  // B: Berg und VfB Ufer je 7 aus 3 Spielen (Berg 1:1 gegen Ufer, Berg höhere Tordifferenz).
  const B4u = gruppe('B', 600, ['DJK Berg', 'VfB Ufer', 'SV Hafen', 'TuS Fels'], [
    [0, 1, 1, 1], [0, 2, 3, 0], [0, 3, 3, 0], [1, 2, 1, 0], [1, 3, 1, 0], [2, 3, 1, 0],
  ]);
  // C: Mitte 9, SC Mühle 6 aus 3 Spielen (Niederlage gegen Mitte, zwei Siege).
  const C4u = gruppe('C', 700, ['SG Mitte', 'SC Mühle', 'TSV Au', 'SV Eck'], [
    [0, 1, 1, 0], [0, 2, 1, 0], [0, 3, 1, 0], [1, 2, 1, 0], [1, 3, 1, 0], [2, 3, 1, 0],
  ]);
  const ungleich = (): Tournament => dreiGruppen(A5, B4u, C4u, POINTS_310, [halbfinale2()]);

  it('Testlage @TM-019: die Zweiten haben SV Süd 8 Punkte aus 4 Spielen, VfB Ufer 7 aus 3, SC Mühle 6 aus 3', () => {
    const t = ungleich();
    const zeile = (g: string, id: string) => rankTournamentGroup(t, g).rows.find((r) => r.team.id === id)!;
    expect([zeile('A', A5.teams[1].id), zeile('B', B4u.teams[1].id), zeile('C', C4u.teams[1].id)].map((r) => [r.points, r.played])).toEqual([[8, 4], [7, 3], [6, 3]]);
    expect([reihenfolge(t, 'A')[1], reihenfolge(t, 'B')[1], reihenfolge(t, 'C')[1]]).toEqual([A5.teams[1].id, B4u.teams[1].id, C4u.teams[1].id]);
  });

  // Befund C-WERTUNG-AENDERN-IM-LAUFENDEN-TURNIER (hf-xos.18): „bester Zweiter“ ist nicht gebaut (siehe @TM-018); zusätzlich fehlt die Rechnung „Punkte je Spiel“.
  it.fails('@TM-019 [Core] Gruppe A mit 5, B und C mit je 4 Teams: „bester Zweiter“ ist VfB Ufer (2,33 Punkte je Spiel), nicht SV Süd (2,00)', () => {
    const nachAbschluss = ['A', 'B', 'C'].reduce(schliesse, ungleich());
    expect(slotTeamId(seite(nachAbschluss, 'hf2', 'slotB'))).toBe(B4u.teams[1].id);
  });

  // Befund C-WERTUNG-AENDERN-IM-LAUFENDEN-TURNIER (hf-xos.18): die gruppenübergreifende Tabelle (`crossGroup`) vergleicht Punkte, nicht Punkte je Spiel.
  it.fails('@TM-019 [Core] Vergleich der drei Zweiten über die Gruppen „je Spiel gerechnet“: VfB Ufer (2,33) vor SV Süd (2,00)', () => {
    const zweite = [A5.teams[1].id, B4u.teams[1].id, C4u.teams[1].id];
    const alle = reihenfolge(ungleich(), OVERALL_GROUP).filter((id) => zweite.includes(id));
    expect(alle[0]).toBe(B4u.teams[1].id);
  });
});
