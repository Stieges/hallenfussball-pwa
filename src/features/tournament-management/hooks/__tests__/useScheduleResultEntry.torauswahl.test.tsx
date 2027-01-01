/**
 * @EK-011, @EK-072, @EK-032 am echten Weg der Turnierleitung (`useScheduleResultEntry.enterScore`, derselbe wie Schnelleingabe,
 * „Ergebnis korrigieren“ im Spielplan und im Cockpit): erst der Grund, dann die Torauswahl; ohne Wahl wird nichts gesendet; die
 * gesendete Korrektur trägt die Menge der entfallenen Tore (hf-9ld9). Spiel 9: SV Süd 2 (#9, #7), FC Nord 1, beendet.
 */
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import type { ReactNode } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';

vi.unmock('i18next');
vi.unmock('react-i18next');
const role = vi.hoisted(() => ({ actor: 'leitung' }));
vi.mock('../../../../hooks/useActorRole', () => ({ useActorRole: () => role.actor }));
const authors = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock('../../../../core/repositories/eventAuthorNamesRpc', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../../core/repositories/eventAuthorNamesRpc')>()),
  readEventAuthorNames: authors.read,
}));
// @FU-115: Stand der Feldsteuerung am Server (field_control_state), je Test gesetzt; Standard: niemand sonst steuert.
const holder = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock('../../../../core/repositories/fieldControlStateRpc', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../../core/repositories/fieldControlStateRpc')>()),
  readForeignFieldHolder: holder.read,
}));

import { initRealDeI18n } from '../../../../test/realDeI18n';
import { MatchEngineContext } from '../../../match-engine/matchEngineContextInstance';
import type { EngineEventWithSeq } from '../../../../core/match/client';
import { effectiveScoreFor, type EngineEvent, type MatchRules } from '../../../../core/match';
import { RULES } from '../../../../core/match/client/__tests__/fixtures';
import {
  FC_NORD, NOW, SPIEL_9, SV_SUED, makeScheduleEngine, scheduleTournament, settle, type ScheduleEngine,
} from '../../../../test/scheduleEngineHarness';
import { useScheduleResultEntry } from '../useScheduleResultEntry';
import { antwortDerAuswahl } from '../scheduleCorrectionTore';

await initRealDeI18n();

/** Tom pfeift auf seinem Gerät an; `vorMs` = wie lange das her ist (Uhr läuft seitdem). */
const anpfiff = (vorMs: number, rules: MatchRules = RULES): EngineEvent =>
  ({ id: 'start', type: 'MATCH_START', actor: 'helper', at: NOW - vorMs, section: 1, clockMs: 0, teamId: null, payload: { rules } });
const tor = (id: string, teamId: string, vorMs: number): EngineEvent =>
  ({ id, type: 'GOAL', actor: 'helper', at: NOW - vorMs, section: 1, clockMs: 1000, teamId, payload: {} });
const seq = (event: EngineEvent, n: number): EngineEventWithSeq => ({ ...event, seq: n });
/**
 * Der Server bestätigt, was gesendet wurde: der nächste Abgleich liefert die gesendeten Einträge (Seq ab 100). Nur Aufrufe,
 * die der Server beantwortet hat -- mit `auchVerloren` auch solche, deren Antwort verloren ging (N3: gespeichert, aber Netzfehler).
 */
function echoSent(h: ScheduleEngine, auchVerloren = false): void {
  let delivered = 0;
  let seqNo = 100;
  h.fetchConfirmed.mockImplementation(async (_matchId: string, watermark: number) => {
    const all = h.api.mock.calls
      .filter((_call, i) => auchVerloren || h.api.mock.settledResults[i]?.type === 'fulfilled')
      .flatMap(([, events]) => events);
    const fresh = all.slice(delivered);
    delivered = all.length;
    return { events: fresh.map((e): EngineEventWithSeq => ({ ...e, actor: 'leitung', seq: (seqNo += 1) })), newWatermark: fresh.length > 0 ? seqNo : watermark };
  });
}
const confirmed = (h: ScheduleEngine, events: EngineEvent[], from = 1) =>
  h.fetchConfirmed.mockResolvedValueOnce({ events: events.map((e, i) => seq(e, from + i)), newWatermark: from + events.length - 1 });

