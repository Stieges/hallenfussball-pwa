/**
 * Kurzschrift für Torschützen-Tests (hf-9ld9): Ereignisfolgen durch die echte Engine (`reduceMatch`), keine handgebauten
 * Zustände. FC Nord = `ctx.teamAId`, SV Süd = `ctx.teamBId`.
 */
import { expect } from 'vitest';
import { goalFactsFor, nextRemovedGoals, planRemovedGoals, reduceMatch, type EngineEvent, type MatchState } from '../../match';
import { toRuntimeEvents } from '../../match/client';
import { ctx, ev, goal, start } from '../../match/client/__tests__/fixtures';
import type { EngineEventsById } from '../../../utils/calculations';
import type { Match, Team } from '../../../types/tournament';
import { looseVs } from '../../../test/matchSlotFixtures';
import { computeScorers } from '../scorers';

export const NORD = ctx.teamAId;
export const SUED = ctx.teamBId;
export const TEAMS: Team[] = [{ id: NORD, name: 'FC Nord' }, { id: SUED, name: 'SV Süd' }];

/** Wahl im Dialog, mit Kurznamen der Tore („N7“, „S5“, „NE“ = Eigentor zugunsten Nord). */
export interface Wahl {
  entfaellt?: string[];
  zaehlt?: string[];
  /** Teams, für die „Stattdessen Tor ohne Nummer“ gewählt ist */
  stattdessen?: ('N' | 'S')[];
}

export class Spiel {
  log: EngineEvent[] = [start()];
  private n = 0;
  private readonly namen = new Map<string, string>();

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
    this.namen.set(`${team}${String(nr ?? '')}`, `e${String(this.n + 1)}`);
    return this.push((id, at) => goal(id, team === 'N' ? NORD : SUED, at, this.n * 10_000, nr === undefined ? {} : { playerNumber: nr }));
  }

  /** Eigentor von SV Süd zugunsten FC Nord. */
  eigentor(nr?: number): this {
    this.namen.set('NE', `e${String(this.n + 1)}`);
    return this.push((id, at) => ev({ id, type: 'OWN_GOAL', at, teamId: SUED, clockMs: this.n * 10_000, payload: nr === undefined ? {} : { playerNumber: nr } }));
  }

  idOf(name: string): string {
    const id = this.namen.get(name);
    if (id === undefined) { throw new Error(`Tor ${name} unbekannt`); }
    return id;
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

  korrektur(a: number, b: number, reason = 'input_error', removedGoals?: readonly string[]): this {
    return this.push((id, at, s) => ev({
      id, type: 'CORRECTION', actor: 'leitung', at,
      payload: { scores: { [NORD]: a, [SUED]: b }, reason, basedOn: s.lastScoreEventId, ...(removedGoals === undefined || removedGoals.length === 0 ? {} : { removedGoals: [...removedGoals] }) },
    }));
  }

  /** Korrektur wie im Dialog: Plan aus dem Stand, Wahl, vollständige Menge (`nextRemovedGoals`). */
  korrekturMit(a: number, b: number, wahl: Wahl = {}, reason = 'input_error'): this {
    const state = this.state();
    const plan = planRemovedGoals(state, ctx, { [NORD]: a, [SUED]: b });
    const removed = nextRemovedGoals(state, plan, {
      remove: (wahl.entfaellt ?? []).map((name) => this.idOf(name)),
      restore: (wahl.zaehlt ?? []).map((name) => this.idOf(name)),
      keepRemoved: (wahl.stattdessen ?? []).map((team) => (team === 'N' ? NORD : SUED)),
    }, reason.startsWith('other: Spielabbruch'));
    return this.korrektur(a, b, reason, removed);
  }

  /** Die Ids der Korrekturen in Log-Reihenfolge. */
  korrekturIds(): string[] { return this.log.filter((event) => event.type === 'CORRECTION').map((event) => event.id); }

  zurueck(targetId: string): this {
    return this.push((id, at) => ev({ id, type: 'RETRACT', actor: 'leitung', at, targetId }));
  }

  abbruch(a: number, b: number): this { return this.korrektur(a, b, 'other: Spielabbruch'); }

  plan(a: number, b: number) { return planRemovedGoals(this.state(), ctx, { [NORD]: a, [SUED]: b }); }
}

export function liste(spiel: Spiel, matchExtra: Partial<Match> = {}, options?: { fill?: boolean }) {
  const state = spiel.state();
  const match: Match = { id: 'm', round: 1, field: 1, ...looseVs(NORD, SUED), matchStatus: state.status === 'finished' ? 'finished' : 'running', ...matchExtra };
  const events: EngineEventsById = Object.assign(new Map([['m', toRuntimeEvents(state, spiel.log, ctx)]]), {
    goalFacts: new Map([['m', goalFactsFor(state, ctx)]]),
  });
  return computeScorers({ teams: TEAMS, matches: [match] }, events, options);
}

/** Kurzschrift je Zeile: „N7:1“, „N+2“ (ohne Nummer), „NE1“ (Eigentore). */
export const kurz = (rows: ReturnType<typeof liste>): string[] =>
  rows.map((r) => `${r.teamName === 'FC Nord' ? 'N' : 'S'}${r.kind === 'player' ? `${String(r.number)}:` : r.kind === 'noNumber' ? '+' : 'E'}${String(r.goals)}`);

export const sortiert = (spiel: Spiel): string[] => kurz(liste(spiel)).sort();
export const neu = (): Spiel => new Spiel();
/** Ausgang 2:1 (N9, N7, S5), abgepfiffen. */
export const ausgang = (): Spiel => neu().tor('N', 9).tor('N', 7).tor('S', 5).ende();
export const nurN7 = (): Spiel => neu().tor('N', 7).ende();
