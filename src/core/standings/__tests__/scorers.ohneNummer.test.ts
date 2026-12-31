/**
 * „ohne Nummer“ aus dem geltenden Stand (hf-9ld9 PR1): @EK-010, @EK-040 (Liste), @EK-041, @EK-042, @EK-072, @EK-073,
 * @ET-037, @ET-038, @ET-065, @ET-066. Jeder Fall ist eine Ereignisfolge durch die echte Engine (`reduceMatch`), keine
 * handgebauten Zustände. F-/X-Nummern: Zahlenfälle aus `REVIEW-PLAN-TORSCHUETZEN.md` (Rechenregel N1).
 */
import { describe, expect, it } from 'vitest';
import { goalFactsFor, reduceMatch, type EngineEvent, type MatchState } from '../../match';
import { toRuntimeEvents } from '../../match/client';
import { ctx, ev, goal, RULES, start } from '../../match/client/__tests__/fixtures';
import type { EngineEventsById } from '../../../utils/calculations';
import type { Match, Team } from '../../../types/tournament';
import { looseVs } from '../../../test/matchSlotFixtures';
import { computeScorers } from '../scorers';

const NORD = ctx.teamAId;
const SUED = ctx.teamBId;
const TEAMS: Team[] = [{ id: NORD, name: 'FC Nord' }, { id: SUED, name: 'SV Süd' }];

/** Baut eine Ereignisfolge; jeder Schritt muss von der Engine angenommen werden. */
class Spiel {
  log: EngineEvent[] = [start()];
  private n = 0;

  private push(make: (id: string, at: number, state: MatchState) => EngineEvent): this {
    this.n += 1;
    const event = make(`e${String(this.n)}`, 1000 + this.n * 1000, this.state());
    const last = reduceMatch([...this.log, event], ctx).results.at(-1);
    expect(last, `${event.type} ${JSON.stringify(event.payload)}`).toMatchObject({ status: 'accepted' });
    this.log.push(event);
    return this;
  }

  state(): MatchState { return reduceMatch(this.log, ctx).state; }

  tor(team: 'N' | 'S', nr?: number): this {
    return this.push((id, at) => goal(id, team === 'N' ? NORD : SUED, at, this.n * 10_000, nr === undefined ? {} : { playerNumber: nr }));
  }

  ende(): this { return this.push((id, at) => ev({ id, type: 'MATCH_END', actor: 'leitung', at, clockMs: 600_000 })); }

  offen(): this { return this.push((id, at) => ev({ id, type: 'REOPEN', actor: 'leitung', at, clockMs: 600_000 })); }

  direkt(a: number, b: number): this {
    return this.push((id, at, s) => ev({ id, type: 'RESULT_ENTRY', actor: 'leitung', at, payload: { scores: { [NORD]: a, [SUED]: b }, basedOn: s.lastScoreEventId } }));
  }

  wertung(a: number, b: number): this {
    this.log = [ev({ id: 'w', type: 'RESULT_ENTRY', actor: 'leitung', at: 1000, payload: { scores: { [NORD]: a, [SUED]: b }, forfeit: { absent: a > b ? 'B' : 'A' } } })];
    expect(reduceMatch(this.log, ctx).results[0]).toMatchObject({ status: 'accepted' });
    return this;
  }

  korrektur(a: number, b: number, reason = 'input_error'): this {
    return this.push((id, at, s) => ev({ id, type: 'CORRECTION', actor: 'leitung', at, payload: { scores: { [NORD]: a, [SUED]: b }, reason, basedOn: s.lastScoreEventId } }));
  }

  abbruch(a: number, b: number): this { return this.korrektur(a, b, 'other: Spielabbruch'); }
}

function liste(spiel: Spiel, matchExtra: Partial<Match> = {}, options?: { fill?: boolean }) {
  const state = spiel.state();
  const match: Match = { id: 'm', round: 1, field: 1, ...looseVs(NORD, SUED), matchStatus: state.status === 'finished' ? 'finished' : 'running', ...matchExtra };
  const events: EngineEventsById = Object.assign(new Map([['m', toRuntimeEvents(state, spiel.log, ctx)]]), {
    goalFacts: new Map([['m', goalFactsFor(state, ctx)]]),
  });
  return computeScorers({ teams: TEAMS, matches: [match] }, events, options);
}

/** Kurzschrift je Zeile: „N7:1“, „N+2“ (ohne Nummer). */
const kurz = (rows: ReturnType<typeof liste>): string[] =>
  rows.map((r) => `${r.teamName === 'FC Nord' ? 'N' : 'S'}${r.kind === 'player' ? `${String(r.number)}:` : r.kind === 'noNumber' ? '+' : 'E'}${String(r.goals)}`);

const sortiert = (spiel: Spiel): string[] => kurz(liste(spiel)).sort();
const neu = () => new Spiel();
/** Ausgang 2:1 (N9, N7, S5), abgepfiffen. */
const ausgang = () => neu().tor('N', 9).tor('N', 7).tor('S', 5).ende();
const nurN7 = () => neu().tor('N', 7).ende();

