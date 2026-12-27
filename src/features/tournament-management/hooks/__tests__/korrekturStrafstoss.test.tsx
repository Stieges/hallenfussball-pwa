/**
 * Strafstoß-Abfrage beim Korrigieren eines beendeten K.-o.-Spiels (Record `2026-10-02_ergebnisse-korrigieren`: @EK-018, @EK-032, @EK-053,
 * @EK-065, @EK-066, @EK-067; @TM-052). Testwerte aus dem Gherkin: Halbfinale 1 „FC Nord gegen SG Mitte“ (hier Heim- und Auswärtsteam der
 * Testumgebung), 2:1 beendet bzw. 1:1 mit 4:3. „Gespielt“ heißt am Feld angepfiffen und abgepfiffen (nur dann darf „Wieder öffnen“ da sein).
 */
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import type { ReactNode } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, render as renderUi, renderHook, screen, cleanup, waitFor } from '@testing-library/react';

vi.unmock('i18next');
vi.unmock('react-i18next');
vi.mock('../../../../hooks/useActorRole', () => ({ useActorRole: () => 'leitung' }));
vi.mock('../../../../components/ui/Toast', () => ({ useToast: () => ({ showWarning: vi.fn(), showError: vi.fn(), showSuccess: vi.fn(), showInfo: vi.fn() }) }));

import { initRealDeI18n } from '../../../../test/realDeI18n';
import { MatchEngineContext } from '../../../match-engine/matchEngineContextInstance';
import { MatchCommands } from '../../../../core/match/client';
import { cacheColumns } from '../../../../core/match/client/cacheColumns';
import { toShootoutKicks } from '../../../../core/match/client/viewAdapters';
import { buildValidMatches } from '../../../../hooks/engineMatchModel';
import { serverRulesFor } from '../../../../hooks/engineServerRules';
import { createMockMatch } from '../../../../test/factories';
import { makeLiveMatch } from '../../../../components/live-cockpit/__tests__/cockpitFixtures';
import { resultOf, slots, testUuid, vs } from '../../../../test/matchSlotFixtures';
import { teamSlot } from '../../../../core/models/matchSlot';
import { FC_NORD, HEIM, GAST, NOW, SPIEL_7, SV_SUED, makeScheduleEngine, scheduleTournament, settle, type ScheduleEngine } from '../../../../test/scheduleEngineHarness';
import type { Match, Tournament } from '../../../../types/tournament';
import { ShootoutProtocolRows } from '../../../../components/live-cockpit/components/ShootoutProtocolRows';
import { rejectionReasonKey } from '../../../collaboration/outbox/rejectionText';
import { ScheduleResultEntryPrompt } from '../../components/ScheduleResultEntryPrompt';
import { NACHLESE_GRENZE_MS } from '../scheduleCorrection';
import { useCockpitKorrektur } from '../useCockpitKorrektur';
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

/**
 * Was der Server beim Nachlesen liefert, wenn inzwischen ein anderes Gerät auf `tore` korrigiert hat: alle schon angenommenen
 * Einträge des Spiels und danach die fremde Korrektur (Grundlage: der jetzige Stand).
 */
