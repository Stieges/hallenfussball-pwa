/**
 * Test-Hilfen „Weiterkommen festlegen“ (hf-pt8f): Ereignisse einer Nichtantritts-Wertung und ein kleines Turnier mit
 * Halbfinale, Finale, Spiel um Platz 3 und Spiel um Platz 5. Nur Testumgebung.
 */
import { reduceMatch } from '../core/match/reduceMatch';
import type { EngineEvent, MatchContext } from '../core/match/types';
import { engineOverlayFields, type EngineOverlayFields, type MatchEngineView } from '../core/match/client';
import { pendingSlot, teamSlot } from '../core/models/matchSlot';
import { TeamIdSchema } from '../core/models/schemas/MatchSlotSchema';
import type { Match, Tournament } from '../types/tournament';
import { createMockMatch, createMockTournament } from './factories';
import { slots, testUuid, vs } from './matchSlotFixtures';

const team = (n: number) => TeamIdSchema.parse(testUuid(n));

export const ADV = {
  nord: team(960), berg: team(961), sued: team(962), mitte: team(963), ost: team(964), ufer: team(965),
  hf1: testUuid(971), finale: testUuid(972), platz3: testUuid(973), platz5: testUuid(974), gruppe: testUuid(975),
} as const;

export const CTX_HF1: MatchContext = { matchId: ADV.hf1, teamAId: ADV.nord, teamBId: ADV.berg };
export const CTX_PLATZ5: MatchContext = { matchId: ADV.platz5, teamAId: ADV.ost, teamBId: ADV.ufer };

let seq = 0;
export function engineEvent(type: EngineEvent['type'], payload: Record<string, unknown> = {}, extra: Partial<EngineEvent> = {}): EngineEvent {
  seq += 1;
  return {
    id: `0000b8f0-0000-4000-8000-${String(seq).padStart(12, '0')}`,
    type, actor: 'leitung', at: 1000 * seq, section: null, clockMs: null, payload, ...extra,
  };
}

export const forfeit = (ctx: MatchContext, absent: 'A' | 'B' | 'both', a = 0, b = 0): EngineEvent =>
  engineEvent('RESULT_ENTRY', { scores: { [ctx.teamAId]: a, [ctx.teamBId]: b }, forfeit: { absent } });

/** Überlagerungsfelder aus einem Verlauf; `confirmed` = Zahl der vom Server bestätigten Einträge (Standard: alle). */
export function fieldsFrom(ctx: MatchContext, log: EngineEvent[], confirmed = log.length): EngineOverlayFields {
  const { state } = reduceMatch(log, ctx);
  const view: MatchEngineView = { result: { state, localRejected: [], needsFullReload: false }, log, confirmedCount: confirmed };
  return engineOverlayFields(view, ctx);
}

export function advancementTournament(overrides: Partial<Tournament> = {}): Tournament {
  const koGame = (patch: Partial<Match> & { id: string }): Match =>
    createMockMatch({ group: undefined, isFinal: true, matchStatus: 'scheduled', ...patch });
  return createMockTournament({
    teams: [
      { id: ADV.nord, name: 'FC Nord' }, { id: ADV.berg, name: 'DJK Berg' }, { id: ADV.sued, name: 'SV Süd' },
      { id: ADV.mitte, name: 'SG Mitte' }, { id: ADV.ost, name: 'SC Ost' }, { id: ADV.ufer, name: 'VfB Ufer' },
    ],
    matches: [
      koGame({ id: ADV.hf1, matchNumber: 11, phase: 'semifinal', ...vs(ADV.nord, ADV.berg) }),
      koGame({ id: ADV.finale, matchNumber: 14, phase: 'final', finalType: 'final', ...slots(pendingSlot(resultOfHf1('winner')), teamSlot(ADV.sued)) }),
      koGame({ id: ADV.platz3, matchNumber: 13, phase: 'final', finalType: 'thirdPlace', ...slots(pendingSlot(resultOfHf1('loser')), teamSlot(ADV.mitte)) }),
      koGame({ id: ADV.platz5, matchNumber: 12, phase: 'final', finalType: 'fifthSixth', ...vs(ADV.ost, ADV.ufer) }),
      createMockMatch({ id: ADV.gruppe, matchNumber: 1, group: 'A', ...vs(ADV.nord, ADV.sued), matchStatus: 'scheduled' }),
    ],
    groupSystem: 'groupsAndFinals',
    ...overrides,
  });
}

export function resultOfHf1(role: 'winner' | 'loser'): { kind: 'matchResult'; matchId: string; role: 'winner' | 'loser' } {
  return { kind: 'matchResult', matchId: ADV.hf1, role };
}

export const matchById = (t: Tournament, id: string): Match => {
  const found = t.matches.find((m) => m.id === id);
  if (!found) { throw new Error(`Testlage: Spiel ${id} fehlt`); }
  return found;
};

