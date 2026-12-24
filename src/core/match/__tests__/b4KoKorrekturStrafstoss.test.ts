/**
 * PR C des Korrektur-Pakets (hf-xos.15) – die Korrektur trägt und löscht das Strafstoßergebnis, Ebene [Kern].
 * Gherkin: `2026-10-02_ergebnisse-korrigieren.md` @EK-018, @EK-053, @EK-064, @EK-065; `…spiel-leiten` @SL-075;
 * Fundament @FU-083 (Korrektur zurücknehmen → alter Stand). Testwerte wörtlich: Halbfinale 1 „FC Nord gegen SG Mitte“.
 */
import { describe, expect, it } from 'vitest';
import { reduceMatch } from '../reduceMatch';
import { cacheColumns } from '../client/cacheColumns';
import { isPayloadValid } from '../payloadValidation';
import { continueBlockReason } from '../handlers/reopen';
import { correctionCommand, doubleForfeitStands } from '../resultEntryShootout';
import { phaseViewOf } from '../client/phaseView';
import type { EngineEvent, MatchContext, MatchRules } from '../types';

const NORD = 'fc-nord';
const MITTE = 'sg-mitte';
const ctx: MatchContext = { matchId: 'halbfinale-1', teamAId: NORD, teamBId: MITTE };
const regel: MatchRules = { sections: 1, sectionSeconds: 600, breakSeconds: 60, knockout: true, tiebreak: 'shootout', overtimeSeconds: 300, shootersPerTeam: 5, suddenDeathAfter: 5, penaltySeconds: 120 };

let nextId = 0;
function ev(type: EngineEvent['type'], at: number, extra: Partial<EngineEvent> = {}): EngineEvent {
  nextId += 1;
  return { id: `0000c500-0000-4000-8000-${String(nextId).padStart(12, '0')}`, type, actor: 'leitung', at, section: null, clockMs: null, payload: {}, ...extra };
}
const stand = (a: number, b: number) => ({ [NORD]: a, [MITTE]: b });
const anpfiffBisEinsEins = (): EngineEvent[] => [
  ev('MATCH_START', 1000, { section: 1, payload: { rules: regel } }),
  ev('GOAL', 100_000, { section: 1, clockMs: 99_000, teamId: NORD }),
  ev('GOAL', 200_000, { section: 1, clockMs: 199_000, teamId: MITTE }),
  ev('MATCH_END', 601_000, { section: 1, clockMs: 600_000 }),
];
/** Schießen mit fünf Schüssen je Team; `n`/`m` Treffer. */
function schiessen(n: number, m: number, start: number): EngineEvent[] {
  const kicks: EngineEvent[] = [];
  for (let i = 0; i < 5; i += 1) {
    kicks.push(ev('SHOOTOUT_KICK', start + i * 20_000, { section: 1, teamId: NORD, payload: { scored: i < n } }));
    kicks.push(ev('SHOOTOUT_KICK', start + i * 20_000 + 10_000, { section: 1, teamId: MITTE, payload: { scored: i < m } }));
  }
  return [...kicks, ev('SHOOTOUT_END', start + 110_000, { section: 1 })];
}
const geleitet = (): EngineEvent[] => [...anpfiffBisEinsEins(), ...schiessen(4, 3, 700_000)];
const state = (log: EngineEvent[]) => reduceMatch(log, ctx).state;
const korrektur = (log: EngineEvent[], a: number, b: number, shootout?: Record<string, number>, at = 900_000): EngineEvent =>
  ev('CORRECTION', at, { payload: { scores: stand(a, b), reason: 'input_error', basedOn: state(log).lastScoreEventId, ...(shootout ? { shootout } : {}) } });
const add = (log: EngineEvent[], ...events: EngineEvent[]) => [...log, ...events];
const ruecknahme = (ziel: EngineEvent, at: number): EngineEvent => ev('RETRACT', at, { targetId: ziel.id });
const spalten = (log: EngineEvent[]) => cacheColumns(state(log), ctx);
const kickIds = (log: EngineEvent[]) => log.filter((e) => e.type === 'SHOOTOUT_KICK').map((e) => e.id);

