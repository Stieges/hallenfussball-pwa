/**
 * Monitor im selben Browser, Turnier ohne Konto: zeigt die auf dem Gerät gespeicherte Festlegung, nach der Rücknahme der
 * Wertung nicht mehr (hf-pt8f, @TM-231, @TM-234).
 */
import { describe, expect, it } from 'vitest';
import { withLocalEngineState } from '../localDisplay';
import type { MatchCopy } from '../../../core/match/client';
import type { EngineEvent } from '../../../core/match/types';
import { ADV, CTX_HF1, advancementTournament, engineEvent, forfeit, matchById } from '../../../test/advancementKit';

const wertung = forfeit(CTX_HF1, 'both');
const base = advancementTournament();
const turnier = {
  ...base,
  matches: base.matches.map((m) => (m.id === ADV.hf1 ? { ...m, localAdvance: { teamId: ADV.berg, reason: 'Los', forfeitEventId: wertung.id } } : m)),
};

function kopie(events: EngineEvent[]): { all: () => Promise<MatchCopy[]> } {
  const copy: MatchCopy = {
    formatVersion: 2, accountId: 'guest', matchId: ADV.hf1, ctx: CTX_HF1, confirmed: events.map((e, i) => ({ ...e, seq: i + 1 })),
    watermarkSeq: events.length, acked: [], pending: [], rejected: [], review: [], updatedAt: 1,
  };
  return { all: () => Promise.resolve([copy]) };
}

describe('withLocalEngineState: Festlegung', () => {
  it('@TM-231 der Monitor zeigt DJK Berg als festgelegt', async () => {
    const result = await withLocalEngineState(turnier, kopie([wertung]));
    expect(matchById(result, ADV.hf1)).toMatchObject({ advanceTeamId: ADV.berg, forfeitAbsent: 'both' });
  });

  it('@TM-234 nach der Rücknahme nicht mehr', async () => {
    const result = await withLocalEngineState(turnier, kopie([wertung, engineEvent('REOPEN')]));
    expect(matchById(result, ADV.hf1).advanceTeamId).toBeUndefined();
  });
});
