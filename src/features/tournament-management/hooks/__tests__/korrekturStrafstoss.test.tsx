/**
 * Strafstoß-Abfrage beim Korrigieren eines beendeten K.-o.-Spiels (Record `2026-10-02_ergebnisse-korrigieren`: @EK-018, @EK-032, @EK-053,
 * @EK-065, @EK-066, @EK-067; @TM-052). Testwerte aus dem Gherkin: Halbfinale 1 „FC Nord gegen SG Mitte“ (hier Heim- und Auswärtsteam der
 * Testumgebung), 2:1 beendet bzw. 1:1 mit 4:3. „Gespielt“ heißt am Feld angepfiffen und abgepfiffen (nur dann darf „Wieder öffnen“ da sein).
 */
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import type { ReactNode } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, render as renderUi, renderHook, screen, cleanup } from '@testing-library/react';

vi.unmock('i18next');
vi.unmock('react-i18next');
vi.mock('../../../../hooks/useActorRole', () => ({ useActorRole: () => 'leitung' }));

import { initRealDeI18n } from '../../../../test/realDeI18n';
import { MatchEngineContext } from '../../../match-engine/matchEngineContextInstance';
import { MatchCommands } from '../../../../core/match/client';
import { cacheColumns } from '../../../../core/match/client/cacheColumns';
import { toShootoutKicks } from '../../../../core/match/client/viewAdapters';
import { buildValidMatches } from '../../../../hooks/engineMatchModel';
import { serverRulesFor } from '../../../../hooks/engineServerRules';
import { createMockMatch } from '../../../../test/factories';
import { resultOf, slots, testUuid, vs } from '../../../../test/matchSlotFixtures';
import { teamSlot } from '../../../../core/models/matchSlot';
import { FC_NORD, HEIM, GAST, SPIEL_7, SV_SUED, makeScheduleEngine, scheduleTournament, settle, type ScheduleEngine } from '../../../../test/scheduleEngineHarness';
import type { Match, Tournament } from '../../../../types/tournament';
import { ShootoutProtocolRows } from '../../../../components/live-cockpit/components/ShootoutProtocolRows';
import { rejectionReasonKey } from '../../../collaboration/outbox/rejectionText';
import { ScheduleResultEntryPrompt } from '../../components/ScheduleResultEntryPrompt';
import { useScheduleResultEntry, type UseScheduleResultEntryOptions } from '../useScheduleResultEntry';

await initRealDeI18n();

const HF1 = testUuid(401);
const FINALE_ID = testUuid(402);
const SPIEL_12 = testUuid(405);

type Regel = 'shootout' | 'overtime-then-shootout' | 'goldenGoal';

function cup(options: { regel?: Regel; finale?: Match['matchStatus']; spiel12?: Match['matchStatus'] } = {}): Tournament {
  const { regel = 'shootout', finale = 'scheduled', spiel12 } = options;
  const t = scheduleTournament({}, [
    createMockMatch({ id: HF1, matchNumber: 11, field: 1, group: undefined, phase: 'semifinal', isFinal: true, ...vs(HEIM, GAST), matchStatus: 'scheduled' }),
    createMockMatch({ id: FINALE_ID, matchNumber: 14, field: 2, group: undefined, phase: 'final', isFinal: true, finalType: 'final', ...slots(resultOf(HF1, 'winner'), teamSlot(SV_SUED)), originA: { kind: 'matchResult', matchId: HF1, role: 'winner' }, matchStatus: finale }),
    ...(spiel12 === undefined ? [] : [createMockMatch({ id: SPIEL_12, matchNumber: 12, field: 1, group: undefined, phase: 'final', isFinal: true, ...vs(FC_NORD, SV_SUED), matchStatus: spiel12 })]),
  ]);
  return { ...t, finalsConfig: { preset: 'none', tiebreaker: regel } };
}

function setup(h: ScheduleEngine, tournament: Tournament, extra: Partial<UseScheduleResultEntryOptions> = {}) {
  const showWarning = vi.fn();
  const onWiederOeffnen = vi.fn();
  const wrapper = ({ children }: { children: ReactNode }) => <MatchEngineContext.Provider value={h.value}>{children}</MatchEngineContext.Provider>;
  const hook = renderHook(() => useScheduleResultEntry({ tournament, showWarning, lockFinishedResults: false, onWiederOeffnen, ...extra }), { wrapper });
  const onStale = vi.fn();
  const enter = async (matchId: string, a: number, b: number) => {
    let done: Promise<boolean> = Promise.resolve(true);
    act(() => { done = hook.result.current.enterScore(matchId, a, b, undefined, onStale); });
    await act(async () => { await settle(); });
    return { done };
  };
  const answer = async (value: string | null) => { await act(async () => { hook.result.current.answerPrompt(value); await settle(); }); };
  const prompt = () => hook.result.current.prompt;
  const commands = new MatchCommands({ engine: h.engine, store: h.store, sender: h.sender, accountId: h.value.accountId });
  return { hook, enter, answer, prompt, showWarning, onWiederOeffnen, onStale, commands };
}