describe('@EK-018 / @EK-064 Gerätebefehl: die Korrektur trägt das Strafstoßergebnis', () => {
  it('@EK-064 [Kern] K.-o. 2:1 → 2:2 ohne Strafstoßergebnis wird abgelehnt', () => {
    expect(correctionCommand(true, stand(2, 2), 'input_error', 'x')).toMatchObject({ ok: false, detail: { reason: 'SHOOTOUT_REQUIRED' } });
  });
  it('@EK-018 [Kern] mit Strafstoßergebnis 4:3 angenommen, der Befehl trägt es', () => {
    const befehl = correctionCommand(true, stand(2, 2), 'input_error', 'x', stand(4, 3));
    expect(befehl).toMatchObject({ ok: true, spec: { type: 'CORRECTION', payload: { scores: stand(2, 2), shootout: stand(4, 3), reason: 'input_error', basedOn: 'x' } } });
  });
  it('@EK-064 [Kern] Gruppenspiel 2:2 mit Strafstoßergebnis 4:3 wird abgelehnt', () => {
    expect(correctionCommand(false, stand(2, 2), 'input_error', 'x', stand(4, 3))).toMatchObject({ ok: false, detail: { reason: 'SHOOTOUT_NOT_ALLOWED' } });
  });
  it('@EK-018 [Kern] Gegenbeispiel: K.-o. 3:1 ohne Strafstoß angenommen, Gruppenspiel 2:2 ohne Strafstoß angenommen', () => {
    expect(correctionCommand(true, stand(3, 1), 'input_error', 'x').ok).toBe(true);
    expect(correctionCommand(false, stand(2, 2), 'input_error', 'x').ok).toBe(true);
  });
  it('@EK-064 [Kern] Strafstoßergebnis ohne Gleichstand oder unentschieden ist ungültig', () => {
    const korr = (a: number, b: number, sa: number, sb: number) => isPayloadValid(ev('CORRECTION', 1, { payload: { scores: stand(a, b), reason: 'x', basedOn: null, shootout: stand(sa, sb) } }), ctx);
    expect(korr(2, 1, 4, 3)).toBe(false);
    expect(korr(2, 2, 3, 3)).toBe(false);
    expect(korr(2, 2, 4, 3)).toBe(true);
  });

  it('[Kern] R9: beide nicht angetreten (0:0) – die Korrektur auf 0:0 bleibt ohne Strafstoßergebnis möglich, auf 1:1 nicht', () => {
    const wertung = ev('RESULT_ENTRY', 1000, { payload: { scores: stand(0, 0), forfeit: { absent: 'both' } } });
    const nachWertung = state([wertung]);
    const nochmal = state([wertung, korrektur([wertung], 0, 0)]);
    for (const s of [nachWertung, nochmal]) {
      expect(doubleForfeitStands(s, ctx)).toBe(true);
      expect(correctionCommand(true, stand(0, 0), 'x', s.lastScoreEventId, undefined, doubleForfeitStands(s, ctx)).ok).toBe(true);
    }
    expect(correctionCommand(true, stand(1, 1), 'x', null, undefined, true).ok).toBe(false);
    const gespielt = state([wertung, korrektur([wertung], 2, 1)]);
    expect(doubleForfeitStands(gespielt, ctx)).toBe(false);
  });
});

describe('@EK-065 Die Korrektur auf ein Unentschieden mit neuem Strafstoßergebnis', () => {
  it('@EK-065 [Kern] geleitet 1:1 (4:3), Korrektur 2:2 mit 5:4: Stand 2:2, Strafstoß 5:4, decided_by penalty', () => {
    const log = geleitet();
    expect(spalten(add(log, korrektur(log, 2, 2, stand(5, 4))))).toMatchObject({ score_a: 2, score_b: 2, penalty_score_a: 5, penalty_score_b: 4, decided_by: 'penalty' });
  });
  it('@EK-018 [Kern] im Spielplan eingetragenes 2:1, Korrektur 2:2 mit 4:3: Cache trägt 4:3', () => {
    const log = [ev('RESULT_ENTRY', 1000, { payload: { scores: stand(2, 1) } })];
    expect(spalten(add(log, korrektur(log, 2, 2, stand(4, 3))))).toMatchObject({ penalty_score_a: 4, penalty_score_b: 3, decided_by: 'penalty' });
  });
});

describe('@EK-053 / @FU-083 Ablösen und Zurücknehmen', () => {
  it('@FU-083 [Kern] die Rücknahme der Korrektur macht das Schießen wieder gültig: 1:1, 4:3, penalty', () => {
    const log = geleitet();
    const k = korrektur(log, 2, 1);
    const zurueck = add(log, k, ruecknahme(k, 901_000));
    expect(spalten(zurueck)).toMatchObject({ score_a: 1, score_b: 1, penalty_score_a: 4, penalty_score_b: 3, decided_by: 'penalty' });
    expect(kickIds(log).some((id) => state(zurueck).retracted.includes(id))).toBe(false);
  });
  it('@FU-083 [Kern] Kette 2:1, dann 2:2 mit 5:4; die erste Korrektur zurücknehmen lässt die zweite gelten, beide zurücknehmen gibt 4:3 zurück', () => {
    const log = geleitet();
    const k1 = korrektur(log, 2, 1);
    const l1 = add(log, k1);
    const k2 = korrektur(l1, 2, 2, stand(5, 4), 901_000);
    const ohneErste = add(l1, k2, ruecknahme(k1, 902_000));
    expect(spalten(ohneErste)).toMatchObject({ score_a: 2, score_b: 2, penalty_score_a: 5, penalty_score_b: 4, decided_by: 'penalty' });
    expect(kickIds(log).every((id) => state(ohneErste).retracted.includes(id))).toBe(true);
    const ohneBeide = add(ohneErste, ruecknahme(k2, 903_000));
    expect(spalten(ohneBeide)).toMatchObject({ score_a: 1, score_b: 1, penalty_score_a: 4, penalty_score_b: 3, decided_by: 'penalty' });
    const ohneZweite = add(l1, k2, ruecknahme(k2, 902_000));
    expect(spalten(ohneZweite)).toMatchObject({ score_a: 2, score_b: 1, penalty_score_a: null, penalty_score_b: null, decided_by: 'regular' });
  });
});

