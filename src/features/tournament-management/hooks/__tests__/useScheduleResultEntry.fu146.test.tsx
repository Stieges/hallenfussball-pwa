/**
 * @FU-146 – „Ein im Spielplan eingetragenes Ergebnis wartet nicht auf ein hängendes Netz“ (hf-8zdm,
 * `plattform/2026-09-24_fundament-gemeinsamer-stand.md`): Ollis Gerät ist im WLAN, der Server antwortet nicht.
 * Echter Weg wie in den übrigen Spielplan-Tests: `LocalMatchStore` + `MatchEngine` + `OutboxSender`, nur die
 * Server-Aufrufe sind Attrappen, die nie (oder erst auf Zuruf) antworten.
 * @FU-152 „‚Spiel beenden‘ klappt auch in einem langsamen WLAN“: Antworten nach 3 s → beendet; „Geht nur mit Netz“ erst nach 8 s.
 * Schutz: @FU-082 (veralteter Stand), @FU-004 (sichtbar), @FU-112 (Spiel beenden braucht den Server), @W2A-022 (Nichtantritt).
 * Künstliche Uhr: nur `setTimeout`/`clearTimeout`/`Date` sind gefälscht, IndexedDB läuft über `setImmediate` echt weiter.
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
  FC_NORD, NOW, SPIEL_7, SPIEL_9, SV_SUED, makeScheduleEngine, scheduleTournament, type ScheduleEngine,
} from '../../../../test/scheduleEngineHarness';
import { useScheduleResultEntry } from '../useScheduleResultEntry';
import { useScheduleForfeit } from '../useScheduleForfeit';
import { useMatchSkip } from '../../../schedule-editor/hooks/useMatchSkip';
import { withCloudReadTimeout } from '../../../../core/repositories/cloudAdoption';

await initRealDeI18n();

/** „höchstens 2 Sekunden“ (@FU-146) */
const ZWEI_SEKUNDEN = 2000;
const SPIEL_8 = 'spiel-8';
const nie = <T,>(): Promise<T> => new Promise<T>(() => undefined);
type Nachlesen = Awaited<ReturnType<ScheduleEngine['fetchConfirmed']>>;
/** Wie `makeFetchConfirmed`: eine Anfrage ohne Antwort bricht an der Lese-Grenze (8 s) selbst ab. */
const ohneAntwort = (): Promise<Nachlesen> => withCloudReadTimeout(nie<Nachlesen>());

const anpfiff: EngineEvent = { id: 'start', type: 'MATCH_START', actor: 'helper', at: NOW - 120_000, section: 1, clockMs: 0, teamId: null, payload: { rules: RULES } };
const fremdErgebnis: EngineEvent = { id: 'fremd', type: 'RESULT_ENTRY', actor: 'leitung', at: NOW - 60_000, section: null, clockMs: null, teamId: null, payload: { scores: { [SV_SUED]: 2, [FC_NORD]: 1 } } };
const server = (event: EngineEvent): Nachlesen => ({ events: [{ ...event, seq: 1 }], newWatermark: 1 });

const extraSpiele = [createMockMatch({ id: SPIEL_8, matchNumber: 8, group: 'A', phase: 'groupStage', ...vs(FC_NORD, SV_SUED), matchStatus: 'scheduled' })];
const turnier = scheduleTournament({}, extraSpiele);

/** Lässt alles Angestoßene (IndexedDB, Zusagen) zu Ende laufen, ohne die Uhr zu stellen. */
async function ruhe(): Promise<void> {
  for (let runde = 0; runde < 40; runde += 1) {
    await new Promise<void>((resolve) => setImmediate(resolve));
    await vi.advanceTimersByTimeAsync(0);
  }
}

/** Stellt die Uhr um `ms` vor. */
async function vergehen(ms: number): Promise<void> {
  await act(async () => {
    await ruhe();
    for (let rest = ms; rest > 0; rest -= 100) {
      await vi.advanceTimersByTimeAsync(Math.min(100, rest));
      await ruhe();
    }
  });
}

