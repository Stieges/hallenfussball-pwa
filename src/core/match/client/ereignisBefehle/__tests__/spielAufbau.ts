/**
 * Testaufbau der Ereignis-Befehle: echte Engine, Spiele aus kleinen Ereignislisten. Kein Test, nur Hilfen.
 * Team A = „FC Nord“, Team B = „SV Süd“.
 */
import { continueLog, initialState, type Actor, type EngineEvent, type MatchContext, type MatchRules, type MatchState } from '../../..';

export const ctx: MatchContext = { matchId: 'm-befehle', teamAId: 'FC-Nord', teamBId: 'SV-Sued' };
export const A = ctx.teamAId;
export const B = ctx.teamBId;
export const T0 = 1_790_000_000_000;
export const sek = (n: number): number => n * 1000;
export const min = (n: number): number => n * 60_000;

export function regeln(teil: Partial<MatchRules> = {}): MatchRules {
  return {
    sections: 2,
    sectionSeconds: 600,
    breakSeconds: 60,
    knockout: false,
    tiebreak: null,
    overtimeSeconds: 300,
    shootersPerTeam: 5,
    suddenDeathAfter: 5,
    penaltySeconds: 120,
    ...teil,
  };
}

/** Ereignis mit Wanduhr `T0 + atSek`; `id` ist Pflicht, damit Tests ihre Ziele benennen können. */
export function ev(id: string, type: EngineEvent['type'], atSek: number, section: number | null, clockMs: number | null, extra: Partial<EngineEvent> = {}, actor: Actor = 'helper'): EngineEvent {
  return { id, type, actor, at: T0 + sek(atSek), section, clockMs, payload: {}, ...extra };
}

export const anpfiff = (r: MatchRules): EngineEvent => ev('start', 'MATCH_START', 0, 1, null, { payload: { rules: r } });

export function bauen(log: readonly EngineEvent[]): MatchState {
  const ergebnis = continueLog(initialState(ctx), log, ctx);
  const abgelehnt = ergebnis.results.filter((r) => r.status === 'rejected');
  if (abgelehnt.length > 0) {
    throw new Error(`Aufbau abgelehnt: ${JSON.stringify(abgelehnt)}`);
  }
  return ergebnis.state;
}

/** Nimmt das Ereignis in den Zustand auf; wirft, wenn die Engine es ablehnt. */
export function anwenden(state: MatchState, ereignis: EngineEvent): MatchState {
  return bauen2(state, [ereignis]);
}

export function bauen2(state: MatchState, log: readonly EngineEvent[]): MatchState {
  const ergebnis = continueLog(state, log, ctx);
  const abgelehnt = ergebnis.results.filter((r) => r.status === 'rejected');
  if (abgelehnt.length > 0) {
    throw new Error(`Anwenden abgelehnt: ${JSON.stringify(abgelehnt)}`);
  }
  return ergebnis.state;
}

/** Wanduhr `T0 + atSek` als `jetzt` für die Befehle. */
export const jetztBei = (atSek: number): number => T0 + sek(atSek);