const entryOf = (tournament: Tournament, matchId: string) => {
  const entry = buildValidMatches(tournament).find((e) => e.externalId === matchId);
  if (!entry) { throw new Error('Spiel fehlt'); }
  return entry;
};
const stateOf = (h: ScheduleEngine, tournament: Tournament, matchId: string) => {
  const state = h.engine.view(entryOf(tournament, matchId).matchId)?.result.state;
  if (!state) { throw new Error('kein Zustand'); }
  return state;
};
const gesendet = (h: ScheduleEngine) => h.api.mock.calls.flatMap(([, events]) => events);

/** Am Feld gespielt: Anpfiff, Tore, Abpfiff; bei Gleichstand im K.-o. das Strafstoßschießen `schuesse` (Heim:Gast). */
async function spiele(h: ScheduleEngine, tournament: Tournament, tore: [number, number], schuesse?: [number, number]) {
  const commands = new MatchCommands({ engine: h.engine, store: h.store, sender: h.sender, accountId: h.value.accountId });
  const { matchId, ctx } = entryOf(tournament, HF1);
  await act(async () => {
    await h.engine.ensureMatch(matchId, ctx, tournament.id);
    await commands.start(matchId, ctx, 'leitung', serverRulesFor(tournament, tournament.matches.find((m) => m.id === HF1)));
    for (const [teamId, n] of [[ctx.teamAId, tore[0]], [ctx.teamBId, tore[1]]] as const) {
      for (let i = 0; i < n; i++) { await commands.goal(matchId, ctx, 'leitung', teamId, false); }
    }
    await commands.finish(matchId, ctx, 'leitung');
    if (schuesse) {
      for (let i = 0; i < 5; i++) {
        await commands.recordShot(matchId, ctx, 'leitung', ctx.teamAId, i < schuesse[0]);
        await commands.recordShot(matchId, ctx, 'leitung', ctx.teamBId, i < schuesse[1]).catch(() => undefined);
      }
      await commands.endShootout(matchId, ctx, 'leitung');
    }
    await settle();
  });
  expect(stateOf(h, tournament, HF1).status).toBe('finished');
  h.api.mockClear();
}

const zeige = (view: ReturnType<typeof setup>) => renderUi(<ScheduleResultEntryPrompt prompt={view.prompt()} answerPrompt={vi.fn()} />);

