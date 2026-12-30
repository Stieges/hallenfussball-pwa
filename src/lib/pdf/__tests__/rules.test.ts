/**
 * Regelzeilen des Spielplan-PDFs (B-28a3-3a, @DR-006, @DR-007, @DR-008, @DR-015, @DR-020, @DR-022).
 * Reine Logik mit der echten Ressource (`translatorFor`); kein Zeichnen. Die K.-o.-Runden kommen aus dem
 * erzeugten Plan (Fixliste B-28a3-3a, Punkt 1), nicht aus der Voreinstellung.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_MATCH_COCKPIT_SETTINGS, type Match, type PlacementCriterion, type Team, type Tournament } from '../../../types/tournament';
import { koLines, pdfRuleLines, pdfRulesFrom, type PdfRules } from '../rules';
import { buildPdfTexts } from '../translations';
import { hallencupSchedule, hallencupTournament } from './pdfFixture';
import { translatorFor } from './pdfText';
import { testUuid } from '../../../test/testIds';
import { storedMatches } from './storedSchedule';
import { generateFullSchedule } from '../../../core/generators';
import { pendingSlot } from '../../../core/models/matchSlot';

const de = buildPdfTexts(translatorFor('de'), 'de');
const en = buildPdfTexts(translatorFor('en'), 'en');

const BFV = 'BFV-Richtlinien für Futsal und private Hallenturniere';

/** Platzierungslogik mit den echten Kriterium-IDs des Turnier-Assistenten. */
const PLACEMENT: PlacementCriterion[] = [
  { id: 'points', enabled: true },
  { id: 'goalDifference', enabled: true },
  { id: 'goalsFor', enabled: true },
  { id: 'directComparison', enabled: true },
];

/** 16 Teams in vier Gruppen für die Achtelfinal-Konstellation (Plan über den echten Generator). */
const TEAMS_16: Team[] = Array.from({ length: 16 }, (_, i) => ({
  id: testUuid(i + 1),
  name: `Team ${i + 1}`,
  group: 'ABCD'[i % 4],
}));

/**
 * Regeln des „Hallencup Nord“ mit Überschreibungen. Der Plan kommt aus dem echten Generator, damit die
 * K.-o.-Runden aus den erzeugten Spielen stammen. Das Regelwerk kommt nur, wenn es angegeben ist.
 */
function rulesOf(overrides: Partial<Tournament> = {}, rulebook?: string): PdfRules {
  const tournament = hallencupTournament({ placementLogic: PLACEMENT, ...overrides });
  return { ...pdfRulesFrom(tournament, hallencupSchedule(tournament)), rulebook };
}

describe('Adapter pdfRulesFrom (@DR-006)', () => {
  it('liest das Regelwerk, wenn das Feld am Turnier steht', () => {
    const tournament = Object.assign(hallencupTournament(), { rulebook: BFV });
    expect(pdfRulesFrom(tournament, hallencupSchedule(tournament)).rulebook).toBe(BFV);
  });

  it('liefert kein Regelwerk, solange das Feld fehlt (w1 noch nicht gemergt)', () => {
    const tournament = hallencupTournament();
    expect(pdfRulesFrom(tournament, hallencupSchedule(tournament)).rulebook).toBeUndefined();
  });
});

describe('Pflichtzeilen Kopf (@DR-006): Hallencup mit BFV-Regelwerk', () => {
  it('@DR-006 Modus, Wertung, Gleichstand, Spielzeit mit Zeitstrafe, Regelwerk in dieser Reihenfolge', () => {
    expect(pdfRuleLines(rulesOf({}, BFV), de)).toEqual([
      'Modus: 2 Gruppen + Finalrunde',
      'Wertung: Punkte – Tordifferenz – Tore – direkter Vergleich',
      'Gleichstand auf Platz 1: Strafstoßschießen',
      'Spielzeit: 10 Minuten · Zeitstrafe 2 Minuten',
      `Regelwerk: ${BFV}`,
    ]);
  });

  it('@DR-006 die K.-o.-Entscheidung steht als eine Zeile über der Finalrunde', () => {
    const rules = rulesOf({ finalsConfig: { preset: 'top-4', tiebreaker: 'shootout' } }, BFV);
    expect(koLines(rules, de)).toEqual(['K.-o.: bei Gleichstand Strafstoßschießen, 5 Schützen je Team']);
  });
});

