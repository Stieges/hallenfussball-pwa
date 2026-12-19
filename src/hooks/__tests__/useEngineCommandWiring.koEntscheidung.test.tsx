/**
 * @OB-009 / @SL-103 / @SL-104 / @TM-051 / @TM-052 (Befund C-KO-ENTSCHEIDUNG-HAENGT), Ebene [Hook]:
 * Das Cockpit schreibt die K.-o.-Entscheidung über die Engine – Wahl (TIEBREAK_CHOICE), Schüsse (SHOOTOUT_KICK) und Ende (SHOOTOUT_END).
 */
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import type { Tournament } from '../../types/tournament';
import type { LiveMatch } from '../../core/models/LiveMatch';

const mockShowWarning = vi.fn();
vi.mock('../../components/ui/Toast/ToastContext', () => ({
  useToast: () => ({ showWarning: mockShowWarning, showError: vi.fn(), showInfo: vi.fn() }),
}));
vi.mock('../../lib/sentry', () => ({ captureFeatureError: vi.fn() }));
vi.mock('../../features/auth/hooks/useMyTournamentRole', () => ({
  useMyTournamentRole: () => ({ role: 'owner', isLoading: false }),
}));

import { useEngineCommandWiring } from '../useEngineCommandWiring';
import { looseVs } from '../../test/matchSlotFixtures';
import { makeEngineContext } from '../../test/engineContextFixture';
import { MatchCommands } from '../../core/match/client';

const MATCH_ID = 'engine-1';

function halbfinale(tiebreaker: string): Tournament {
  return {
    id: 'tour-ko',
    matches: [{ id: MATCH_ID, ...looseVs('teama', 'teamb'), round: 1, field: 1, matchNumber: 11, phase: 'semifinal', isFinal: true }],
    teams: [{ id: 'teama', name: 'FC Nord' }, { id: 'teamb', name: 'SC Ost' }],
    groupPhaseGameDuration: 10,
    finalRoundGameDuration: 10,
    finalsConfig: { tiebreaker },
  } as unknown as Tournament;
}

async function aufgebaut(tiebreaker = 'shootout') {
  const engineContext = await makeEngineContext();
  const live = new Map<string, LiveMatch>([[MATCH_ID, { id: MATCH_ID } as unknown as LiveMatch]]);
  const { result } = renderHook(() => useEngineCommandWiring(halbfinale(tiebreaker), engineContext, live));
  return { engineContext, h: result.current };
}

async function bis11Abgepfiffen(h: Awaited<ReturnType<typeof aufgebaut>>['h']): Promise<void> {
  expect(await h.handleStart(MATCH_ID)).toBe(true);
  await h.handleGoal(MATCH_ID, 'teama', 1);
  await h.handleGoal(MATCH_ID, 'teamb', 1);
  await h.handleFinish(MATCH_ID);
}

async function typen(engineContext: Awaited<ReturnType<typeof aufgebaut>>['engineContext']): Promise<string[]> {
  const copy = await engineContext.store.load(engineContext.accountId, MATCH_ID);
  return (copy?.pending ?? []).map((e) => e.type);
}

describe('@OB-009 [Hook] Wahl der Entscheidung geht als TIEBREAK_CHOICE an die Engine', () => {
  beforeEach(() => { mockShowWarning.mockClear(); });

  it.each([['overtime'], ['goldenGoal'], ['shootout']] as const)('@OB-009 @SL-053 Knopf „%s“ → handleChooseTiebreak setzt genau diese Wahl ab (kein „folgt später“)', async (wahl) => {
    const abgesetzt = vi.spyOn(MatchCommands.prototype, 'chooseTiebreak');
    const { h } = await aufgebaut();
    expect(typeof h.handleChooseTiebreak).toBe('function');
    await h.handleChooseTiebreak(MATCH_ID, wahl);
    expect(abgesetzt).toHaveBeenCalledTimes(1);
    expect(abgesetzt.mock.calls[0][3]).toBe(wahl);
    abgesetzt.mockRestore();
  });
});

describe('@SL-103 @SL-104 @TM-051 [Hook] Strafstoßschießen im Cockpit: Schüsse und Ende über die Engine', () => {
  it('@TM-051 Halbfinale 1:1 abgepfiffen, eingestellt „Strafstoßschießen“ → die Engine steht im Strafstoßschießen, kein Endstand', async () => {
    const { engineContext, h } = await aufgebaut();
    await bis11Abgepfiffen(h);
    expect(await typen(engineContext)).not.toContain('SHOOTOUT_END');
    expect(engineContext.engine.view(MATCH_ID)?.result.state.status).toBe('shootout');
  });

  it('@SL-103 Treffer für FC Nord, Fehlschuss für SC Ost → 1:0 im Strafstoßschießen, beide Schüsse als SHOOTOUT_KICK im Log', async () => {
    const { engineContext, h } = await aufgebaut();
    await bis11Abgepfiffen(h);
    await h.handleRecordShot(MATCH_ID, 'teama', true);
    await h.handleRecordShot(MATCH_ID, 'teamb', false);
    const stand = engineContext.engine.view(MATCH_ID)?.result.state;
    expect(stand?.scores.teama.shootout).toBe(1);
    expect(stand?.scores.teamb.shootout).toBe(0);
    expect((await typen(engineContext)).filter((t) => t === 'SHOOTOUT_KICK')).toHaveLength(2);
  });

  it('@SL-104 steht der Sieger fest (3:0 nach drei Schüssen je Team, Vorgabe 5 Schützen), beendet handleEndShootout das Spiel (Strafstoßschießen entschieden)', async () => {
    const { engineContext, h } = await aufgebaut();
    await bis11Abgepfiffen(h);
    for (const [team, scored] of [['teama', true], ['teamb', false], ['teama', true], ['teamb', false], ['teama', true], ['teamb', false]] as const) {
      await h.handleRecordShot(MATCH_ID, team, scored);
    }
    await h.handleEndShootout(MATCH_ID);
    const stand = engineContext.engine.view(MATCH_ID)?.result.state;
    expect(stand?.status).toBe('finished');
    expect(stand?.baseDecidedBy).toBe('shootout');
  });

  it('@SL-104 Gegenbeispiel: ohne Sieger lehnt die Engine das Ende ab, Hinweis statt Absturz', async () => {
    const { engineContext, h } = await aufgebaut();
    await bis11Abgepfiffen(h);
    await h.handleRecordShot(MATCH_ID, 'teama', true);
    await h.handleEndShootout(MATCH_ID);
    expect(engineContext.engine.view(MATCH_ID)?.result.state.status).toBe('shootout');
    expect(mockShowWarning).toHaveBeenCalled();
  });
});
