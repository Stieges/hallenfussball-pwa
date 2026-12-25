/**
 * @FU-146 – „Ein im Spielplan eingetragenes Ergebnis wartet nicht auf ein hängendes Netz“ (hf-8zdm,
 * `plattform/2026-09-24_fundament-gemeinsamer-stand.md`): Ollis Gerät ist im WLAN, der Server antwortet nicht.
 * Echter Weg wie in den übrigen Spielplan-Tests: `LocalMatchStore` + `MatchEngine` + `OutboxSender`, nur die
 * Server-Aufrufe sind Attrappen, die nie (oder erst auf Zuruf) antworten.
 * Schutz: @FU-082 (veralteter Stand), @FU-004 (sichtbar), @FU-112 (Spiel beenden braucht den Server), @W2A-022 (Nichtantritt).
 */
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import type { ReactNode } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';

vi.unmock('i18next');
vi.unmock('react-i18next');
vi.mock('../../../../hooks/useActorRole', () => ({ useActorRole: () => 'leitung' }));
const authors = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock('../../../../core/repositories/eventAuthorNamesRpc', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../../core/repositories/eventAuthorNamesRpc')>()),
  readEventAuthorNames: authors.read,
}));
const holder = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock('../../../../core/repositories/fieldControlStateRpc', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../../core/repositories/fieldControlStateRpc')>()),
  readForeignFieldHolder: holder.read,
}));

import { initRealDeI18n } from '../../../../test/realDeI18n';
import { MatchEngineContext } from '../../../match-engine/matchEngineContextInstance';
import { LocalMatchStore, viewOfCopy } from '../../../../core/match/client';
import { effectiveScoreFor, type EngineEvent } from '../../../../core/match';
import { RULES } from '../../../../core/match/client/__tests__/fixtures';
import { acceptAll, networkError } from '../../../../core/match/client/__tests__/outboxHarness';
import type { AppendResult } from '../../../../core/repositories/appendMatchEventsRpc';
import { createMockMatch } from '../../../../test/factories';
import { vs } from '../../../../test/matchSlotFixtures';
import {
  FC_NORD, NOW, SPIEL_7, SPIEL_9, SV_SUED, makeScheduleEngine, scheduleTournament, settle, type ScheduleEngine,
} from '../../../../test/scheduleEngineHarness';
import { useScheduleResultEntry } from '../useScheduleResultEntry';
import { useScheduleForfeit } from '../useScheduleForfeit';
import { useMatchSkip } from '../../../schedule-editor/hooks/useMatchSkip';

await initRealDeI18n();

/** „höchstens 2 Sekunden“ (@FU-146) */
const ZWEI_SEKUNDEN = 2000;
const SPIEL_8 = 'spiel-8';
const nie = <T,>(): Promise<T> => new Promise<T>(() => undefined);
type Nachlesen = Awaited<ReturnType<ScheduleEngine['fetchConfirmed']>>;

const anpfiff: EngineEvent = { id: 'start', type: 'MATCH_START', actor: 'helper', at: NOW - 120_000, section: 1, clockMs: 0, teamId: null, payload: { rules: RULES } };
const fremdErgebnis: EngineEvent = { id: 'fremd', type: 'RESULT_ENTRY', actor: 'leitung', at: NOW - 60_000, section: null, clockMs: null, teamId: null, payload: { scores: { [SV_SUED]: 2, [FC_NORD]: 1 } } };
const server = (event: EngineEvent): Nachlesen => ({ events: [{ ...event, seq: 1 }], newWatermark: 1 });

const extraSpiele = [createMockMatch({ id: SPIEL_8, matchNumber: 8, group: 'A', phase: 'groupStage', ...vs(FC_NORD, SV_SUED), matchStatus: 'scheduled' })];
const turnier = scheduleTournament({}, extraSpiele);

/** Nach höchstens `ms` erledigt? Sonst `'haengt'`. */
async function binnen<T>(done: Promise<T>, ms = ZWEI_SEKUNDEN): Promise<T | 'haengt'> {
  let ergebnis: T | 'haengt' = 'haengt';
  await act(async () => {
    ergebnis = await Promise.race([done, new Promise<'haengt'>((resolve) => setTimeout(() => resolve('haengt'), ms))]);
    await settle();
  });
  return ergebnis;
}

/** Senden hängt, bis der Test den Server „wieder antworten“ lässt. */
function sendenHaengt(h: ScheduleEngine) {
  const offen: (() => void)[] = [];
  h.api.mockImplementation((_matchId, events) => new Promise<AppendResult>((resolve) => { offen.push(() => resolve(acceptAll(events))); }));
  return async () => { await act(async () => { offen.splice(0).forEach((antworte) => antworte()); await settle(); }); };
}