describe('@EK-010 erhöhtes Endergebnis', () => {
  it('F1 2:1 → 2:2: SV Süd ein Tor „ohne Nummer“, Nummern unverändert', () => {
    expect(sortiert(ausgang().korrektur(2, 2))).toEqual(['N7:1', 'N9:1', 'S+1', 'S5:1']);
  });
});

describe('@ET-065 Endstand mit mehr Toren als gebucht', () => {
  it('F2 nur #7 gebucht, direkt 3:1 → #7 1, N +2, S +1', () => {
    expect(kurz(liste(neu().tor('N', 7).direkt(3, 1)))).toEqual(['N7:1', 'N+2', 'S+1']);
  });
  it('ohne ein einziges gebuchtes Tor, direkt 3:1 → N +3, S +1', () => {
    expect(kurz(liste(neu().direkt(3, 1)))).toEqual(['N+3', 'S+1']);
  });
});

describe('@ET-066 keine „ohne Nummer“', () => {
  it('1:0 mit dem einen gebuchten Tor', () => {
    expect(kurz(liste(nurN7()))).toEqual(['N7:1']);
  });
  it('F3 0:0 trotz gebuchtem Tor: das Tor der #7 bleibt', () => {
    expect(kurz(liste(neu().tor('N', 7).direkt(0, 0)))).toEqual(['N7:1']);
  });
  it('F4 Wertung 2:0 → kein Eintrag', () => {
    expect(liste(neu().wertung(2, 0), { decidedBy: 'forfeit' })).toEqual([]);
  });
  it('laufendes Spiel mit Direktstand nach Wieder öffnen → nichts aufgefüllt', () => {
    expect(kurz(liste(neu().direkt(3, 1).offen()))).toEqual([]);
  });
  it('Verlängerung 1+1, Stand 2:0 → keine', () => {
    const regeln = { ...RULES, sections: 1 as const, knockout: true, tiebreak: 'overtime-then-shootout' as const, overtimeSeconds: 300 };
    const log = [
      ev({ id: 's', type: 'MATCH_START', at: 1000, payload: { rules: regeln } }),
      goal('a', NORD, 2000, 1000, { playerNumber: 7 }), goal('b', SUED, 2500, 2000, { playerNumber: 5 }),
      ev({ id: 'se', type: 'SECTION_END', actor: 'leitung', at: 3000, clockMs: 600_000 }),
    ];
    const state = reduceMatch(log, ctx).state;
    expect(goalFactsFor(state, ctx).missing).toEqual({ [NORD]: 0, [SUED]: 0 });
  });
});

describe('@EK-040 gesenktes direkt eingetragenes Ergebnis (Liste)', () => {
  it('F5 direkt 3:1 → korrigiert 2:1: ein Tor „ohne Nummer“ weniger', () => {
    expect(kurz(liste(neu().direkt(3, 1)))).toEqual(['N+3', 'S+1']);
    expect(kurz(liste(neu().direkt(3, 1).korrektur(2, 1)))).toEqual(['N+2', 'S+1']);
  });
});

describe('@EK-041 korrigierte Wertung', () => {
  it('F6 Wertung 2:0 → 3:0: keine „ohne Nummer“', () => {
    expect(liste(neu().wertung(2, 0).korrektur(3, 0))).toEqual([]);
  });
  it('F24 Wertung 2:0 → 3:0, wieder geöffnet, Tor #7: das gebuchte Tor zählt', () => {
    const spiel = neu().wertung(2, 0).korrektur(3, 0).offen().tor('N', 7).ende();
    expect(kurz(liste(spiel))).toEqual(['N7:1']);
  });
});