describe('Regelzeilen folgen den Einstellungen (@DR-020)', () => {
  const PRIMARY_ROWS: Array<[string, Partial<Tournament>, string]> = [
    [
      'keine Zeitstrafe',
      { matchCockpitSettings: { ...DEFAULT_MATCH_COCKPIT_SETTINGS, timePenaltyDurationSeconds: 0 } },
      'Spielzeit: 10 Minuten',
    ],
    [
      'Gruppen 10 Minuten, Finalrunde 12 Minuten',
      { finalRoundGameDuration: 12 },
      'Spielzeit: Gruppen 10 Minuten · Finalrunde 12 Minuten · Zeitstrafe 2 Minuten',
    ],
    [
      'Sieg 2, Unentschieden 1',
      { pointSystem: { win: 2, draw: 1, loss: 0 } },
      'Wertung: Sieg 2, Unentschieden 1 Punkt · Punkte – Tordifferenz – Tore – direkter Vergleich',
    ],
    [
      'direkter Vergleich vor Tordifferenz',
      {
        placementLogic: [
          { id: 'points', enabled: true },
          { id: 'directComparison', enabled: true },
          { id: 'goalDifference', enabled: true },
          { id: 'goalsFor', enabled: true },
        ],
      },
      'Wertung: Punkte – direkter Vergleich – Tordifferenz – Tore',
    ],
    [
      'jeder gegen jeden ohne Finalrunde',
      { groupSystem: 'roundRobin', finalsConfig: { preset: 'none' } },
      'Modus: Jeder gegen jeden',
    ],
  ];

  it.each(PRIMARY_ROWS)('@DR-020 Zeile im Kopf für %s', (_name, overrides, line) => {
    expect(pdfRuleLines(rulesOf(overrides), de)).toContain(line);
  });

  it('@DR-020 jeder gegen jeden ohne Finalrunde: keine K.-o.-Zeile', () => {
    expect(koLines(rulesOf({ groupSystem: 'roundRobin', finalsConfig: { preset: 'none' } }), de)).toEqual([]);
  });

  it('@DR-020 Gegenbeispiel 3/1/0: kein Punkte-Zusatz in der Wertung', () => {
    const lines = pdfRuleLines(rulesOf({ pointSystem: { win: 3, draw: 1, loss: 0 } }), de);
    expect(lines).toContain('Wertung: Punkte – Tordifferenz – Tore – direkter Vergleich');
  });
});

