/**
 * B4 (hf-xos.4) „Entscheidung und Korrektur im K.-o. stimmen“ – Ebene [Kern] (Engine und Zwischenspeicher).
 * Gherkin: `2026-10-02_ergebnisse-korrigieren.md` @EK-053 (Ergibt die Korrektur einen Sieger, entfällt das Strafstoßschießen),
 * `plattform/2026-09-24_fundament-gemeinsamer-stand.md` @FU-078 (K.-o.-Unentschieden beginnt ohne Auswahl).
 * Testwerte wörtlich aus dem Gherkin: Halbfinale 1 „FC Nord gegen SG Mitte“ endete 1:1, FC Nord gewann das Strafstoßschießen 4:3,
 * Olli korrigiert mit Grund auf 2:1 für FC Nord. „Und die Schüsse des Strafstoßschießens zählen nirgends mehr.“
 * „Auch auf Mama Petras Zuschauer-Seite“: belegt über `cacheColumns` (Zwilling des Server-Caches, aus dem die Zuschauer-Seite liest), nicht über die Seite selbst.
 * „Der Verlauf von Halbfinale 1 zeigt sie als zurückgenommen“: eigener Test (rot, `state.retracted`).
 * Der Gherkin sagt nicht, ob das Strafstoßschießen am Feld geleitet oder im Spielplan eingetragen wurde: beide Wege je ein Test.
 * Befund C-KORREKTUR-OHNE-STRAFSTOSS (Nebenbefund 2026-10-24): nach der Korrektur eines geleiteten Strafstoßschießens steht
 * `decided_by` auf `regular`, `penalty_score` aber noch auf den Schüssen.
 */
import { describe, expect, it } from 'vitest';
import { reduceMatch } from '../reduceMatch';
import { cacheColumns } from '../client/cacheColumns';
import type { EngineEvent, MatchContext, MatchRules } from '../types';

const NORD = 'fc-nord';
const MITTE = 'sg-mitte';
const ctx: MatchContext = { matchId: 'halbfinale-1', teamAId: NORD, teamBId: MITTE };

let nextId = 0;
function ev(type: EngineEvent['type'], at: number, extra: Partial<EngineEvent> = {}): EngineEvent {
  nextId += 1;
  return { id: `0000b400-0000-4000-8000-${String(nextId).padStart(12, '0')}`, type, actor: 'leitung', at, section: null, clockMs: null, payload: {}, ...extra };
}

/** Turnierregel „Strafstoßschießen“ im Halbfinale (Fixture 25a: ein Abschnitt zu 600 s, fünf Schützen). */
const regel: MatchRules = { sections: 1, sectionSeconds: 600, breakSeconds: 60, knockout: true, tiebreak: 'shootout', overtimeSeconds: 300, shootersPerTeam: 5, suddenDeathAfter: 5, penaltySeconds: 120 };

const einsEins = (): EngineEvent[] => [
  ev('MATCH_START', 1000, { section: 1, payload: { rules: regel } }),
  ev('GOAL', 100_000, { section: 1, clockMs: 99_000, teamId: NORD }),
  ev('GOAL', 200_000, { section: 1, clockMs: 199_000, teamId: MITTE }),
  ev('MATCH_END', 601_000, { section: 1, clockMs: 600_000 }),
];

/** Fünf Schüsse je Team: FC Nord 4 Treffer, SG Mitte 3 Treffer (4:3 für FC Nord). */
function schuesseVierDrei(): EngineEvent[] {
  const folge: Array<[string, boolean]> = [
    [NORD, true], [MITTE, true], [NORD, true], [MITTE, true], [NORD, true], [MITTE, true], [NORD, true], [MITTE, false], [NORD, false], [MITTE, false],
  ];
  return [
    ...folge.map(([teamId, scored], index) => ev('SHOOTOUT_KICK', 700_000 + index * 10_000, { section: 1, teamId, payload: { scored } })),
    ev('SHOOTOUT_END', 810_000, { section: 1 }),
  ];
}

const korrekturAufZweiEins = (basedOn: string | null): EngineEvent =>
  ev('CORRECTION', 900_000, { payload: { scores: { [NORD]: 2, [MITTE]: 1 }, reason: 'input_error', basedOn } });

