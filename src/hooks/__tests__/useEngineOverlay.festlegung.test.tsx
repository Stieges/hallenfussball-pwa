/**
 * Mit Konto: Solange ein Eintrag des Spiels auf das Senden wartet, blendet das Gerät die Festlegung des Servers aus; nach
 * der Bestätigung kommt sie zurück, auch wenn die gespeicherte Zeile unverändert ist (hf-pt8f, @TM-234, @TM-235).
 */
import { describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useEngineOverlayForTournament } from '../useEngineOverlayForTournament';
import { reduceMatch } from '../../core/match/reduceMatch';
import { ADV, CTX_HF1, advancementTournament, forfeit, matchById } from '../../test/advancementKit';
import type { Tournament } from '../../types/tournament';

const log = [forfeit(CTX_HF1, 'both')];
const engine = vi.hoisted(() => ({ confirmed: 0, listeners: [] as (() => void)[] }));
const view = () => ({ result: { state: reduceMatch(log, CTX_HF1).state, localRejected: [], needsFullReload: false }, log, confirmedCount: engine.confirmed });
const context = {
  accountId: 'olli',
  engine: {
    view: (id: string) => (id === ADV.hf1 ? view() : undefined),
    subscribe: (listener: () => void) => { engine.listeners.push(listener); return () => undefined; },
  },
};
vi.mock('../../features/match-engine/useMatchEngineContext', () => ({ useMatchEngineContextOptional: () => context }));
vi.mock('../../features/match-engine/useEnsureLocalEngineMatches', () => ({ useEnsureLocalEngineMatches: () => undefined }));

const stored: Tournament = (() => {
  const t = advancementTournament();
  return {
    ...t,
    matches: t.matches.map((m) => (m.id !== ADV.hf1 ? m : {
      ...m, matchStatus: 'finished' as const, scoreA: 0, scoreB: 0, decidedBy: 'forfeit' as const, forfeitAbsent: 'both' as const, advanceTeamId: ADV.berg,
    })),
  };
})();

describe('useEngineOverlayForTournament: Festlegung mit Konto', () => {
  it('@TM-235 wartender Eintrag → ausgeblendet; bestätigt bei unveränderter Zeile → wieder da', () => {
    const { result } = renderHook(() => useEngineOverlayForTournament(stored));
    const shown = () => matchById(result.current ?? stored, ADV.hf1).advanceTeamId;
    expect(shown()).toBeUndefined();

    engine.confirmed = 1;
    act(() => { engine.listeners.forEach((listener) => listener()); });
    expect(shown()).toBe(ADV.berg);
  });
});