function render(h: ScheduleEngine) {
  const showWarning = vi.fn();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <MatchEngineContext.Provider value={h.value}>{children}</MatchEngineContext.Provider>
  );
  const tournament = scheduleTournament({ [SPIEL_9]: { field: 2 } });
  const hook = renderHook(() => useScheduleResultEntry({ tournament, showWarning, lockFinishedResults: false }), { wrapper });
  /** Startet die Eingabe (ohne auf sie zu warten); Rückfragen beantwortet der Test selbst. */
  /** `gesehen` = der Stand, den der Dialog beim Öffnen zeigte (so ruft ihn die Oberfläche auf). */
  const enter = (matchId: string, a: number, b: number, gesehen: { a: number; b: number }): Promise<boolean> => {
    let done: Promise<boolean> = Promise.resolve(true);
    act(() => { done = hook.result.current.enterScore(matchId, a, b, gesehen); });
    return done;
  };
  const answer = async (value: string | null) => {
    await act(async () => { hook.result.current.answerPrompt(value); await settle(); });
  };
  return { hook, enter, answer, showWarning };
}

const sent = (h: ScheduleEngine) => h.api.mock.calls.map(([, events]) => events);
const state = (h: ScheduleEngine, matchId: string) => h.engine.view(matchId)?.result.state;
const scoreOf = (h: ScheduleEngine, matchId: string, a: string, b: string) => {
  const s = state(h, matchId);
  return s ? `${effectiveScoreFor(s, a)}:${effectiveScoreFor(s, b)}` : '';
};
const outboxEmpty = async (h: ScheduleEngine, matchId: string) => ((await h.store.load(h.value.accountId, matchId))?.pending ?? []).length === 0;


const types = (h: ScheduleEngine) => sent(h).map((events) => events.map((e) => e.type));
const nr = (id: string, teamId: string, vorMs: number, playerNumber?: number): EngineEvent =>
  ({ ...tor(id, teamId, vorMs), payload: playerNumber === undefined ? {} : { playerNumber } });