function wrapperFor(h: ScheduleEngine) {
  return ({ children }: { children: ReactNode }) => <MatchEngineContext.Provider value={h.value}>{children}</MatchEngineContext.Provider>;
}

const kopie = async (h: ScheduleEngine, matchId: string) => new LocalMatchStore().load(h.value.accountId, matchId);
/** Gerätespeicher neu geöffnet (App geschlossen und wieder gestartet). */
async function nachNeustart(h: ScheduleEngine, matchId: string) {
  const copy = await kopie(h, matchId);
  if (!copy) { return null; }
  const state = viewOfCopy(copy).result.state;
  return { status: state.status, stand: `${effectiveScoreFor(state, SV_SUED)}:${effectiveScoreFor(state, FC_NORD)}` };
}
const wartend = async (h: ScheduleEngine, matchId: string) => (await kopie(h, matchId))?.pending.map((e) => e.type) ?? [];
const gesendet = (h: ScheduleEngine, matchId: string) => h.api.mock.calls.filter(([id]) => id === matchId).map(([, events]) => events.map((e) => e.type));

function renderEntry(h: ScheduleEngine) {
  const showWarning = vi.fn();
  const hook = renderHook(() => useScheduleResultEntry({ tournament: turnier, showWarning, lockFinishedResults: false }), { wrapper: wrapperFor(h) });
  const enter = (matchId: string, a: number, b: number) => {
    let done: Promise<boolean> = Promise.resolve(true);
    act(() => { done = hook.result.current.enterScore(matchId, a, b); });
    return done;
  };
  const prompt = () => hook.result.current.prompt;
  const answer = (value: string | null) => { act(() => { hook.result.current.answerPrompt(value); }); };
  const warnungen = () => showWarning.mock.calls.map((call) => String(call[0]));
  return { hook, enter, prompt, answer, showWarning, warnungen };
}

/** Wartet (höchstens `ms`) auf die Rückfrage; `false` = keine gekommen. */
async function rueckfrage(prompt: () => unknown, ms = ZWEI_SEKUNDEN): Promise<boolean> {
  const bis = Date.now() + ms;
  while (prompt() === null && Date.now() < bis) {
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 10)); });
  }
  return prompt() !== null;
}