describe('Regeln folgen dem erzeugten Plan, nicht der Voreinstellung (Fixliste 1)', () => {
  it('jeder gegen jeden mit gespeicherter Voreinstellung top-4: keine K.-o.-Zeile, Spielzeit ohne Finalrunde', () => {
    const rules = rulesOf({ groupSystem: 'roundRobin', finalRoundGameDuration: 12, finalsConfig: { preset: 'top-4', tiebreaker: 'shootout' } });
    expect(koLines(rules, de)).toEqual([]);
    expect(pdfRuleLines(rules, de)).toContain('Spielzeit: 10 Minuten · Zeitstrafe 2 Minuten');
  });

  it('eine Gruppe mit top-8: keine K.-o.-Zeile, weil keine Finalrunde entsteht', () => {
    const teams = hallencupTournament().teams.map(team => ({ ...team, group: 'A' }));
    expect(koLines(rulesOf({ numberOfGroups: 1, teams, finalsConfig: { preset: 'top-8', tiebreaker: 'shootout' } }), de)).toEqual([]);
  });

  it('@TM-142 Gegenbeispiel: eine Gruppe mit top-4 spielt Halbfinale (1.–4., 2.–3.) – die K.-o.-Zeile steht', () => {
    const teams = hallencupTournament().teams.map(team => ({ ...team, group: 'A' }));
    expect(koLines(rulesOf({ numberOfGroups: 1, teams, finalsConfig: { preset: 'top-4', tiebreaker: 'shootout' } }), de))
      .toEqual(['K.-o.: bei Gleichstand Strafstoßschießen, 5 Schützen je Team']);
  });

  it('top-8 mit zwei Gruppen und Viertelfinal-Regel: keine Zeile „Viertelfinale“', () => {
    // 2 × 4 mit gespeichertem „top-8“ und Spielen ohne Viertelfinale: bisher als Halbfinale gespielt (@TM-229)
    const matches = storedMatches(hallencupTournament({ finalsConfig: { preset: 'top-4' } }));
    const rules = rulesOf({
      matches, finalsConfig: { preset: 'top-8', tiebreakerByRound: { quarterfinal: 'goldenGoal' } },
    });
    expect(koLines(rules, de).join('\n')).not.toContain('Viertelfinale');
  });

  it('genau ein Platzierungsspiel (Spiel um Platz 3) heißt auch in der K.-o.-Zeile so, nicht „Platzierungsspiele“', () => {
    const rules = rulesOf({ finalsConfig: { preset: 'top-4', tiebreakerByRound: { semifinal: 'goldenGoal' } } });
    expect(koLines(rules, de)).toEqual([
      'Halbfinale: bei Gleichstand Golden Goal',
      // ZA-3 (E1, @SL-145): ohne Regel gilt „Verlängerung, dann Strafstoßschießen“.
      'Spiel um Platz 3 und Finale: bei Gleichstand Verlängerung, dann Strafstoßschießen, 5 Schützen je Team',
    ]);
  });

  it('@DR-015 Platzierungsspiele in mehreren Spielen (3/5/7) heißen „Platzierungsspiele“', () => {
    const rules = rulesOf({
      finalsConfig: { preset: 'all-places', tiebreakerByRound: { semifinal: 'goldenGoal' } },
    });
    expect(koLines(rules, de)).toEqual([
      'Halbfinale: bei Gleichstand Golden Goal',
      'Platzierungsspiele und Finale: bei Gleichstand Verlängerung, dann Strafstoßschießen, 5 Schützen je Team',
    ]);
  });

  it('top-16 gemischt: Aufzählung mit Komma und „und“, Viertelfinale und Platzierungsspiele in einer Zeile', () => {
    const tournament = hallencupTournament({
      groupSystem: 'groupsAndFinals',
      numberOfGroups: 4,
      numberOfTeams: 16,
      teams: TEAMS_16,
      placementLogic: PLACEMENT,
      finalsConfig: { preset: 'top-16', tiebreaker: 'goldenGoal', tiebreakerByRound: { semifinal: 'shootout' } },
    });
    // 4 Gruppen: nur noch als gespeichertes Turnier (Lesepfad). Die alte Bauart hat auch Spiele um Platz 5 und 7 aus den
    // Viertelfinal-Verlierern; die erzeugt der Generator seit B1.4 nicht mehr, deshalb stehen sie hier von Hand.
    const matches = storedMatches({ ...tournament, finalsConfig: { preset: 'top-8' } });
    const quarter = matches.filter((m) => m.phase === 'quarterfinal');
    const placement = (finalType: 'fifthSixth' | 'seventhEighth', from: number, label: string): Match => {
      const [a, b] = [quarter[from], quarter[from + 1]].map((q) => ({ kind: 'matchResult' as const, matchId: q.id, role: 'loser' as const }));
      return { id: testUuid(990 + from), round: 90 + from, field: 1, label, finalType, isFinal: true, phase: 'final',
        matchNumber: 90 + from, slotA: pendingSlot(a), slotB: pendingSlot(b), originA: a, originB: b };
    };
    const stored = { ...tournament, matches: [
      ...matches, placement('seventhEighth', 2, 'Spiel um Platz 7'), placement('fifthSixth', 0, 'Spiel um Platz 5'),
    ] };
    const rules = { ...pdfRulesFrom(stored, generateFullSchedule(stored)), rulebook: undefined };
    expect(koLines(rules, de)).toEqual([
      'Viertelfinale, Platzierungsspiele und Finale: bei Gleichstand Golden Goal',
      'Halbfinale: bei Gleichstand Strafstoßschießen, 5 Schützen je Team',
    ]);
  });
});

