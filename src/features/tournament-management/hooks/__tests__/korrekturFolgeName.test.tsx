/**
 * B1.5 PR 2a – der Korrektur-Dialog nennt ein betroffenes Folgespiel nach seiner Runde (Record `2026-10-02_ergebnisse-korrigieren`,
 * @EK-015): ein Halbfinale heißt nicht „Finalspiel“.
 */
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import type { ReactNode } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';

vi.unmock('i18next');
vi.unmock('react-i18next');
vi.mock('../../../../hooks/useActorRole', () => ({ useActorRole: () => 'leitung' }));
vi.mock('../../../../components/ui/Toast', () => ({ useToast: () => ({ showWarning: vi.fn(), showError: vi.fn(), showSuccess: vi.fn(), showInfo: vi.fn() }) }));

import { initRealDeI18n } from '../../../../test/realDeI18n';
import { MatchEngineContext } from '../../../match-engine/matchEngineContextInstance';
import { MatchCommands } from '../../../../core/match/client';
import { buildValidMatches } from '../../../../hooks/engineMatchModel';
import { serverRulesFor } from '../../../../hooks/engineServerRules';
import { createMockMatch } from '../../../../test/factories';
import { resultOf, slots, testUuid, vs } from '../../../../test/matchSlotFixtures';
import { teamSlot } from '../../../../core/models/matchSlot';
import { GAST, HEIM, SV_SUED, makeScheduleEngine, scheduleTournament, settle, type ScheduleEngine } from '../../../../test/scheduleEngineHarness';
import { useScheduleResultEntry } from '../useScheduleResultEntry';

await initRealDeI18n();

const QF = testUuid(401);
const HF = testUuid(402);

describe('@EK-015 Name des betroffenen Folgespiels', () => {
  let h: ScheduleEngine;
  beforeEach(async () => {
    vi.stubGlobal('indexedDB', new IDBFactory());
    h = await makeScheduleEngine();
  });
  afterEach(() => {
    cleanup();
    h.engine.stop();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('@EK-015 laufendes Halbfinale → „Halbfinale (Spiel 14)“, nicht „Finalspiel“', async () => {
    const tournament = {
      ...scheduleTournament({}, [
        createMockMatch({ id: QF, matchNumber: 11, field: 1, group: undefined, phase: 'quarterfinal', isFinal: true, ...vs(HEIM, GAST), matchStatus: 'scheduled' }),
        createMockMatch({ id: HF, matchNumber: 14, field: 2, group: undefined, phase: 'semifinal', isFinal: true, ...slots(resultOf(QF, 'winner'), teamSlot(SV_SUED)), originA: { kind: 'matchResult', matchId: QF, role: 'winner' }, matchStatus: 'running' }),
      ]),
      finalsConfig: { preset: 'none' as const, tiebreaker: 'shootout' as const },
    };
    const entry = buildValidMatches(tournament).find((e) => e.externalId === QF);
    if (!entry) { throw new Error('Spiel fehlt'); }
    const commands = new MatchCommands({ engine: h.engine, store: h.store, sender: h.sender, accountId: h.value.accountId });
    await act(async () => {
      await h.engine.ensureMatch(entry.matchId, entry.ctx, tournament.id);
      await commands.start(entry.matchId, entry.ctx, 'leitung', serverRulesFor(tournament, tournament.matches[0]));
      await commands.goal(entry.matchId, entry.ctx, 'leitung', entry.ctx.teamAId, false);
      await commands.finish(entry.matchId, entry.ctx, 'leitung');
      await settle();
    });
    const wrapper = ({ children }: { children: ReactNode }) => <MatchEngineContext.Provider value={h.value}>{children}</MatchEngineContext.Provider>;
    const hook = renderHook(() => useScheduleResultEntry({ tournament, showWarning: vi.fn(), lockFinishedResults: false, onWiederOeffnen: vi.fn() }), { wrapper });

    let done: Promise<boolean> = Promise.resolve(true);
    act(() => { done = hook.result.current.enterScore(QF, 0, 1, undefined, vi.fn()); });
    await act(async () => { await settle(); });

    const prompt = hook.result.current.prompt;
    expect(prompt?.kind === 'reason' ? prompt.folgen?.map((f) => f.label) : undefined).toEqual(['Halbfinale (Spiel 14)']);
    await act(async () => { hook.result.current.answerPrompt(null); await settle(); });
    await done;
  });
});