describe('@FU-146 Eintragen wartet nicht auf ein hängendes Netz', () => {
  let h: ScheduleEngine;

  beforeEach(async () => {
    vi.stubGlobal('indexedDB', new IDBFactory());
    authors.read.mockReset();
    authors.read.mockResolvedValue(new Map());
    holder.read.mockReset();
    holder.read.mockResolvedValue(null);
    h = await makeScheduleEngine();
  });
  afterEach(() => {
    h.engine.stop();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('@FU-146 3:1 ist nach höchstens 2 Sekunden gespeichert, übersteht den Neustart und geht genau einmal an den Server', async () => {
    h.fetchConfirmed.mockImplementation(() => nie<Nachlesen>());
    const antwortetWieder = sendenHaengt(h);
    const view = renderEntry(h);

    expect(await binnen(view.enter(SPIEL_9, 3, 1))).toBe(true);
    expect(await nachNeustart(h, SPIEL_9)).toEqual({ status: 'finished', stand: '3:1' });
    expect(view.warnungen()).toEqual([]);

    await antwortetWieder();
    expect(gesendet(h, SPIEL_9)).toEqual([['RESULT_ENTRY']]);
    expect(await wartend(h, SPIEL_9)).toEqual([]);
  });

  it('@FU-146 zweimal „Ergebnis speichern“ während der Wartezeit: genau ein Eintrag', async () => {
    h.fetchConfirmed.mockImplementation(() => nie<Nachlesen>());
    sendenHaengt(h);
    const view = renderEntry(h);
    const erster = view.enter(SPIEL_9, 3, 1);
    const zweiter = view.enter(SPIEL_9, 3, 1);
    expect(await binnen(Promise.all([erster, zweiter]))).toEqual([true, false]);
    expect(await wartend(h, SPIEL_9)).toEqual(['RESULT_ENTRY']);
  });

  it('@FU-146 Gegenbeispiel: antwortet der Server schnell mit neuerem Stand 2:1, wird nichts gespeichert (@FU-082)', async () => {
    h.fetchConfirmed.mockResolvedValue(server(fremdErgebnis));
    const view = renderEntry(h);
    await binnen(view.enter(SPIEL_9, 3, 1));
    expect(view.warnungen()).toEqual(['Spiel 9 wurde inzwischen geändert (jetzt 2:1)']);
    expect(await wartend(h, SPIEL_9)).toEqual([]);
    expect(h.api).not.toHaveBeenCalled();
  });

  it.each([
    ['scheitert sofort', () => Promise.reject<Nachlesen>(networkError())],
    ['bleibt offen', () => nie<Nachlesen>()],
  ])('@FU-146 Gegenbeispiel: ohne Netz (Nachlesen %s) wird wie bisher gespeichert und wartet auf das Senden', async (_wie, lesen) => {
    vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(false);
    h.fetchConfirmed.mockImplementation(lesen);
    h.api.mockImplementation(() => Promise.reject(networkError()));
    const view = renderEntry(h);
    expect(await binnen(view.enter(SPIEL_9, 3, 1))).toBe(true);
    expect(view.warnungen()).toEqual([]);
    expect(await wartend(h, SPIEL_9)).toEqual(['RESULT_ENTRY']);
  });

  it.each([
    ['beendet mit 2:1', fremdErgebnis, 'MATCH_FINISHED', { status: 'finished', stand: '2:1' }],
    ['läuft noch', anpfiff, 'STALE_BASE', { status: 'running', stand: '0:0' }],
  ] as const)('@FU-146 die Antwort kommt erst nach der Grenze (Spiel %s): der Eintrag zählt nicht doppelt, überschreibt nichts und steht als „nicht übernommen“ da (@FU-082, @FU-004)', async (_lage, fremd, code, stand) => {
    let liefern: () => void = () => undefined;
    h.fetchConfirmed.mockImplementationOnce(() => new Promise<Nachlesen>((resolve) => { liefern = () => resolve(server(fremd)); }));
    let ablehnen: () => void = () => undefined;
    h.api.mockImplementation((_matchId, events) => new Promise<AppendResult>((resolve) => {
      ablehnen = () => resolve({ ...acceptAll(events), results: events.map((e) => ({ id: e.id, status: 'rejected' as const, code })) });
    }));
    const view = renderEntry(h);
    expect(await binnen(view.enter(SPIEL_9, 3, 1))).toBe(true);
    expect(await wartend(h, SPIEL_9)).toEqual(['RESULT_ENTRY']);

    await act(async () => { liefern(); await settle(); });
    // weder verloren noch doppelt, solange der Server noch nicht geurteilt hat
    expect(await wartend(h, SPIEL_9)).toEqual(['RESULT_ENTRY']);
    expect(await nachNeustart(h, SPIEL_9)).toEqual(stand);

    await act(async () => { ablehnen(); await settle(); });
    const copy = await kopie(h, SPIEL_9);
    expect(copy?.pending).toEqual([]);
    expect(copy?.rejected.map((r) => r.code)).toEqual([code]);
    expect(copy?.rejected).toHaveLength(1);
    expect(h.sender.getStatus().rejectedByMatch).toEqual({ [SPIEL_9]: 1 });
    expect(gesendet(h, SPIEL_9)).toEqual([['RESULT_ENTRY']]);
  });

  describe('@FU-146 Nichtantritt werten', () => {
    function renderForfeit() {
      const showWarning = vi.fn();
      const hook = renderHook(() => useScheduleForfeit({ tournament: turnier, showWarning, showSuccess: vi.fn() }), { wrapper: wrapperFor(h) });
      const mark = () => {
        let done: Promise<boolean> = Promise.resolve(true);
        act(() => { done = hook.result.current.markForfeit(SPIEL_9); });
        return done;
      };
      const prompt = () => hook.result.current.prompt;
      const answer = (value: string) => { act(() => { hook.result.current.answerPrompt(value); }); };
      return { mark, prompt, answer, showWarning };
    }

    it('@FU-146 Rückfrage und Speichern kommen trotz hängendem Server nach höchstens 2 Sekunden', async () => {
      h.fetchConfirmed.mockImplementation(() => nie<Nachlesen>());
      sendenHaengt(h);
      const view = renderForfeit();
      const done = view.mark();
      expect(await rueckfrage(view.prompt)).toBe(true);
      view.answer('A');
      expect(await binnen(done)).toBe(true);
      expect(await nachNeustart(h, SPIEL_9)).toMatchObject({ status: 'finished' });
      expect(await wartend(h, SPIEL_9)).toEqual(['RESULT_ENTRY']);
    });

    it('@FU-146 @W2A-023 „Team ist abgereist“: alle restlichen Spiele sind zusammen nach höchstens 2 Sekunden gespeichert', async () => {
      h.fetchConfirmed.mockImplementation(() => nie<Nachlesen>());
      sendenHaengt(h);
      const view = renderForfeit();
      const done = view.mark();
      expect(await rueckfrage(view.prompt)).toBe(true);
      view.answer('A:rest'); // SV Süd fehlt: Spiel 9 sowie die Spiele 7 und 8
      expect(await binnen(done)).toBe(true);
      for (const matchId of [SPIEL_9, SPIEL_7, SPIEL_8]) {
        expect(await wartend(h, matchId)).toEqual(['RESULT_ENTRY']);
      }
      expect(view.showWarning).not.toHaveBeenCalled();
    });
  });

  it('@FU-146 Spiel ausfallen lassen und wieder einplanen: trotz hängendem Server nach höchstens 2 Sekunden gespeichert', async () => {
    h.fetchConfirmed.mockImplementation(() => nie<Nachlesen>());
    const antwortetWieder = sendenHaengt(h);
    const hook = renderHook(() => useMatchSkip(turnier), { wrapper: wrapperFor(h) });
    expect(await binnen(hook.result.current.skip(SPIEL_9))).toBeNull();
    expect(await nachNeustart(h, SPIEL_9)).toMatchObject({ status: 'skipped' });
    expect(await binnen(hook.result.current.unskip(SPIEL_9))).toBeNull();
    expect(await nachNeustart(h, SPIEL_9)).toMatchObject({ status: 'scheduled' });
    await antwortetWieder();
    await antwortetWieder();
    expect(gesendet(h, SPIEL_9).flat()).toEqual(['SKIP', 'UNSKIP']);
  });

  describe('@FU-146 „Spiel beenden“ braucht den Server: nichts speichern, Hinweis statt endlosem Warten (@FU-112, @FU-117)', () => {
    /** Spiel 9 läuft, das Gerät kennt den Anpfiff schon. */
    async function spielLaeuft() {
      h.fetchConfirmed.mockResolvedValue({ events: [], newWatermark: 1 });
      h.fetchConfirmed.mockResolvedValueOnce(server(anpfiff));
      const view = renderEntry(h);
      const erst = view.enter(SPIEL_9, 3, 1);
      expect(await rueckfrage(view.prompt)).toBe(true);
      view.answer(null);
      expect(await binnen(erst)).toBe(false);
      return view;
    }
    const nichtsGespeichert = async () => {
      expect(await wartend(h, SPIEL_9)).toEqual([]);
      expect(h.api).not.toHaveBeenCalled();
      expect(await nachNeustart(h, SPIEL_9)).toMatchObject({ status: 'running' });
    };

    it('@FU-146 Server hängt schon beim Nachlesen: „Geht nur mit Netz“, keine Rückfrage, Taste danach wieder bedienbar', async () => {
      const view = await spielLaeuft();
      h.fetchConfirmed.mockImplementation(() => nie<Nachlesen>());
      for (let versuch = 1; versuch <= 2; versuch += 1) {
        expect(await binnen(view.enter(SPIEL_9, 3, 1))).toBe(false);
        expect(view.warnungen()).toEqual(Array(versuch).fill('Geht nur mit Netz'));
        expect(view.prompt()).toBeNull();
      }
      await nichtsGespeichert();
    });

    it('@FU-146 Server hängt erst nach dem Bestätigen: nach der Grenze „Geht nur mit Netz“, nichts gespeichert', async () => {
      const view = await spielLaeuft();
      const done = view.enter(SPIEL_9, 3, 1);
      expect(await rueckfrage(view.prompt)).toBe(true);
      h.fetchConfirmed.mockImplementation(() => nie<Nachlesen>());
      view.answer('yes');
      expect(await binnen(done)).toBe(false);
      expect(view.warnungen()).toEqual(['Geht nur mit Netz']);
      await nichtsGespeichert();
    });

    it('@FU-146 die Abfrage der Feldsteuerung hängt: Hinweis statt endlosem Warten', async () => {
      const view = await spielLaeuft();
      holder.read.mockImplementation(() => nie());
      expect(await binnen(view.enter(SPIEL_9, 3, 1))).toBe(false);
      expect(view.warnungen()).toEqual(['Geht nur mit Netz']);
      await nichtsGespeichert();
    });

    it('@FU-146 das Leeren des Ausgangs davor hängt: Hinweis nach der Grenze, das Ergebnis wird nicht vorgemerkt', async () => {
      const view = await spielLaeuft();
      sendenHaengt(h);
      await h.store.addPending(h.value.accountId, SPIEL_9, { id: '00000000-0000-4000-8000-0000000f0001', type: 'GOAL', actor: 'helper', at: NOW - 60_000, section: 1, clockMs: 30_000, teamId: SV_SUED, payload: {} });
      await h.engine.notifyStoreChange(SPIEL_9);
      const done = view.enter(SPIEL_9, 1, 0);
      expect(await rueckfrage(view.prompt)).toBe(true);
      view.answer('yes');
      expect(await binnen(done)).toBe(false);
      expect(view.warnungen()).toEqual(['Geht nur mit Netz']);
      expect(await wartend(h, SPIEL_9)).toEqual(['GOAL']);
    });
  });
});