describe('Platzierungsspiel-Benennung und Wortlaute der Zweige (Fixliste 2 und 5)', () => {
  it('@DR-015 (a) nur Halbfinale und Finale weichen ab: Spiel um Platz 3 folgt dem Finale', () => {
    const rules = rulesOf({
      finalsConfig: {
        preset: 'top-4',
        tiebreakerByRound: { semifinal: 'shootout', final: 'overtime-then-shootout' },
      },
    });
    expect(koLines(rules, de)).toEqual([
      'Halbfinale: bei Gleichstand Strafstoßschießen, 5 Schützen je Team',
      'Spiel um Platz 3 und Finale: bei Gleichstand Verlängerung, dann Strafstoßschießen, 5 Schützen je Team',
    ]);
  });

  it('@DR-015 (b) Halbfinale und Platz-3-Spiel Strafstoß, Finale Verlängerung: zwei Zeilen', () => {
    const rules = rulesOf({
      finalsConfig: {
        preset: 'top-4',
        tiebreakerByRound: { semifinal: 'shootout', placement: 'shootout', final: 'overtime-then-shootout' },
      },
    });
    expect(koLines(rules, de)).toEqual([
      'Halbfinale und Spiel um Platz 3: bei Gleichstand Strafstoßschießen, 5 Schützen je Team',
      'Finale: bei Gleichstand Verlängerung, dann Strafstoßschießen, 5 Schützen je Team',
    ]);
  });

  it('@DR-015 (c) gleiche Regel in allen Runden: genau eine Zeile ohne Rundennamen', () => {
    const rules = rulesOf({ finalsConfig: { preset: 'top-4', tiebreaker: 'shootout' } });
    expect(koLines(rules, de)).toEqual(['K.-o.: bei Gleichstand Strafstoßschießen, 5 Schützen je Team']);
  });

  it('Golden Goal als einzige Regel: Wortlaut in der K.-o.-Zeile', () => {
    const rules = rulesOf({ finalsConfig: { preset: 'top-4', tiebreaker: 'goldenGoal' } });
    expect(koLines(rules, de)).toEqual(['K.-o.: bei Gleichstand Golden Goal']);
  });

  it('Zeitstrafe in Sekunden: „Zeitstrafe 90 Sek.“', () => {
    const rules = rulesOf({
      matchCockpitSettings: { ...DEFAULT_MATCH_COCKPIT_SETTINGS, timePenaltyDurationSeconds: 90 },
    });
    expect(pdfRuleLines(rules, de)).toContain('Spielzeit: 10 Minuten · Zeitstrafe 90 Sek.');
  });

  it('Niederlagenpunkte ungleich 0: Sieg 3, Unentschieden 2 Punkte, Niederlage 1 Punkt', () => {
    const rules = rulesOf({ pointSystem: { win: 3, draw: 2, loss: 1 } });
    expect(pdfRuleLines(rules, de)).toContain(
      'Wertung: Sieg 3, Unentschieden 2 Punkte, Niederlage 1 Punkt · Punkte – Tordifferenz – Tore – direkter Vergleich',
    );
  });

  it('ein Schütze: „1 Schütze“ in der K.-o.-Zeile', () => {
    const rules = rulesOf({
      finalsConfig: { preset: 'top-4', tiebreaker: 'shootout' },
      matchCockpitSettings: { ...DEFAULT_MATCH_COCKPIT_SETTINGS, penaltyShootersPerTeam: 1 },
    });
    expect(koLines(rules, de)).toEqual(['K.-o.: bei Gleichstand Strafstoßschießen, 1 Schütze je Team']);
  });
});

describe('Schützenzahl folgt der Turnierkonfiguration (@DR-008)', () => {
  it('@DR-008 geänderte Schützenzahl 5 → 3 steht in der K.-o.-Zeile', () => {
    // Gegeben: der Spielplan nennt 5 Schützen (eingestellt; die Vorgabe ist seit @W2A-012 (18.12.) 5)
    const vorher = rulesOf({
      finalsConfig: { preset: 'top-4', tiebreaker: 'shootout' },
      matchCockpitSettings: { ...DEFAULT_MATCH_COCKPIT_SETTINGS, penaltyShootersPerTeam: 5 },
    });
    expect(koLines(vorher, de)).toEqual(['K.-o.: bei Gleichstand Strafstoßschießen, 5 Schützen je Team']);
    const rules = rulesOf({
      finalsConfig: { preset: 'top-4', tiebreaker: 'shootout' },
      matchCockpitSettings: { ...DEFAULT_MATCH_COCKPIT_SETTINGS, penaltyShootersPerTeam: 3 },
    });
    expect(koLines(rules, de)).toEqual(['K.-o.: bei Gleichstand Strafstoßschießen, 3 Schützen je Team']);
  });
});

describe('Regelwerk nur wenn eingetragen (@DR-007)', () => {
  it.each([
    ['fehlt', undefined],
    ['leer', ''],
    ['nur Leerzeichen', '   '],
  ])('@DR-007 Regelwerk %s: keine Zeile „Regelwerk“', (_name, rulebook) => {
    const lines = pdfRuleLines(rulesOf({ title: 'Hallencup Ost' }, rulebook), de);
    expect(lines.some(line => line.startsWith('Regelwerk'))).toBe(false);
  });
});