async function serverMitFremderKorrektur(h: ScheduleEngine, tournament: Tournament, tore: [number, number]) {
  const { ctx, matchId } = entryOf(tournament, HF1);
  const copy = await h.store.load(h.value.accountId, matchId);
  const bisher = [...(copy?.confirmed ?? []), ...(copy?.acked ?? [])].map((event, i) => ({ ...event, seq: i + 1 }));
  const fremd = {
    id: testUuid(900), type: 'CORRECTION' as const, actor: 'leitung' as const, at: NOW + 1, section: null, clockMs: null, teamId: null, targetId: null,
    payload: { scores: { [ctx.teamAId]: tore[0], [ctx.teamBId]: tore[1] }, reason: 'input_error', basedOn: stateOf(h, tournament, HF1).lastScoreEventId }, seq: bisher.length + 1,
  };
  return { events: [...bisher, fremd], newWatermark: fremd.seq };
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

    it('@EK-018 Zeile „Strafstoßschießen“: „Es fehlt ein Sieger“, „Wieder öffnen“ daneben, kein Satz zur Verlängerung', async () => {
      const { view, done } = await aufZweiZwei('shootout');
      expect(screen.getByRole('dialog', { name: 'Es fehlt ein Sieger' })).toBeInTheDocument();
      expect(screen.getByText(/Öffne das Spiel wieder und lass schießen/)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Wieder öffnen' })).toBeInTheDocument();
      expect(screen.queryByTestId('result-entry-shootout-rule')).toBeNull();
      expect(screen.queryByRole('button', { name: 'Endstand ändern' })).toBeNull();
      await view.answer(null);
      expect(await done).toBe(false);
      expect(gesendet(h)).toEqual([]);
    });

    it('@EK-018 Zeile „Verlängerung, dann Strafstoßschießen“: Satz zur Verlängerung, Strafstoßergebnis, „Wieder öffnen“', async () => {
      const { view, done } = await aufZweiZwei('overtime-then-shootout');
      const satz = screen.getByTestId('result-entry-shootout-rule');
      expect(satz).toHaveTextContent('Fiel in der Verlängerung ein Tor, ändere den Endstand.');
      expect(screen.getByRole('button', { name: 'Wieder öffnen' })).toBeInTheDocument();
      await view.answer(null);
      await done;
      expect(gesendet(h)).toEqual([]);
    });

    it('@EK-018 Zeile „Golden Goal“: Satz zum Golden Goal, Strafstoßergebnis (auch nach dem Golden Goal möglich)', async () => {
      const { view, done } = await aufZweiZwei('goldenGoal');
      const satz = screen.getByTestId('result-entry-shootout-rule');
      expect(satz).toHaveTextContent('Fiel ein Golden Goal, ändere den Endstand.');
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
      h.api.mockClear();
      const { done } = await view.enter(SPIEL_7, 2, 2);
      expect(view.prompt()?.kind).toBe('reason');
      await view.answer('input_error');
      expect(await done).toBe(true);
      expect(gesendet(h).map((e) => e.type)).toEqual(['CORRECTION']);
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
      // durchgestrichen ist nur der Schuss, nicht die Zeile und nicht das Wort; das Wort ist so groß wie der Eintrag
      for (const marke of screen.getAllByTestId('event-retracted-mark')) {
        const zeile = marke.closest<HTMLElement>('[data-testid="event-shootout-kick"]');
        const text = marke.previousElementSibling as HTMLElement;
        expect(zeile?.style.textDecoration ?? '').not.toContain('line-through');
        expect(marke.style.textDecoration).not.toContain('line-through');
        expect(text.style.textDecoration).toBe('line-through');
        expect(marke.style.fontSize).toBe(text.style.fontSize);
      }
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
      expect(view.onStale).toHaveBeenCalledWith({ message: expect.stringContaining('Jetzt: 3:1'), now: { a: 3, b: 1 } });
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

  describe('@EK-015 die Folgenwarnung kennt auch die am Feld geschossenen Strafstöße', () => {
    it('@EK-015 1:1 mit 4:3 am Feld, Korrektur auf 1:2: das laufende Finale bekäme das Auswärtsteam statt des Heimteams', async () => {
      const tournament = cup({ finale: 'running' });
      await spiele(h, tournament, [1, 1], [4, 3]);
      const view = setup(h, tournament);
      const { done } = await view.enter(HF1, 1, 2);
      const prompt = view.prompt();
      expect(prompt?.kind === 'reason' ? prompt.folgen : undefined).toEqual([expect.objectContaining({ neu: 'Auswärtsteam', bisher: 'Heimteam', status: 'running' })]);
      await view.answer(null);
      await done;
    });
  });

  describe('@EK-032 die fremde Änderung liegt nur beim Server', () => {
    it.each([['Strafstoß-Abfrage', false], ['Grund-Abfrage', true]])('@EK-032 nachgelesen nach der %s: nichts gespeichert, der Stand des Servers 3:1 wird gezeigt', async (_wann, beimGrund) => {
      const tournament = cup();
      await spiele(h, tournament, [2, 1]);
      const view = setup(h, tournament);
      const { done } = await view.enter(HF1, 2, 2);
      if (beimGrund) { await view.answer('4:3'); }
      const antwort = await serverMitFremderKorrektur(h, tournament, [3, 1]);
      h.fetchConfirmed.mockResolvedValue(antwort);
      await view.answer(beimGrund ? 'input_error' : '4:3');
      expect(await done).toBe(false);
      expect(view.onStale).toHaveBeenCalledWith(expect.objectContaining({ now: { a: 3, b: 1 } }));
      expect(view.prompt()).toBeNull();
      expect(gesendet(h)).toEqual([]);
    });
  });

  describe('@EK-033 eine Korrektur wartet nach „Speichern“ nicht auf das Netz', () => {
    /** Netz hängt: weder Nachlesen noch Senden kommt je zurück. */
    function netzHaengt() {
      h.fetchConfirmed.mockImplementation(() => new Promise<never>(() => undefined));
      h.api.mockImplementation(() => new Promise<never>(() => undefined));
    }
    const inWarteschlange = async (tournament: Tournament, matchId: string) =>
      ((await h.store.load(h.value.accountId, entryOf(tournament, matchId).matchId))?.pending ?? []).map((e) => e.type);
    /** Beantwortet die Abfragen nacheinander und wartet höchstens 4 s auf das Speichern; 'haengt' = bis dahin nicht gespeichert. */
    async function speichern(view: ReturnType<typeof setup>, done: Promise<boolean>, antworten: ('4:3' | 'input_error')[]) {
      for (const antwort of antworten) {
        const art = antwort === '4:3' ? 'shootout' : 'reason';
        // außerhalb von `act`: die nächste Abfrage kommt erst nach der Zeitgrenze, `waitFor` zeichnet dazwischen neu
        await waitFor(() => { expect(view.prompt()?.kind).toBe(art); }, { timeout: 4000 });
        act(() => { view.hook.result.current.answerPrompt(antwort); });
      }
      let ergebnis: boolean | 'haengt' = 'haengt';
      await act(async () => {
        ergebnis = await Promise.race([done, new Promise<'haengt'>((r) => setTimeout(() => r('haengt'), 4000))]);
        await settle();
      });
      return ergebnis;
    }

    it('@EK-033 Gruppenspiel: Netz hängt nach dem Grund → die Korrektur ist auf dem Gerät gespeichert und wartet auf das Senden', async () => {
      const tournament = cup();
      const view = setup(h, tournament);
      const eintrag = await view.enter(SPIEL_7, 2, 1);
      if (view.prompt()?.kind === 'future') { await view.answer('yes'); }
      await eintrag.done;
      const { done } = await view.enter(SPIEL_7, 3, 1);
      netzHaengt();
      expect(await speichern(view, done, ['input_error'])).toBe(true);
      expect(await inWarteschlange(tournament, SPIEL_7)).toEqual(['CORRECTION']);
      expect(cacheColumns(stateOf(h, tournament, SPIEL_7), entryOf(tournament, SPIEL_7).ctx)).toMatchObject({ score_a: 3, score_b: 1 });
    }, 15_000);

    it('@EK-033 K.-o.-Spiel: Netz hängt ab der Strafstoß-Abfrage → Grund-Abfrage kommt, die Korrektur ist gespeichert', async () => {
      const tournament = cup();
      await spiele(h, tournament, [2, 1]);
      const view = setup(h, tournament);
      const { done } = await view.enter(HF1, 2, 2);
      netzHaengt();
      expect(await speichern(view, done, ['4:3', 'input_error'])).toBe(true);
      expect(await inWarteschlange(tournament, HF1)).toEqual(['CORRECTION']);
      expect(cacheColumns(stateOf(h, tournament, HF1), entryOf(tournament, HF1).ctx)).toMatchObject({ score_a: 2, penalty_score_a: 4, penalty_score_b: 3 });
    }, 15_000);

    it('@EK-033 ohne Netz wird gar nicht nachgelesen: sofort gespeichert', async () => {
      const tournament = cup();
      await spiele(h, tournament, [2, 1]);
      const view = setup(h, tournament);
      const { done } = await view.enter(HF1, 3, 1);
      netzHaengt();
      h.fetchConfirmed.mockClear();
      vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(false);
      const start = Date.now();
      expect(await speichern(view, done, ['input_error'])).toBe(true);
      expect(Date.now() - start).toBeLessThan(NACHLESE_GRENZE_MS);
      expect(h.fetchConfirmed).not.toHaveBeenCalled();
      expect(await inWarteschlange(tournament, HF1)).toEqual(['CORRECTION']);
    }, 15_000);

    it('@EK-033 kommt das Nachlesen erst nach der Grenze (mit fremder Änderung), bleibt es bei genau einer Korrektur ohne Fehler', async () => {
      const tournament = cup();
      await spiele(h, tournament, [2, 1]);
      const view = setup(h, tournament);
      const { done } = await view.enter(HF1, 3, 1);
      const spaet = await serverMitFremderKorrektur(h, tournament, [4, 1]);
      let liefern: () => void = () => undefined;
      h.fetchConfirmed.mockImplementation(() => new Promise((resolve) => { liefern = () => resolve(spaet); }));
      expect(await speichern(view, done, ['input_error'])).toBe(true);
      await act(async () => { liefern(); await settle(); });
      expect(gesendet(h).filter((e) => e.type === 'CORRECTION')).toHaveLength(1);
      expect(view.onStale).not.toHaveBeenCalled();
      expect(view.showWarning).not.toHaveBeenCalled();
      expect(view.prompt()).toBeNull();
    }, 15_000);
  });

  describe('@EK-066 „Wieder öffnen“ aus dem Cockpit', () => {
    it('@EK-066 Korrektur im Cockpit auf 2:2: „Wieder öffnen“ führt ins Cockpit von Halbfinale 1, nichts gespeichert', async () => {
      const tournament = cup();
      await spiele(h, tournament, [2, 1]);
      const oeffnen = vi.fn();
      const liveMatches = new Map([[HF1, makeLiveMatch({ id: HF1, number: 11, status: 'FINISHED', homeScore: 2, awayScore: 1, homeTeam: { id: HEIM, name: 'Heimteam' }, awayTeam: { id: GAST, name: 'Auswärtsteam' } })]]);
      function Cockpit() {
        const korrektur = useCockpitKorrektur(tournament, liveMatches, true, {}, oeffnen);
        return <><button type="button" onClick={() => { korrektur.onKorrigieren?.(HF1); }}>Korrigieren</button>{korrektur.dialoge}</>;
      }
      renderUi(<MatchEngineContext.Provider value={h.value}><Cockpit /></MatchEngineContext.Provider>);
      fireEvent.click(screen.getByRole('button', { name: 'Korrigieren' }));
      fireEvent.change(screen.getByTestId('cockpit-korrektur-home'), { target: { value: '2' } });
      fireEvent.change(screen.getByTestId('cockpit-korrektur-away'), { target: { value: '2' } });
      await act(async () => { await settle(); });
      await act(async () => { fireEvent.click(await screen.findByTestId('cockpit-korrektur-reopen')); await settle(); });
      expect(screen.queryByTestId('cockpit-korrektur-dialog')).toBeNull();
      expect(oeffnen).toHaveBeenCalledExactlyOnceWith(HF1);
      expect(gesendet(h)).toEqual([]);
    });
  });

  it('@EK-064 eine noch wartende Korrektur ohne Strafstoß wird verständlich abgelehnt, ein anderer Fehler behält seinen Text', () => {
    expect(rejectionReasonKey('INVALID_PAYLOAD', { reason: 'SHOOTOUT_REQUIRED' })).toBe('outbox.rejection.SHOOTOUT_REQUIRED');
    expect(rejectionReasonKey('INVALID_PAYLOAD', { reason: 'INVALID_KIT' })).toBe('outbox.rejection.INVALID_PAYLOAD');
  });
});

/**
 * @EK-068 „Stimmt der Endstand, lässt sich allein das Ergebnis des Strafstoßschießens korrigieren“: Halbfinale 1 „FC Nord gegen
 * SG Mitte“ 1:1, 3:4 für SG Mitte, Finale mit SG Mitte als Heimseite nicht angepfiffen. @EK-032: auch eine fremde Änderung nur
 * am Strafstoßergebnis speichert nichts.
 */
describe('@EK-068 nur das Strafstoßergebnis korrigieren', () => {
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

  const spalten = (tournament: Tournament) => cacheColumns(stateOf(h, tournament, HF1), entryOf(tournament, HF1).ctx);
  const BERICHTIGT = { score_a: 1, score_b: 1, penalty_score_a: 4, penalty_score_b: 3, decided_by: 'penalty' };

  /** HF1 steht 1:1, 3:4 i. E. – direkt eingetragen oder am Feld geschossen. */
  async function dreiZuVier(amFeld = false, finale?: Match['matchStatus'], regel?: Regel) {
    const tournament = cup({ finale, regel });
    if (amFeld) { await spiele(h, tournament, [1, 1], [3, 4]); }
    const view = setup(h, tournament);
    if (!amFeld) {
      const eintrag = await view.enter(HF1, 1, 1);
      await view.answer('3:4');
      await eintrag.done;
      h.api.mockClear();
    }
    return { tournament, view };
  }

  it.each([['direkt eingetragen', false], ['am Feld geschossen', true]])('@EK-068 %s: 1:1 bleibt, 3:4 auf 4:3 → genau eine Korrektur, die Grund-Abfrage zeigt vorher und nachher', async (_art, amFeld) => {
    const { tournament, view } = await dreiZuVier(amFeld);
    const { done } = await view.enter(HF1, 1, 1);
    expect(view.prompt()).toMatchObject({ kind: 'shootout', korrektur: { vorbelegt: { home: 3, away: 4 }, endstandUnveraendert: true } });
    await view.answer('4:3');
    expect(view.prompt()).toMatchObject({ kind: 'reason', before: '1:1', beforeShootout: '3:4', after: '1:1', afterShootout: '4:3' });
    await view.answer('input_error');
    expect(await done).toBe(true);
    const { ctx } = entryOf(tournament, HF1);
    expect(gesendet(h).map((e) => e.type)).toEqual(['CORRECTION']);
    expect(gesendet(h)[0].payload).toMatchObject({ scores: { [ctx.teamAId]: 1, [ctx.teamBId]: 1 }, shootout: { [ctx.teamAId]: 4, [ctx.teamBId]: 3 }, reason: 'input_error' });
    expect(spalten(tournament)).toMatchObject(BERICHTIGT);
    if (amFeld) {
      expect(toShootoutKicks(stateOf(h, tournament, HF1)).every((kick) => kick.retracted)).toBe(true);
    }
  });

  it('@EK-068 wer weder Endstand noch Strafstoßergebnis ändert, sendet nichts', async () => {
    const { view } = await dreiZuVier();
    const { done } = await view.enter(HF1, 1, 1);
    await view.answer('3:4');
    expect(view.prompt()).toBeNull();
    expect(await done).toBe(false);
    expect(gesendet(h)).toEqual([]);
  });

  it('@EK-068 eine zweite reine Korrektur nach einem geleiteten Schießen gilt (3:4 → 4:3 → 5:3)', async () => {
    const { tournament, view } = await dreiZuVier(true);
    for (const neu of ['4:3', '5:3']) {
      const { done } = await view.enter(HF1, 1, 1);
      await view.answer(neu);
      await view.answer('input_error');
      expect(await done).toBe(true);
    }
    expect(spalten(tournament)).toMatchObject({ penalty_score_a: 5, penalty_score_b: 3 });
  });

  it('@EK-015 läuft das Finale schon, warnt die Grund-Abfrage; speichern bleibt möglich', async () => {
    const { tournament, view } = await dreiZuVier(false, 'running');
    const { done } = await view.enter(HF1, 1, 1);
    await view.answer('4:3');
    expect(view.prompt()).toMatchObject({ kind: 'reason', folgen: [expect.objectContaining({ neu: 'Heimteam', bisher: 'Auswärtsteam', status: 'running' })] });
    await view.answer('input_error');
    expect(await done).toBe(true);
    expect(spalten(tournament)).toMatchObject(BERICHTIGT);
  });

  /** Ein anderes Gerät ändert nur das Strafstoßergebnis (bzw. den Endstand); die Änderung liegt in der lokalen Kopie. */
  async function fremd(tournament: Tournament, view: ReturnType<typeof setup>, tore: [number, number], schuesse?: [number, number]) {
    const { matchId, ctx } = entryOf(tournament, HF1);
    await act(async () => {
      await view.commands.correct(matchId, ctx, 'leitung', { [ctx.teamAId]: tore[0], [ctx.teamBId]: tore[1] }, 'input_error', stateOf(h, tournament, HF1).lastScoreEventId,
        { knockout: true, ...(schuesse ? { shootout: { [ctx.teamAId]: schuesse[0], [ctx.teamBId]: schuesse[1] } } : {}) });
      await settle();
    });
    h.api.mockClear();
  }
  const NEUER_STAND = { a: 1, b: 1, penalty: { a: 4, b: 3 } };

  it.each([['Strafstoß-Abfrage', false], ['Grund-Abfrage', true]])('@EK-032 nur das Strafstoßergebnis ändert sich während der %s: nichts gesendet, „Jetzt: 1:1 (4:3 i. E.)“', async (_wann, beimGrund) => {
    const { tournament, view } = await dreiZuVier();
    const { done } = await view.enter(HF1, 1, 1);
    if (beimGrund) { await view.answer('5:3'); }
    await fremd(tournament, view, [1, 1], [4, 3]);
    await view.answer(beimGrund ? 'input_error' : '5:3');
    expect(await done).toBe(false);
    expect(view.onStale).toHaveBeenCalledWith({ message: expect.stringContaining('geändert. Jetzt: 1:1\u00a0(4:3\u00a0i.\u00a0E.)'), now: NEUER_STAND });
    expect(gesendet(h)).toEqual([]);
  });

  it('@EK-032 erst beim Senden abgewiesen (veraltete Grundlage): der neue Stand samt Strafstoßergebnis wird gemeldet', async () => {
    const { tournament, view } = await dreiZuVier();
    const { matchId, ctx } = entryOf(tournament, HF1);
     
    const original = MatchCommands.prototype.correct;
    vi.spyOn(MatchCommands.prototype, 'correct').mockImplementationOnce(async function (this: MatchCommands, ...args) {
      await original.call(this, matchId, ctx, 'leitung', { [ctx.teamAId]: 1, [ctx.teamBId]: 1 }, 'input_error', args[5], { knockout: true, shootout: { [ctx.teamAId]: 4, [ctx.teamBId]: 3 } });
      return original.apply(this, args);
    });
    const { done } = await view.enter(HF1, 1, 1);
    await view.answer('5:3');
    await view.answer('input_error');
    expect(await done).toBe(false);
    expect(view.onStale).toHaveBeenCalledWith({ message: expect.stringContaining('geändert. Jetzt: 1:1\u00a0(4:3\u00a0i.\u00a0E.)'), now: NEUER_STAND });
    expect(spalten(tournament)).toMatchObject({ penalty_score_a: 4, penalty_score_b: 3 });
  });

  describe('der Dialog im Cockpit', () => {
    async function cockpit(tournament: Tournament) {
      const liveMatches = new Map([[HF1, makeLiveMatch({ id: HF1, number: 11, status: 'FINISHED', homeScore: 1, awayScore: 1, penaltyScoreA: 3, penaltyScoreB: 4, homeTeam: { id: HEIM, name: 'Heimteam' }, awayTeam: { id: GAST, name: 'Auswärtsteam' } })]]);
      function Cockpit() {
        const korrektur = useCockpitKorrektur(tournament, liveMatches, true);
        return <><button type="button" onClick={() => { korrektur.onKorrigieren?.(HF1); }}>Korrigieren</button>{korrektur.dialoge}</>;
      }
      renderUi(<MatchEngineContext.Provider value={h.value}><Cockpit /></MatchEngineContext.Provider>);
      fireEvent.click(screen.getByRole('button', { name: 'Korrigieren' }));
    }
    const klick = async (testId: string) => { const taste = await screen.findByTestId(testId); await act(async () => { fireEvent.click(taste); await settle(); }); };
    const setze = (testId: string, value: string) => { fireEvent.change(screen.getByTestId(testId), { target: { value } }); };
    const dialogText = () => screen.getByTestId('cockpit-korrektur-dialog').textContent;
    const grund = async () => { setze('result-entry-reason', 'input_error'); await klick('result-entry-save'); };

    it('@EK-068 @EK-070 ein Dialog: 1:1 bleibt, 3:4 auf 4:3 → ohne zweite Abfrage zur Grund-Auswahl, genau eine Korrektur', async () => {
      const { tournament } = await dreiZuVier();
      await cockpit(tournament);
      expect(dialogText()).toContain('Heimteam 1:1\u00a0(3:4\u00a0i.\u00a0E.) Auswärtsteam');
      expect(screen.getByTestId('cockpit-korrektur-weiter')).toBeDisabled();
      setze('cockpit-korrektur-penalty-home', '4');
      setze('cockpit-korrektur-penalty-away', '3');
      await klick('cockpit-korrektur-weiter');
      expect(screen.queryByTestId('result-entry-shootout-dialog')).toBeNull();
      expect(screen.getByTestId('result-entry-reason-dialog').textContent).toContain('bisher 1:1 (3:4 i. E.) – neu 1:1 (4:3 i. E.)');
      await grund();
      expect(gesendet(h).map((e) => e.type)).toEqual(['CORRECTION']);
      const { ctx } = entryOf(tournament, HF1);
      expect(gesendet(h)[0].payload).toMatchObject({ shootout: { [ctx.teamAId]: 4, [ctx.teamBId]: 3 } });
      expect(spalten(tournament)).toMatchObject(BERICHTIGT);
    });

    it('@EK-070 1:1 auf 2:2 mit 5:3 im selben Dialog: genau eine Korrektur, keine zweite Abfrage', async () => {
      const { tournament } = await dreiZuVier();
      await cockpit(tournament);
      setze('cockpit-korrektur-home', '2');
      setze('cockpit-korrektur-away', '2');
      setze('cockpit-korrektur-penalty-home', '5');
      setze('cockpit-korrektur-penalty-away', '3');
      await klick('cockpit-korrektur-weiter');
      expect(screen.queryByTestId('result-entry-shootout-dialog')).toBeNull();
      await grund();
      expect(gesendet(h).map((e) => e.type)).toEqual(['CORRECTION']);
      expect(spalten(tournament)).toMatchObject({ score_a: 2, score_b: 2, penalty_score_a: 5, penalty_score_b: 3 });
    });

    it('@EK-032 fremdes 4:3, während der Dialog offen ist: nichts gesendet, neuer Stand neu vorbelegt; das zweite Speichern gelingt', async () => {
      const { tournament, view } = await dreiZuVier();
      await cockpit(tournament);
      await fremd(tournament, view, [1, 1], [4, 3]);
      setze('cockpit-korrektur-penalty-home', '6');
      await klick('cockpit-korrektur-weiter');
      expect(screen.getByTestId('cockpit-korrektur-stale').textContent).toContain('geändert. Jetzt: 1:1\u00a0(4:3\u00a0i.\u00a0E.)');
      expect(dialogText()).toContain('Heimteam 1:1\u00a0(4:3\u00a0i.\u00a0E.) Auswärtsteam');
      expect(screen.getByTestId('cockpit-korrektur-penalty-home')).toHaveValue('4');
      expect(screen.getByTestId('cockpit-korrektur-weiter')).toBeDisabled();
      expect(gesendet(h)).toEqual([]);
      setze('cockpit-korrektur-penalty-home', '5');
      await klick('cockpit-korrektur-weiter');
      await grund();
      expect(spalten(tournament)).toMatchObject({ penalty_score_a: 5, penalty_score_b: 3 });
    });

    it('@EK-032 fremde Korrektur auf 2:1 während Schritt 1: kein altes Strafstoßergebnis mehr, „Weiter“ bei 2:1 gesperrt', async () => {
      const { tournament, view } = await dreiZuVier();
      await cockpit(tournament);
      await fremd(tournament, view, [2, 1]);
      setze('cockpit-korrektur-penalty-home', '5');
      await klick('cockpit-korrektur-weiter');
      expect(dialogText()).toContain('Heimteam 2:1 Auswärtsteam');
      expect(screen.queryByTestId('cockpit-korrektur-penalty')).toBeNull();
      expect(dialogText()).not.toContain('i. E.');
      expect(screen.getByTestId('cockpit-korrektur-weiter')).toBeDisabled();
    });
  });
});