describe('@SL-075 Nach dem abgelösten Schießen darf die Turnierleitung wieder öffnen', () => {
  const wiederOeffnen = (log: EngineEvent[], at = 950_000) => reduceMatch(add(log, ev('REOPEN', at)), ctx).results.at(-1);

  it('@SL-075 [Kern] ohne Korrektur bleibt „wieder öffnen“ nach dem Strafstoßschießen abgelehnt', () => {
    expect(wiederOeffnen(geleitet())).toMatchObject({ status: 'rejected', detail: { reason: 'SHOOTOUT_FINISHED' } });
    expect(continueBlockReason(state(geleitet()), 950_000)).toBe('SHOOTOUT_FINISHED');
  });
  it('@SL-075 [Kern] nach der Korrektur auf 2:1 nimmt die Engine das Wiederöffnen an', () => {
    const log = geleitet();
    expect(wiederOeffnen(add(log, korrektur(log, 2, 1)))).toMatchObject({ status: 'accepted' });
  });
  it('@SL-075 [Kern] nach der Rücknahme der Korrektur ist wieder gesperrt', () => {
    const log = geleitet();
    const k = korrektur(log, 2, 1);
    expect(wiederOeffnen(add(log, k, ruecknahme(k, 901_000)))).toMatchObject({ status: 'rejected' });
  });
  it('@SL-075 [Kern] nach dem Wiederöffnen zählt ein neues Schießen nur seine eigenen Schüsse', () => {
    const log = geleitet();
    const offen = add(log, korrektur(log, 1, 1, stand(5, 4)), ev('REOPEN', 950_000));
    expect(state(offen)).toMatchObject({ status: 'running', phase: 'regular', shootoutKicks: [] });
    const neu = add(offen, ev('MATCH_END', 960_000, { section: 1, clockMs: 600_000 }), ...schiessen(2, 1, 1_000_000));
    expect(state(neu)).toMatchObject({ status: 'finished', phase: 'shootout' });
    expect(spalten(neu)).toMatchObject({ penalty_score_a: 2, penalty_score_b: 1, decided_by: 'penalty' });
    expect(wiederOeffnen(neu, 1_200_000)).toMatchObject({ status: 'rejected' });
  });
  it('@SL-075 [Kern] Wiederöffnen nach Korrektur im Verlängerungs-Schießen setzt die Phase auf Verlängerung', () => {
    const vl: MatchRules = { ...regel, tiebreak: 'overtime-then-shootout' };
    const log = [
      ev('MATCH_START', 1000, { section: 1, payload: { rules: vl } }),
      ev('MATCH_END', 601_000, { section: 1, clockMs: 600_000 }),
      ev('SECTION_START', 660_000, { section: 2 }),
      ev('MATCH_END', 961_000, { section: 2, clockMs: 900_000 }),
      ...schiessen(3, 2, 1_000_000),
    ];
    expect(state(log)).toMatchObject({ status: 'finished', phase: 'shootout' });
    const offen = add(log, korrektur(log, 1, 0, undefined, 1_200_000), ev('REOPEN', 1_250_000));
    expect(state(offen)).toMatchObject({ status: 'running', phase: 'overtime', shootoutKicks: [] });
  });
});

describe('@EK-053 Anzeige nach der Korrektur: die Schüsse zählen nirgends mehr', () => {
  const anzeige = (log: EngineEvent[]) => phaseViewOf(state(log), ctx, 990_000);

  it('@EK-053 [Kern] Korrektur auf 2:1: kein Strafstoßschießen mehr in der Anzeige, das Spiel endete regulär', () => {
    const log = geleitet();
    expect(anzeige(log)).toMatchObject({ phase: 'shootout', shootout: { winner: NORD } });
    expect(anzeige(add(log, korrektur(log, 2, 1)))).toMatchObject({ phase: 'regular', shootout: null });
  });
  it('@FU-083 [Kern] nach der Rücknahme der Korrektur zeigt die Anzeige das Schießen wieder', () => {
    const log = geleitet();
    const k = korrektur(log, 2, 1);
    expect(anzeige(add(log, k, ruecknahme(k, 901_000)))).toMatchObject({ phase: 'shootout', shootout: { goals: { [NORD]: 4, [MITTE]: 3 } } });
  });
});