describe('@FU-078 Ein K.-o.-Unentschieden beginnt ohne Auswahl mit der eingestellten Entscheidung', () => {
  it('@FU-078 [Kern] Turnierregel „Strafstoßschießen“, Halbfinale endet 1:1: direkt Strafstoßschießen, keine Auswahl offen', () => {
    const { state } = reduceMatch(einsEins(), ctx);
    expect(state.status).toBe('shootout');
    const spalten = cacheColumns(state, ctx);
    expect(spalten.live_state).toMatchObject({ status: 'shootout', playPhase: 'penalty', awaitingTiebreakerChoice: false, tiebreakerMode: 'shootout' });
  });

  it('@FU-078 [Kern] Gegenbeispiel: Halbfinale endet 2:1 – kein Strafstoßschießen', () => {
    const log = einsEins();
    log.splice(3, 0, ev('GOAL', 300_000, { section: 1, clockMs: 299_000, teamId: NORD }));
    const { state } = reduceMatch(log, ctx);
    expect(state.status).toBe('finished');
  });
});

describe('@EK-053 Ergibt die Korrektur einen Sieger, entfällt das Strafstoßschießen', () => {
  it('@EK-053 [Kern] im Spielplan eingetragen (1:1, 4:3), Korrektur auf 2:1: 2:1 ohne Strafstoßschießen, Schüsse zählen nirgends', () => {
    const eintrag = ev('RESULT_ENTRY', 1000, { payload: { scores: { [NORD]: 1, [MITTE]: 1 }, shootout: { [NORD]: 4, [MITTE]: 3 } } });
    const vorher = reduceMatch([eintrag], ctx).state;
    const { state } = reduceMatch([eintrag, korrekturAufZweiEins(vorher.lastScoreEventId)], ctx);
    expect(cacheColumns(state, ctx)).toMatchObject({ match_status: 'finished', score_a: 2, score_b: 1, penalty_score_a: null, penalty_score_b: null, decided_by: 'regular' });
  });

  // ROT-OFFEN, Befund C-KORREKTUR-OHNE-STRAFSTOSS (Nebenbefund 2026-10-24): `cacheColumns` zählt die Schüsse weiter (penalty_score 4:3 bei decided_by regular).
  // Behebung braucht die SQL-Funktion `match_engine.cache_columns` (Zwilling, match-engine-parity.sh) = Migration; hier nicht gebaut.
  it.fails('@EK-053 [Kern] Befund C-KORREKTUR-OHNE-STRAFSTOSS: am Feld geleitet (1:1, Schüsse 4:3), Korrektur auf 2:1: 2:1 ohne Strafstoßschießen, die Schüsse zählen nirgends mehr', () => {
    const log = [...einsEins(), ...schuesseVierDrei()];
    const vorher = reduceMatch(log, ctx);
    expect(vorher.results.every((r) => r.status === 'accepted')).toBe(true);
    expect(cacheColumns(vorher.state, ctx)).toMatchObject({ match_status: 'finished', penalty_score_a: 4, penalty_score_b: 3, decided_by: 'penalty' });
    const { state, results } = reduceMatch([...log, korrekturAufZweiEins(vorher.state.lastScoreEventId)], ctx);
    expect(results[results.length - 1].status).toBe('accepted');
    expect(cacheColumns(state, ctx)).toMatchObject({ match_status: 'finished', score_a: 2, score_b: 1, penalty_score_a: null, penalty_score_b: null, decided_by: 'regular' });
  });

  // ROT-OFFEN, Befund C-KORREKTUR-OHNE-STRAFSTOSS: die CORRECTION nimmt die Schüsse nicht zurück – sie bleiben gültig im Verlauf (`state.retracted` leer).
  it.fails('@EK-053 [Kern] Befund C-KORREKTUR-OHNE-STRAFSTOSS: der Verlauf von Halbfinale 1 zeigt die Schüsse nach der Korrektur auf 2:1 als zurückgenommen', () => {
    const alle = schuesseVierDrei();
    const schuesse = alle.filter((e) => e.type === 'SHOOTOUT_KICK');
    const log = [...einsEins(), ...alle];
    const vorher = reduceMatch(log, ctx);
    const { state } = reduceMatch([...log, korrekturAufZweiEins(vorher.state.lastScoreEventId)], ctx);
    expect(schuesse.every((kick) => state.retracted.includes(kick.id))).toBe(true);
  });
});