describe('Strafstoß-Abfrage in der Korrektur', () => {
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

  describe('@EK-018 die Entscheidung nach der Turnierregel der Runde', () => {
    async function aufZweiZwei(regel: Regel) {
      const tournament = cup({ regel });
      await spiele(h, tournament, [2, 1]);
      const view = setup(h, tournament);
      const { done } = await view.enter(HF1, 2, 2);
      zeige(view);
      return { view, done };
    }

    it('@EK-018 Zeile „Strafstoßschießen“: Ergebnis des Strafstoßschießens, „Wieder öffnen“ daneben, kein Satz zur Verlängerung', async () => {
      const { view, done } = await aufZweiZwei('shootout');
      expect(screen.getByText('Ergebnis des Strafstoßschießens')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Wieder öffnen' })).toBeInTheDocument();
      expect(screen.queryByTestId('result-entry-shootout-rule')).toBeNull();
      expect(screen.queryByRole('button', { name: 'Endstand ändern' })).toBeNull();
      await view.answer(null);
      expect(await done).toBe(false);
      expect(gesendet(h)).toEqual([]);
    });

    it('@EK-018 Zeile „Verlängerung, dann Strafstoßschießen“: Satz zur Verlängerung, Weg zurück zum Endstand, Strafstoßergebnis, „Wieder öffnen“', async () => {
      const { view, done } = await aufZweiZwei('overtime-then-shootout');
      const satz = screen.getByTestId('result-entry-shootout-rule');
      expect(satz).toHaveTextContent('Verlängerung, dann Strafstoßschießen');
      expect(satz).toHaveTextContent('ändere den Endstand und trag das Tor mit ein');
      expect(satz).toHaveTextContent('Stand es auch danach gleich');
      expect(screen.getByRole('button', { name: 'Endstand ändern' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Wieder öffnen' })).toBeInTheDocument();
      await view.answer('zurueck');
      expect(await done).toBe(false);
      expect(view.onStale).toHaveBeenCalledWith({ now: { a: 2, b: 1 }, eingabe: { a: 2, b: 2 } });
      expect(gesendet(h)).toEqual([]);
    });

    it('@EK-018 Zeile „Golden Goal“: Satz zum Golden Goal, Weg zurück zum Endstand, Strafstoßergebnis (auch nach dem Golden Goal möglich)', async () => {
      const { view, done } = await aufZweiZwei('goldenGoal');
      const satz = screen.getByTestId('result-entry-shootout-rule');
      expect(satz).toHaveTextContent('Golden Goal');
      expect(satz).toHaveTextContent('Stand es auch danach gleich');
      expect(screen.getByRole('button', { name: 'Endstand ändern' })).toBeInTheDocument();
      expect(screen.getByTestId('result-entry-shootout-home')).toBeInTheDocument();
      await view.answer(null);
      await done;
      expect(gesendet(h)).toEqual([]);
    });

    it('@EK-018 @TM-052: Ergebnis, dann Grund, dann eine Korrektur mit Strafstoßergebnis; die Warnung davor nennt den Sieger nach Strafstößen', async () => {
      const tournament = cup({ finale: 'running' });
      await spiele(h, tournament, [2, 1]);
      const view = setup(h, tournament);
      const { done } = await view.enter(HF1, 2, 2);
      await view.answer('3:4');
      expect(view.prompt()).toMatchObject({
        kind: 'reason', before: '2:1', after: '2:2', afterShootout: '3:4',
        folgen: [expect.objectContaining({ neu: 'Auswärtsteam', bisher: 'Heimteam' })],
      });
      await view.answer('input_error');
      expect(await done).toBe(true);
      expect(gesendet(h).map((e) => e.type)).toEqual(['CORRECTION']);
      expect(cacheColumns(stateOf(h, tournament, HF1), entryOf(tournament, HF1).ctx))
        .toMatchObject({ score_a: 2, score_b: 2, penalty_score_a: 3, penalty_score_b: 4, decided_by: 'penalty' });
    });

    it('@EK-018 Abbruch bei der Grund-Abfrage speichert nichts', async () => {
      const tournament = cup();
      await spiele(h, tournament, [2, 1]);
      const view = setup(h, tournament);
      const { done } = await view.enter(HF1, 2, 2);
      await view.answer('4:3');
      await view.answer(null);
      expect(await done).toBe(false);
      expect(gesendet(h)).toEqual([]);
    });

    it('@EK-018 Gegenbeispiel: ein Gruppenspiel 2:1 auf 2:2 fragt nie nach Strafstößen', async () => {
      const tournament = cup();
      const view = setup(h, tournament);
      const eintrag = await view.enter(SPIEL_7, 2, 1);
      if (view.prompt()?.kind === 'future') { await view.answer('yes'); }
      await eintrag.done;
      const { done } = await view.enter(SPIEL_7, 2, 2);
      expect(view.prompt()?.kind).toBe('reason');
      await view.answer('input_error');
      await done;
    });
  });

  describe('@EK-065 bisheriges Strafstoßergebnis vorbelegt', () => {
    it.each([
      ['direkt eingetragen', false],
      ['am Feld geschossen', true],
    ])('@EK-065 1:1 mit 4:3 (%s), Korrektur auf 2:2: vorbelegt mit 4:3; gespeichert wird das eingetragene Ergebnis', async (_art, amFeld) => {
      const tournament = cup();
      if (amFeld) {
        await spiele(h, tournament, [1, 1], [4, 3]);
      }
      const view = setup(h, tournament);
      if (!amFeld) {
        const eintrag = await view.enter(HF1, 1, 1);
        await view.answer('4:3');
        await eintrag.done;
        h.api.mockClear();
      }
      const { done } = await view.enter(HF1, 2, 2);
      zeige(view);
      expect(screen.getByTestId('result-entry-shootout-home')).toHaveValue(4);
      expect(screen.getByTestId('result-entry-shootout-away')).toHaveValue(3);
      await view.answer('5:4');
      expect(view.prompt()).toMatchObject({ kind: 'reason', before: '1:1', beforeShootout: '4:3', after: '2:2', afterShootout: '5:4' });
      cleanup();
      zeige(view);
      expect(document.body.textContent).toContain('bisher 1:1 (4:3 i. E.) – neu 2:2 (5:4 i. E.)');
      await view.answer('input_error');
      await done;
      expect(cacheColumns(stateOf(h, tournament, HF1), entryOf(tournament, HF1).ctx))
        .toMatchObject({ score_a: 2, score_b: 2, penalty_score_a: 5, penalty_score_b: 4 });
    });

    it('@EK-065 gleiches Strafstoßergebnis (4:4) lässt sich nicht speichern: Hinweis, Haupttaste gesperrt', async () => {
      const tournament = cup();
      await spiele(h, tournament, [2, 1]);
      const view = setup(h, tournament);
      const { done } = await view.enter(HF1, 2, 2);
      zeige(view);
      fireEvent.change(screen.getByTestId('result-entry-shootout-home'), { target: { value: '4' } });
      fireEvent.change(screen.getByTestId('result-entry-shootout-away'), { target: { value: '4' } });
      expect(screen.getByTestId('result-entry-shootout-hint')).toHaveTextContent('braucht einen Sieger');
      expect(screen.getByTestId('result-entry-shootout-save')).toBeDisabled();
      await view.answer(null);
      await done;
    });
  });

  describe('@EK-053 Sieger nach Korrektur: die Schüsse stehen als zurückgenommen', () => {
    it('@EK-053 1:1 mit 4:3 am Feld, Korrektur auf 2:1: kein Strafstoßergebnis mehr, der Verlauf zeigt jeden Schuss als zurückgenommen', async () => {
      const tournament = cup();
      await spiele(h, tournament, [1, 1], [4, 3]);
      expect(toShootoutKicks(stateOf(h, tournament, HF1)).some((kick) => kick.retracted)).toBe(false);
      const view = setup(h, tournament);
      const { done } = await view.enter(HF1, 2, 1);
      expect(view.prompt()?.kind).toBe('reason');
      await view.answer('input_error');
      await done;
      const state = stateOf(h, tournament, HF1);
      expect(cacheColumns(state, entryOf(tournament, HF1).ctx)).toMatchObject({ score_a: 2, score_b: 1, penalty_score_a: null, penalty_score_b: null });
      const kicks = toShootoutKicks(state);
      expect(kicks.length).toBeGreaterThan(0);
      expect(kicks.every((kick) => kick.retracted)).toBe(true);
      renderUi(<ShootoutProtocolRows kicks={kicks} homeTeamId={HEIM} homeTeamName="FC Nord" awayTeamName="SG Mitte" variant="sheet" />);
      expect(screen.getAllByTestId('event-retracted-mark')).toHaveLength(kicks.length);
      expect(screen.getAllByTestId('event-retracted-mark')[0]).toHaveTextContent('zurückgenommen');
    });
  });

  describe('@EK-066 „Wieder öffnen“ nur, wo erlaubt', () => {
    async function abfrage(tournament: Tournament, extra: Partial<UseScheduleResultEntryOptions> = {}) {
      await spiele(h, tournament, [2, 1]);
      const view = setup(h, tournament, extra);
      const { done } = await view.enter(HF1, 2, 2);
      zeige(view);
      return { view, done };
    }

    it('@EK-066 Zeile 1: auf Feld 1 kein späteres Spiel: „Wieder öffnen“ führt ins Cockpit von Halbfinale 1, nichts gespeichert', async () => {
      const { view, done } = await abfrage(cup());
      expect(screen.getByRole('button', { name: 'Wieder öffnen' })).toBeInTheDocument();
      await view.answer('reopen');
      expect(await done).toBe(false);
      expect(view.onWiederOeffnen).toHaveBeenCalledWith(HF1);
      expect(view.prompt()).toBeNull();
      expect(gesendet(h)).toEqual([]);
    });

    it('@EK-066 Zeile 2: auf Feld 1 wurde danach Spiel 12 angepfiffen: nur das Strafstoßergebnis', async () => {
      const { view, done } = await abfrage(cup({ spiel12: 'running' }));
      expect(screen.getByTestId('result-entry-shootout-home')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Wieder öffnen' })).toBeNull();
      await view.answer(null);
      await done;
    });

    it('@EK-066 @SL-266 das angepfiffene K.-o.-Folgespiel sperrt wie am Server: keine Taste', async () => {
      const { view, done } = await abfrage(cup({ finale: 'running' }));
      expect(screen.queryByRole('button', { name: 'Wieder öffnen' })).toBeNull();
      await view.answer(null);
      await done;
    });

    it('@EK-066 ein direkt eingetragenes Ergebnis hat keinen Weg „Wieder öffnen“, weder beim Eintragen noch beim Korrigieren', async () => {
      const tournament = cup();
      const view = setup(h, tournament);
      const eintrag = await view.enter(HF1, 1, 1);
      zeige(view);
      expect(screen.queryByRole('button', { name: 'Wieder öffnen' })).toBeNull();
      cleanup();
      await view.answer('4:3');
      await eintrag.done;
      const { done } = await view.enter(HF1, 2, 2);
      zeige(view);
      expect(screen.queryByRole('button', { name: 'Wieder öffnen' })).toBeNull();
      await view.answer(null);
      await done;
    });
  });

  describe('@EK-067 beide nicht angetreten', () => {
    async function gewertet() {
      const tournament = cup();
      const view = setup(h, tournament);
      const { matchId, ctx } = entryOf(tournament, HF1);
      await act(async () => {
        await h.engine.ensureMatch(matchId, ctx, tournament.id);
        await view.commands.forfeit(matchId, ctx, 'leitung', 'both', { a: 0, b: 0 });
        await settle();
      });
      h.api.mockClear();
      return view;
    }

    it('@EK-067 0:0 auf 0:0: keine Strafstoß-Abfrage, die Korrektur wird gesendet', async () => {
      const view = await gewertet();
      const { done } = await view.enter(HF1, 0, 0);
      expect(view.prompt()?.kind).toBe('reason');
      await view.answer('input_error');
      expect(await done).toBe(true);
      expect(gesendet(h).map((e) => e.type)).toEqual(['CORRECTION']);
    });

    it('@EK-067 auf 1:1 fragt der Dialog das Strafstoßergebnis', async () => {
      const view = await gewertet();
      const { done } = await view.enter(HF1, 1, 1);
      expect(view.prompt()?.kind).toBe('shootout');
      await view.answer(null);
      await done;
      expect(gesendet(h)).toEqual([]);
    });
  });

  describe('@EK-032 Änderung von einem anderen Gerät während einer Rückfrage', () => {
    async function fremdeKorrektur(tournament: Tournament, view: ReturnType<typeof setup>) {
      const { matchId, ctx } = entryOf(tournament, HF1);
      await act(async () => {
        const basedOn = stateOf(h, tournament, HF1).lastScoreEventId;
        await view.commands.correct(matchId, ctx, 'leitung', { [ctx.teamAId]: 3, [ctx.teamBId]: 1 }, 'input_error', basedOn, { knockout: true });
        await settle();
      });
      h.api.mockClear();
    }

    it('@EK-032 während der Strafstoß-Abfrage: nichts gespeichert, der neue Stand 3:1 wird gezeigt, keine Grund-Abfrage', async () => {
      const tournament = cup();
      await spiele(h, tournament, [2, 1]);
      const view = setup(h, tournament);
      const { done } = await view.enter(HF1, 2, 2);
      await fremdeKorrektur(tournament, view);
      await view.answer('4:3');
      expect(view.prompt()).toBeNull();
      expect(await done).toBe(false);
      expect(view.onStale).toHaveBeenCalledWith({ message: expect.stringContaining('jetzt 3:1'), now: { a: 3, b: 1 } });
      expect(gesendet(h)).toEqual([]);
    });

    it('@EK-032 während der Grund-Abfrage: nichts gespeichert, der neue Stand wird gezeigt', async () => {
      const tournament = cup();
      await spiele(h, tournament, [2, 1]);
      const view = setup(h, tournament);
      const { done } = await view.enter(HF1, 2, 2);
      await view.answer('4:3');
      await fremdeKorrektur(tournament, view);
      await view.answer('input_error');
      expect(await done).toBe(false);
      expect(view.onStale).toHaveBeenCalledWith(expect.objectContaining({ now: { a: 3, b: 1 } }));
      expect(gesendet(h)).toEqual([]);
    });
  });

  it('@EK-064 eine noch wartende Korrektur ohne Strafstoß wird verständlich abgelehnt, ein anderer Fehler behält seinen Text', () => {
    expect(rejectionReasonKey('INVALID_PAYLOAD', { reason: 'SHOOTOUT_REQUIRED' })).toBe('outbox.rejection.SHOOTOUT_REQUIRED');
    expect(rejectionReasonKey('INVALID_PAYLOAD', { reason: 'INVALID_KIT' })).toBe('outbox.rejection.INVALID_PAYLOAD');
  });
});