describe('Englischer Wortlaut (@DR-022)', () => {
  it('@DR-022 EN: Zeilen und Knockout-Zeile in Englisch', () => {
    const rules = rulesOf({ finalsConfig: { preset: 'top-4', tiebreaker: 'shootout' } }, BFV);
    expect(pdfRuleLines(rules, en)).toEqual([
      'Mode: 2 groups + final round',
      'Tiebreakers: Points – Goal difference – Goals – head-to-head',
      'Tie for place 1: penalty shootout',
      'Match time: 10 minutes · Time penalty 2 minutes',
      `Rulebook: ${BFV}`,
    ]);
    expect(koLines(rules, en)).toEqual(['Knockout: if drawn, penalty shootout, 5 shooters per team']);
  });

  it('@DR-022 EN: Rundennamen klein in der Aufzählung, am Zeilenanfang groß', () => {
    const rules = rulesOf({
      finalsConfig: { preset: 'top-4', tiebreakerByRound: { semifinal: 'goldenGoal', final: 'shootout' } },
    });
    expect(koLines(rules, en)).toEqual([
      'Semi-finals: if drawn, golden goal',
      'Match for 3rd place and final: if drawn, penalty shootout, 5 shooters per team',
    ]);
  });

  it('G73 @DR-015 EN: mehrere Platzierungsspiele heißen „placement matches“, ein einzelnes „match for 3rd place“', () => {
    const rules = rulesOf({ finalsConfig: { preset: 'all-places', tiebreakerByRound: { semifinal: 'goldenGoal' } } });
    expect(koLines(rules, en)).toEqual([
      'Semi-finals: if drawn, golden goal',
      'Placement matches and final: if drawn, extra time, then penalty shootout, 5 shooters per team',
    ]);
  });

  it('G74 EN: ein Schütze heißt „1 shooter per team“', () => {
    const rules = rulesOf({
      finalsConfig: { preset: 'top-4', tiebreaker: 'shootout' },
      matchCockpitSettings: { ...DEFAULT_MATCH_COCKPIT_SETTINGS, penaltyShootersPerTeam: 1 },
    });
    expect(koLines(rules, en)).toEqual(['Knockout: if drawn, penalty shootout, 1 shooter per team']);
  });
});

describe('F6 N4 Test-Fixture nutzt die Produktions-ID „directComparison“', () => {
  it('die Factory trägt keine Kennung headToHead; die Regelzeile zeigt „direkter Vergleich“ klein', () => {
    const turnier = hallencupTournament();
    expect(turnier.placementLogic.map(criterion => criterion.id)).not.toContain('headToHead');
    const zeilen = pdfRuleLines(pdfRulesFrom(turnier, hallencupSchedule(turnier)), de);
    expect(zeilen.join('\n')).toContain('direkter Vergleich');
  });
});

describe('Gleichstand auf auszuspielenden Plätzen (@DR-020)', () => {
  const rulesFor = (placementsToPlayOut: number[]): PdfRules => ({ ...rulesOf(), placementsToPlayOut });

  it.each([
    [[1], 'Gleichstand auf Platz 1: Strafstoßschießen'],
    [[1, 2], 'Gleichstand auf den Plätzen 1 und 2: Strafstoßschießen'],
    [[1, 2, 3], 'Gleichstand auf den Plätzen 1, 2 und 3: Strafstoßschießen'],
  ])('Plätze %j → „%s“, direkt nach der Wertung', (places, line) => {
    const lines = pdfRuleLines(rulesFor(places), de);
    expect(lines).toContain(line);
    expect(lines.indexOf(line)).toBe(lines.findIndex(entry => entry.startsWith('Wertung:')) + 1);
  });

  it('kein auszuspielender Platz → keine Zeile', () => {
    expect(pdfRuleLines(rulesFor([]), de).some(line => line.startsWith('Gleichstand'))).toBe(false);
  });

  it('englisch ebenso', () => {
    expect(pdfRuleLines(rulesFor([1]), en)).toContain('Tie for place 1: penalty shootout');
  });

  it('der Adapter liest die Einstellung am Turnier; ohne Eintrag gilt nur Platz 1 (Voreinstellung), ohne Plan keine K.-o.-Runden', () => {
    const tournament = hallencupTournament();
    expect(pdfRulesFrom(tournament, undefined).placementsToPlayOut).toEqual([1]);
    expect(pdfRulesFrom({ ...tournament, placementsToPlayOut: [] }, undefined).placementsToPlayOut).toEqual([]);
    expect(pdfRulesFrom(tournament, undefined).koSlots).toEqual([]);
  });
});