/** Nach höchstens `ms` (Uhrzeit des Tests) erledigt? Sonst `'haengt'`. */
async function binnen<T>(done: Promise<T>, ms = ZWEI_SEKUNDEN): Promise<T | 'haengt'> {
  let ergebnis: T | 'haengt' = 'haengt';
  void done.then((wert) => { ergebnis = wert; });
  await vergehen(0);
  for (let vergangen = 0; ergebnis === 'haengt' && vergangen < ms; vergangen += 100) {
    await vergehen(100);
  }
  return ergebnis;
}

/** Antwort nach `ms`. */
const nach = <T,>(ms: number, wert: () => T): Promise<T> => new Promise<T>((resolve) => { setTimeout(() => resolve(wert()), ms); });

/** Senden hängt, bis der Test den Server „wieder antworten“ lässt. */
function sendenHaengt(h: ScheduleEngine) {
  const offen: (() => void)[] = [];
  h.api.mockImplementation((_matchId, events) => new Promise<AppendResult>((resolve) => { offen.push(() => resolve(acceptAll(events))); }));
  return async () => { await act(async () => { offen.splice(0).forEach((antworte) => antworte()); await ruhe(); }); };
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

function renderEntry(h: ScheduleEngine, tournament = turnier) {
  const showWarning = vi.fn();
  const hook = renderHook(() => useScheduleResultEntry({ tournament, showWarning, lockFinishedResults: false }), { wrapper: wrapperFor(h) });
  const enter = (matchId: string, a: number, b: number, known?: { a: number; b: number }) => {
    let done: Promise<boolean> = Promise.resolve(true);
    act(() => { done = hook.result.current.enterScore(matchId, a, b, known); });
    return done;
  };
  const prompt = () => hook.result.current.prompt;
  const answer = (value: string | null) => { act(() => { hook.result.current.answerPrompt(value); }); };
  const warnungen = () => showWarning.mock.calls.map((call) => String(call[0]));
  return { hook, enter, prompt, answer, showWarning, warnungen };
}

/** Wartet (höchstens `ms`) auf die Rückfrage; `false` = keine gekommen. */
async function rueckfrage(prompt: () => unknown, ms = ZWEI_SEKUNDEN): Promise<boolean> {
  await vergehen(0);
  for (let vergangen = 0; prompt() === null && vergangen < ms; vergangen += 100) {
    await vergehen(100);
  }
  return prompt() !== null;
}

describe('@FU-146 Eintragen wartet nicht auf ein hängendes Netz', () => {
  let h: ScheduleEngine;

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    vi.stubGlobal('indexedDB', new IDBFactory());
    authors.read.mockReset();
    authors.read.mockResolvedValue(new Map());
    holder.read.mockReset();
    holder.read.mockResolvedValue(null);
    h = await makeScheduleEngine();
  });
  afterEach(() => {
    h.engine.stop();
    vi.useRealTimers();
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

  describe('@EK-004 @FU-112 @FU-117 das Gerät kennt Spiel 7 nur als „geplant“, das Turnier schon mehr', () => {
    const beendet = scheduleTournament({ [SPIEL_7]: { matchStatus: 'finished', scoreA: 2, scoreB: 1 } });
    const laeuft = scheduleTournament({ [SPIEL_7]: { matchStatus: 'running' } });

    it.each([
      ['beendet 2:1', beendet, undefined],
      ['läuft', laeuft, undefined],
      ['Korrekturdialog mit 2:1', turnier, { a: 2, b: 1 }],
    ] as const)('@FU-146 Turnier sagt „%s“ und der Server antwortet nicht: nichts speichern, „Geht nur mit Netz“', async (_lage, tournament, known) => {
      h.fetchConfirmed.mockImplementation(() => nie<Nachlesen>());
      const view = renderEntry(h, tournament);
      expect(await binnen(view.enter(SPIEL_7, 2, 2, known))).toBe(false);
      expect(view.warnungen()).toEqual(['Geht nur mit Netz']);
      expect(view.prompt()).toBeNull();
      expect(await wartend(h, SPIEL_7)).toEqual([]);
      expect(h.api).not.toHaveBeenCalled();
    });

    it('@FU-146 Gegenbeispiel: ganz ohne Netz bleibt es beim Eintragen aus der Kopie', async () => {
      vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(false);
      h.fetchConfirmed.mockImplementation(() => nie<Nachlesen>());
      h.api.mockImplementation(() => Promise.reject(networkError()));
      const view = renderEntry(h, beendet);
      expect(await binnen(view.enter(SPIEL_7, 2, 2))).toBe(true);
      expect(view.warnungen()).toEqual([]);
      expect(await wartend(h, SPIEL_7)).toEqual(['RESULT_ENTRY']);
    });
  });

  it('@FU-082 der Name kommt auch nach 3 Sekunden noch in den Hinweis (wie auf main)', async () => {
    h.fetchConfirmed.mockResolvedValue(server(fremdErgebnis));
    authors.read.mockImplementation(() => nach(3000, () => new Map([['fremd', { name: 'Tom' }]])));
    const view = renderEntry(h);
    await binnen(view.enter(SPIEL_9, 3, 1), 8000);
    expect(view.warnungen()).toEqual(['Spiel 9 wurde inzwischen von Tom geändert (jetzt 2:1)']);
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

    await act(async () => { liefern(); await ruhe(); });
    // weder verloren noch doppelt, solange der Server noch nicht geurteilt hat
    expect(await wartend(h, SPIEL_9)).toEqual(['RESULT_ENTRY']);
    expect(await nachNeustart(h, SPIEL_9)).toEqual(stand);

    await act(async () => { ablehnen(); await ruhe(); });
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
      const revoke = () => {
        let done: Promise<boolean> = Promise.resolve(true);
        act(() => { done = hook.result.current.revokeForfeit(SPIEL_9); });
        return done;
      };
      return { mark, revoke, prompt, answer, showWarning };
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

    it('@W2A-026 Zurücknehmen läuft bei hängendem Netz nicht mit altem Stand weiter, erst mit der Antwort', async () => {
      h.api.mockImplementation(() => Promise.reject(networkError()));
      const view = renderForfeit();
      const done = view.mark();
      expect(await rueckfrage(view.prompt)).toBe(true);
      view.answer('A');
      expect(await binnen(done)).toBe(true);

      h.fetchConfirmed.mockImplementation(() => withCloudReadTimeout(nie<Nachlesen>()));
      void view.revoke();
      await vergehen(30_000);
      expect(view.prompt()).toBeNull();
      expect(await wartend(h, SPIEL_9)).toEqual(['RESULT_ENTRY']);

      h.fetchConfirmed.mockResolvedValue({ events: [], newWatermark: 0 });
      expect(await rueckfrage(view.prompt, 10_000)).toBe(true);
      expect(view.prompt()).toMatchObject({ kind: 'revoke' });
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

  describe('@FU-152 „Spiel beenden“ klappt auch in einem langsamen WLAN (@FU-112, @FU-117)', () => {
    const LANGSAM = 3000;
    const OHNE_NETZ = 'Geht nur mit Netz';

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
    const vorgemerktesTor = async () => {
      await h.store.addPending(h.value.accountId, SPIEL_9, { id: '00000000-0000-4000-8000-0000000f0001', type: 'GOAL', actor: 'helper', at: NOW - 60_000, section: 1, clockMs: 30_000, teamId: SV_SUED, payload: {} });
      await h.engine.notifyStoreChange(SPIEL_9);
    };

    it('@FU-152 jede Antwort braucht 3 Sekunden: Spiel 9 ist beendet mit 2:2, kein Netz-Hinweis', async () => {
      const view = await spielLaeuft();
      h.fetchConfirmed.mockImplementation((_matchId, watermark) => nach(LANGSAM, () => ({ events: [], newWatermark: watermark })));
      holder.read.mockImplementation(() => nach(LANGSAM, () => ({ field: 1, holderName: 'Tom', holderDeviceLabel: null })));
      h.api.mockImplementation((_matchId, events) => nach(LANGSAM, () => acceptAll(events)));
      const done = view.enter(SPIEL_9, 2, 2);
      expect(await rueckfrage(view.prompt, 8000)).toBe(true);
      expect(view.prompt()).toMatchObject({ kind: 'end', controlledBy: { holder: 'Tom' } }); // @FU-115
      view.answer('yes');
      expect(await binnen(done, 20_000)).toBe(true);
      expect(view.warnungen()).toEqual([]);
      expect(gesendet(h, SPIEL_9)).toEqual([['RESULT_ENTRY']]);
    });

    it('@FU-152 auch mit vorgemerktem Tor und 3 Sekunden je Antwort wird beendet', async () => {
      const view = await spielLaeuft();
      await vorgemerktesTor();
      h.fetchConfirmed.mockImplementation((_matchId, watermark) => nach(LANGSAM, () => ({ events: [], newWatermark: watermark })));
      h.api.mockImplementation((_matchId, events) => nach(LANGSAM, () => acceptAll(events)));
      const done = view.enter(SPIEL_9, 1, 0);
      expect(await rueckfrage(view.prompt, 8000)).toBe(true);
      view.answer('yes');
      expect(await binnen(done, 20_000)).toBe(true);
      expect(view.warnungen()).toEqual([]);
      expect(gesendet(h, SPIEL_9)).toEqual([['GOAL'], ['RESULT_ENTRY']]);
    });

    it('@FU-152 eigenes Tor im Ausgang, jede Antwort 5 Sekunden, der Sender stößt den Abgleich an: beendet, kein Netz-Hinweis', async () => {
      h.engine.stop();
      h = await makeScheduleEngine(undefined, { senderGleichtAb: true });
      const view = await spielLaeuft();
      await vorgemerktesTor();
      h.fetchConfirmed.mockImplementation((_matchId, watermark) => nach(5000, () => ({ events: [], newWatermark: watermark })));
      h.api.mockImplementation((_matchId, events) => nach(5000, () => acceptAll(events)));
      const done = view.enter(SPIEL_9, 1, 0);
      expect(await rueckfrage(view.prompt, 12_000)).toBe(true);
      view.answer('yes');
      expect(await binnen(done, 30_000)).toBe(true);
      expect(view.warnungen()).toEqual([]);
      expect(gesendet(h, SPIEL_9)).toEqual([['GOAL'], ['RESULT_ENTRY']]);
    });

    it('@FU-152 es gibt immer ein Ende: bricht die Anfrage selbst nie ab, kommt der Hinweis nach der weiten Obergrenze', async () => {
      const view = await spielLaeuft();
      h.fetchConfirmed.mockImplementation(() => nie<Nachlesen>());
      const done = view.enter(SPIEL_9, 3, 1);
      expect(await binnen(done, 40_000)).toBe(false);
      expect(view.warnungen()).toEqual([OHNE_NETZ]);
      await nichtsGespeichert();
    });

    it('@FU-152 Server antwortet beim Nachlesen nicht: „Geht nur mit Netz“ erst nach 8 Sekunden, keine Rückfrage, Taste wieder bedienbar', async () => {
      const view = await spielLaeuft();
      h.fetchConfirmed.mockImplementation(ohneAntwort);
      for (let versuch = 1; versuch <= 2; versuch += 1) {
        const done = view.enter(SPIEL_9, 3, 1);
        expect(await binnen(done, 7800)).toBe('haengt');
        expect(view.warnungen()).toHaveLength(versuch - 1);
        expect(await binnen(done, 400)).toBe(false);
        expect(view.warnungen()).toEqual(Array(versuch).fill(OHNE_NETZ));
        expect(view.prompt()).toBeNull();
      }
      await nichtsGespeichert();
    });

    it('@FU-152 Server antwortet erst nach dem Bestätigen nicht mehr: Hinweis nach 8 Sekunden, nichts gespeichert', async () => {
      const view = await spielLaeuft();
      const done = view.enter(SPIEL_9, 3, 1);
      expect(await rueckfrage(view.prompt)).toBe(true);
      h.fetchConfirmed.mockImplementation(ohneAntwort);
      view.answer('yes');
      expect(await binnen(done, 7800)).toBe('haengt');
      expect(await binnen(done, 400)).toBe(false);
      expect(view.warnungen()).toEqual([OHNE_NETZ]);
      await nichtsGespeichert();
    });

    it('@FU-152 das Leeren des Ausgangs davor hängt: Hinweis nach 8 Sekunden, das Ergebnis wird nicht vorgemerkt', async () => {
      const view = await spielLaeuft();
      sendenHaengt(h);
      await vorgemerktesTor();
      const done = view.enter(SPIEL_9, 1, 0);
      expect(await rueckfrage(view.prompt)).toBe(true);
      view.answer('yes');
      expect(await binnen(done, 7800)).toBe('haengt');
      expect(await binnen(done, 400)).toBe(false);
      expect(view.warnungen()).toEqual([OHNE_NETZ]);
      expect(await wartend(h, SPIEL_9)).toEqual(['GOAL']);
    });

    it('@FU-115 @FU-152 die Feldsteuerung bleibt ohne Antwort (Leser gibt nach 8 s auf): Rückfrage ohne den Hinweis', async () => {
      const view = await spielLaeuft();
      holder.read.mockImplementation(() => nach(8000, () => null));
      void view.enter(SPIEL_9, 3, 1);
      expect(await rueckfrage(view.prompt, 8500)).toBe(true);
      expect(view.prompt()).toMatchObject({ kind: 'end', controlledBy: null });
      expect(view.warnungen()).toEqual([]);
    });

    /** Senden bekommt keine Antwort (Abbruch nach 15 s); danach gleicht die App ab. */
    async function sendenOhneAntwort() {
      const view = await spielLaeuft();
      const done = view.enter(SPIEL_9, 3, 1);
      expect(await rueckfrage(view.prompt)).toBe(true);
      h.api.mockImplementation(() => nie<AppendResult>());
      return { view, done };
    }

    it('@FU-152 Senden ohne Antwort, Abgleich braucht 3 Sekunden und findet den Eintrag: beendet, keine Fehlermeldung', async () => {
      const { view, done } = await sendenOhneAntwort();
      h.fetchConfirmed.mockImplementation((_matchId, watermark) => {
        const gesendetes = h.api.mock.calls[0]?.[1][0] as EngineEvent | undefined;
        return gesendetes ? nach(LANGSAM, () => server(gesendetes)) : Promise.resolve({ events: [], newWatermark: watermark });
      });
      view.answer('yes');
      expect(await binnen(done, 25_000)).toBe(true);
      expect(view.warnungen()).toEqual([]);
    });

    it('@FU-152 Senden ohne Antwort und der Abgleich hängt: „Nicht gesendet“ erst nach weiteren 8 Sekunden, Taste wieder bedienbar', async () => {
      const { view, done } = await sendenOhneAntwort();
      h.fetchConfirmed.mockImplementation((_matchId, watermark) => (
        h.api.mock.calls.length > 0 ? ohneAntwort() : Promise.resolve({ events: [], newWatermark: watermark })
      ));
      view.answer('yes');
      expect(await binnen(done, 15_000 + 7800)).toBe('haengt');
      expect(await binnen(done, 600)).toBe(false);
      expect(view.warnungen()).toEqual(['Nicht gesendet – bitte erneut versuchen']);
    });
  });
});