describe('@EK-011 Torauswahl bei der Korrektur', () => {
  let h: ScheduleEngine;

  beforeEach(async () => {
    vi.stubGlobal('indexedDB', new IDBFactory());
    authors.read.mockReset();
    authors.read.mockResolvedValue(new Map());
    holder.read.mockReset();
    holder.read.mockResolvedValue(null);
    role.actor = 'leitung';
    h = await makeScheduleEngine();
    echoSent(h);
  });
  afterEach(() => {
    h.engine.stop();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  async function korrigiere(a: number, b: number) {
    confirmed(h, [anpfiff(900_000), nr('t9', SV_SUED, 800_000, 9), nr('t7', SV_SUED, 700_000, 7), nr('tn', FC_NORD, 600_000),
      { ...anpfiff(0), id: 'ende', type: 'MATCH_END', actor: 'leitung', at: NOW - 100_000, clockMs: 600_000, payload: {} }]);
    const view = render(h);
    const done = view.enter(SPIEL_9, a, b, { a: 2, b: 1 });
    await act(async () => { await settle(); });
    expect(view.hook.result.current.prompt?.kind).toBe('reason');
    return { ...view, done };
  }

  it('@EK-011 2:1 → 1:1: nach dem Grund fragt die App #9 oder #7; erst die Wahl wird gesendet, mit der Kennung im Eintrag', async () => {
    const { hook, answer, done } = await korrigiere(1, 1);
    await answer('input_error');
    const prompt = hook.result.current.prompt;
    expect(prompt).toMatchObject({ kind: 'goals', matchNumber: 9, before: '2:1', after: '1:1' });
    if (prompt?.kind !== 'goals') { throw new Error('keine Torauswahl'); }
    expect(prompt.wahl).toHaveLength(1);
    expect(prompt.wahl[0]).toMatchObject({ teamName: 'SV\u00A0Süd', art: 'entfaellt', anzahl: 1 });
    expect(prompt.wahl[0]?.kandidaten.map((tor) => tor.nummer)).toEqual([9, 7]);
    expect(h.api).not.toHaveBeenCalled();

    await answer(antwortDerAuswahl({ remove: ['t7'], restore: [] }));
    expect(await done).toBe(true);
    await settle();
    expect(types(h)).toEqual([['CORRECTION']]);
    expect(sent(h)[0]?.[0]?.payload).toMatchObject({ removedGoals: ['t7'], reason: 'input_error' });
  });

  it('@EK-011 Auswahl abgebrochen: nichts gesendet, das Ergebnis bleibt 2:1', async () => {
    const { answer, done } = await korrigiere(1, 1);
    await answer('input_error');
    await answer(null);
    expect(await done).toBe(false);
    expect(h.api).not.toHaveBeenCalled();
    expect(await outboxEmpty(h, SPIEL_9)).toBe(true);
    expect(scoreOf(h, SPIEL_9, SV_SUED, FC_NORD)).toBe('2:1');
  });

  it('@EK-072 „Spielabbruch“: keine Torauswahl, die Korrektur trägt keine entfallenen Tore', async () => {
    const { hook, answer, done } = await korrigiere(1, 1);
    await answer('other: Spielabbruch');
    expect(await done).toBe(true);
    await settle();
    expect(hook.result.current.prompt).toBeNull();
    expect(sent(h)[0]?.[0]?.payload).not.toHaveProperty('removedGoals');
  });

  it('@EK-011 Gegenbeispiel erhöhen (2:1 → 3:1): keine Auswahl, kein Feld `removedGoals`', async () => {
    const { answer, done } = await korrigiere(3, 1);
    await answer('input_error');
    expect(await done).toBe(true);
    await settle();
    expect(sent(h)[0]?.[0]?.payload).not.toHaveProperty('removedGoals');
  });

  it('@EK-032 während der Auswahl ändert sich das Spiel: die Wahl ist verworfen, nichts gesendet', async () => {
    const { answer, done, showWarning } = await korrigiere(1, 1);
    await answer('input_error');
    confirmed(h, [{ ...anpfiff(0), id: 'fremd', type: 'CORRECTION', actor: 'leitung', at: NOW,
      payload: { scores: { [SV_SUED]: 4, [FC_NORD]: 4 }, reason: 'input_error', basedOn: 'tn' } }], 6);
    await answer(antwortDerAuswahl({ remove: ['t7'], restore: [] }));
    expect(await done).toBe(false);
    expect(h.api).not.toHaveBeenCalled();
    expect(showWarning).toHaveBeenCalledTimes(1);
  });

  for (const stattdessen of [false, true]) {
    it(`@EK-074 zurück auf 2:1, „Stattdessen Tor ohne Nummer“ ${stattdessen ? 'gewählt: #7 bleibt entfallen' : 'nicht gewählt: #7 zählt wieder'}`, async () => {
      confirmed(h, [anpfiff(900_000), nr('t9', SV_SUED, 800_000, 9), nr('t7', SV_SUED, 700_000, 7), nr('tn', FC_NORD, 600_000),
        { ...anpfiff(0), id: 'ende', type: 'MATCH_END', actor: 'leitung', at: NOW - 100_000, clockMs: 600_000, payload: {} },
        { ...anpfiff(0), id: 'k1', type: 'CORRECTION', actor: 'leitung', at: NOW - 50_000, payload: { scores: { [SV_SUED]: 1, [FC_NORD]: 1 }, reason: 'input_error', basedOn: 'tn', removedGoals: ['t7'] } }]);
      const { hook, enter, answer } = render(h);
      const done = enter(SPIEL_9, 2, 1, { a: 1, b: 1 });
      await act(async () => { await settle(); });
      const prompt = hook.result.current.prompt;
      if (prompt?.kind !== 'reason') { throw new Error('keine Grundabfrage'); }
      expect(prompt.tore?.[0]?.zaehltWieder.map((tor) => tor.nummer)).toEqual([7]);
      if (stattdessen) { act(() => { prompt.onStattdessen?.([SV_SUED]); }); }
      await answer('input_error');
      expect(hook.result.current.prompt).toBeNull();
      expect(await done).toBe(true);
      await settle();
      const payload = sent(h)[0]?.[0]?.payload;
      if (stattdessen) {
        expect(payload).toMatchObject({ removedGoals: ['t7'] });
      } else {
        expect(payload).not.toHaveProperty('removedGoals');
      }
    });
  }
});