describe('@EK-042 @EK-072 Spielabbruch', () => {
  it('F7 #7 gebucht, Abbruch 2:0: kein Tor „ohne Nummer“ dazu', () => {
    expect(kurz(liste(nurN7().abbruch(2, 0)))).toEqual(['N7:1']);
  });
  it('zwei Abbrüche, der erste zählt: direkt 3:1, Abbruch 2:0, Abbruch 0:2 → N +3, S +1', () => {
    expect(kurz(liste(neu().direkt(3, 1).abbruch(2, 0).abbruch(0, 2)))).toEqual(['N+3', 'S+1']);
  });
  it('@EK-072 F19 1:2, Abbruch 2:0: alle drei Tore bleiben, nichts „ohne Nummer“', () => {
    const spiel = neu().tor('N', 7).tor('S', 5).tor('S', 6).ende().abbruch(2, 0);
    expect(sortiert(spiel)).toEqual(['N7:1', 'S5:1', 'S6:1']);
  });
  it('F18 direkt 0:0, Abbruch 0:2, dann 2:0: nichts', () => {
    expect(liste(neu().direkt(0, 0).abbruch(0, 2).korrektur(2, 0))).toEqual([]);
  });
  it('F20 direkt 3:1, Abbruch 4:1: wie vorher', () => {
    expect(kurz(liste(neu().direkt(3, 1).abbruch(4, 1)))).toEqual(['N+3', 'S+1']);
  });
  it('F21 #7, Abbruch 2:0, offen, Tor #8: beide Schützen, keine „ohne Nummer“', () => {
    expect(sortiert(nurN7().abbruch(2, 0).offen().tor('N', 8).ende())).toEqual(['N7:1', 'N8:1']);
  });
  it('F22 #7, Abbruch 2:0, offen, direkt 4:0: neuer Direkteintrag zählt wieder (+3)', () => {
    expect(kurz(liste(nurN7().abbruch(2, 0).offen().direkt(4, 0)))).toEqual(['N7:1', 'N+3']);
  });
  it('Groß/Klein, Rand-Leerzeichen und Zusatz: „ spielABBRUCH, Verletzung“ sperrt auch', () => {
    expect(kurz(liste(nurN7().korrektur(2, 0, 'other:  spielABBRUCH, Verletzung ')))).toEqual(['N7:1']);
  });
  it('Gegenbeispiel: „Abbruch“ und „kein Spielabbruch“ sperren nicht', () => {
    expect(kurz(liste(nurN7().korrektur(2, 0, 'other: Abbruch')))).toEqual(['N7:1', 'N+1']);
    expect(kurz(liste(nurN7().korrektur(2, 0, 'other: kein Spielabbruch')))).toEqual(['N7:1', 'N+1']);
  });
  it('X1 direkt 3:1, Abbruch 2:0: die Liste bleibt', () => {
    expect(kurz(liste(neu().direkt(3, 1).abbruch(2, 0)))).toEqual(['N+3', 'S+1']);
  });
  it('@EK-073 X2 Abbruch am falschen Spiel, zurück auf 3:1: wie vorher', () => {
    expect(kurz(liste(neu().direkt(3, 1).abbruch(2, 0).korrektur(3, 1)))).toEqual(['N+3', 'S+1']);
  });
  it('X4 danach 2:1: ein Tor weniger', () => {
    expect(kurz(liste(neu().direkt(3, 1).abbruch(2, 0).korrektur(3, 1).korrektur(2, 1)))).toEqual(['N+2', 'S+1']);
  });
  it('X7 #7, direkt 3:0, Abbruch 2:0, zurück 3:0: +2', () => {
    expect(kurz(liste(neu().tor('N', 7).direkt(3, 0).abbruch(2, 0).korrektur(3, 0)))).toEqual(['N7:1', 'N+2']);
  });
  it('X8 #7, korrigiert 2:0, Abbruch 0:2, offen, Tor #8: das frühere „ohne Nummer“ bleibt', () => {
    const spiel = nurN7().korrektur(2, 0).abbruch(0, 2).offen().tor('N', 8).ende();
    expect(sortiert(spiel)).toEqual(['N+1', 'N7:1', 'N8:1']);
  });
});

describe('@ET-037 @ET-038 Zeile „ohne Nummer“', () => {
  it('gebuchte Tore ohne Nummer und fehlende Tore stehen in EINER Zeile je Team, ohne Rang, hinten', () => {
    const rows = liste(neu().tor('N', 7).tor('N').direkt(4, 0));
    expect(kurz(rows)).toEqual(['N7:1', 'N+3']);
    expect(rows[1]).toMatchObject({ kind: 'noNumber', rank: null });
  });
});

describe('@EK-010 ohne frischen Stand wird nichts aufgefüllt', () => {
  it('fill: false lässt „ohne Nummer“ aus', () => {
    expect(kurz(liste(neu().tor('N', 7).direkt(3, 1), {}, { fill: false }))).toEqual(['N7:1']);
  });
});

describe('@ET-065 Spiele ohne Spielsteuerung rechnen aus dem Spiel selbst', () => {
  const spiel = (extra: Partial<Match>): Match => ({ id: 'alt', round: 1, field: 1, ...looseVs(NORD, SUED), matchStatus: 'finished', scoreA: 3, scoreB: 1, ...extra });
  const rows = (extra: Partial<Match>) => kurz(computeScorers({ teams: TEAMS, matches: [spiel(extra)] }));

  it('3:1 ohne Ereignisse → N +3, S +1', () => {
    expect(rows({})).toEqual(['N+3', 'S+1']);
  });
  it('Verlängerung zählt mit, Strafstoßschießen nicht', () => {
    expect(rows({ scoreA: 1, scoreB: 1, overtimeScoreA: 1, penaltyScoreB: 4 })).toEqual(['N+2', 'S+1']);
  });
  it.each(['running', 'scheduled', 'skipped'] as const)('Gegenbeispiel: %s → nichts', (matchStatus) => {
    expect(rows({ matchStatus })).toEqual([]);
  });
  it('Gegenbeispiel: Wertung → nichts', () => {
    expect(rows({ decidedBy: 'forfeit' })).toEqual([]);
  });
});
