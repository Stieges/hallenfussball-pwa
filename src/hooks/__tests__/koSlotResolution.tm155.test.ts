/**
 * C-KO-RUECKFALL-SCHREIBT-GELEERTE-SEITE (hf-xos.17), stellt @TM-155 wieder her: Der Geräte-Rückfall der K.-o.-Auflösung
 * schickt nur die in diesem Lauf neu aufgelösten Seiten. Hat der Server die andere Seite geleert (Korrektur ohne Sieger,
 * Entscheidung 1B), schreibt das Gerät das veraltete, automatisch besetzte Team nicht zurück.
 * Echter Weg: Engine-Ansicht → `withEngineResult` → `slotUpdatesAfterResult` → `applySlotUpdates`. Ebene [App].
 */
import { describe, expect, it } from 'vitest';
import { reduceMatch } from '../../core/match';
import type { MatchEngineView } from '../../core/match/client';
import { pendingSlot, slotTeamId, teamSlot } from '../../core/models/matchSlot';
import { createMockMatch } from '../../test/factories';
import { FC_NORD, GAST, HALBFINALE_1, HEIM, SV_SUED, scheduleTournament } from '../../test/scheduleEngineHarness';
import { buildValidMatches } from '../engineMatchModel';
import { applySlotUpdates, slotUpdatesAfterResult, withEngineResult } from '../koSlotResolution';

const HF1_ID = '00000000-0000-4000-8000-0000000025a1';
const HF2_ID = '00000000-0000-4000-8000-0000000025a2';
const FINALE_ID = 'finale-tm155';
const SIEGER_HF1 = { kind: 'matchResult' as const, matchId: HF1_ID, role: 'winner' as const };
const SIEGER_HF2 = { kind: 'matchResult' as const, matchId: HF2_ID, role: 'winner' as const };

/** Finale mit zwei Seiten; der Test legt fest, was auf dem Gerät auf jeder Seite steht. */
function turnier(slotA: ReturnType<typeof pendingSlot> | ReturnType<typeof teamSlot>, slotB: ReturnType<typeof pendingSlot> | ReturnType<typeof teamSlot>) {
  const finale = createMockMatch({
    id: FINALE_ID, matchNumber: 12, group: undefined, phase: 'final', isFinal: true, slotA, slotB, matchStatus: 'scheduled',
  });
  return scheduleTournament({ [HALBFINALE_1]: { id: HF1_ID } }, [finale]);
}

function nachSiegHeim(tournament: ReturnType<typeof turnier>) {
  const entry = buildValidMatches(tournament).find((candidate) => candidate.externalId === HF1_ID);
  if (!entry) {
    throw new Error('Halbfinale 1 fehlt');
  }
  const result = reduceMatch([{
    id: '0000a155-0000-4000-8000-0000000000f1', type: 'RESULT_ENTRY', actor: 'leitung', at: 1000, section: null, clockMs: null,
    payload: { scores: { [HEIM]: 2, [GAST]: 1 } },
  }], entry.ctx);
  const view: MatchEngineView = { result: { state: result.state, localRejected: [], needsFullReload: false }, log: [], confirmedCount: 1 };
  return slotUpdatesAfterResult(withEngineResult(tournament, entry, view, 'leitung-konto'));
}

describe('@TM-155 Rückfall schreibt keine vom Server geleerte Seite zurück', () => {
  it('@TM-155 [App]: Gerät hat Heim automatisch (veraltet), löst nur Gast auf → gesendet wird nur die Gastseite', () => {
    const updates = nachSiegHeim(turnier(teamSlot(FC_NORD, SIEGER_HF2), pendingSlot(SIEGER_HF1)));
    const finale = updates.find((update) => update.id === FINALE_ID);
    expect(finale).toBeDefined();
    expect(finale?.slotB && slotTeamId(finale.slotB)).toBe(HEIM);
    expect('slotA' in (finale ?? {})).toBe(false);
  });

  it('Zusatz (ohne Kennung) [App]: beide Seiten im selben Lauf neu aufgelöst → beide werden gesendet', () => {
    const updates = nachSiegHeim(turnier(pendingSlot(SIEGER_HF1), pendingSlot({ ...SIEGER_HF1, role: 'loser' })));
    const finale = updates.find((update) => update.id === FINALE_ID);
    expect(finale?.slotA && slotTeamId(finale.slotA)).toBe(HEIM);
    expect(finale?.slotB && slotTeamId(finale.slotB)).toBe(GAST);
  });

  it('@TM-156 Zeile 3 [App]: von Hand besetzte andere Seite wird ebenfalls nicht mitgeschickt', () => {
    const updates = nachSiegHeim(turnier(teamSlot(SV_SUED), pendingSlot(SIEGER_HF1)));
    const finale = updates.find((update) => update.id === FINALE_ID);
    expect('slotA' in (finale ?? {})).toBe(false);
  });

  it('Zusatz (ohne Kennung) [App]: lokaler Stand übernimmt das Teil-Update und lässt die andere Seite unverändert', () => {
    const tournament = turnier(teamSlot(FC_NORD, SIEGER_HF2), pendingSlot(SIEGER_HF1));
    const angewendet = applySlotUpdates(tournament, nachSiegHeim(tournament));
    const finale = angewendet.matches.find((match) => match.id === FINALE_ID);
    expect(finale?.slotA && slotTeamId(finale.slotA)).toBe(FC_NORD);
    expect(finale?.slotB && slotTeamId(finale.slotB)).toBe(HEIM);
  });
});
