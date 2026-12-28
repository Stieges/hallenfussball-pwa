/**
 * Fixrunde 1 zu @SL-147: die Wartezeit zählt nicht als Spielzeit. Beim Senden hängt der Ausgang dem gehaltenen „Spiel fortsetzen“ eine
 * Uhr-Korrektur auf den gezeigten Stand an. Echte Befehle, echter Ausgang, echte Rechenfunktion; nur der Server ist eine Attrappe.
 */
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MatchCommands } from '../MatchCommands';
import { viewOfCopy, type MatchEngineView } from '../MatchEngine';
import { matchCopyKey } from '../matchCopy';
import { undoTarget } from '../retractTargets';
import { serverRules, type EngineEvent, type MatchContext } from '../..';
import { elapsedAt } from '../../penalties';
import { acceptAll, makeHarness, networkError, resultOf, success, type Harness } from './outboxHarness';

const CTX: MatchContext = { matchId: 'spiel-11', teamAId: 'nord', teamBId: 'sued' };
const RULES = serverRules({ durationMinutes: null, phase: null, groupPhaseDuration: 6, finalRoundDuration: null, config: { gamePeriods: 1, halftimeBreak: 0 }, finalsConfig: null });
const T0 = Date.parse('2026-12-28T10:00:00.000Z');

function ereignis(id: string, type: EngineEvent['type'], sekunde: number, extra: Partial<EngineEvent> = {}): EngineEvent {
  return { id, type, at: T0 + sekunde * 1000, actor: 'helper', section: 1, clockMs: sekunde * 1000, teamId: null, targetId: null, payload: {}, ...extra };
}

let lauf = 0;
let jetzt = T0;

/** Abpfiff bei `abpfiffBei` Sekunden Spielzeit ist bestätigt; „Spiel fortsetzen“ wird 20 s danach getippt. */
async function aufbau(abpfiffBei = 180, abpfiffBestaetigt = true, verlauf?: EngineEvent[]) {
  const konto = `konto-korr-${(lauf += 1)}`;
  const h: Harness = makeHarness({ serverNow: () => jetzt, now: () => jetzt });
  const store = h.store;
  await store.create(konto, CTX.matchId, CTX, 'turnier');
  const vorher = verlauf ?? [
    ereignis('e-start', 'MATCH_START', 0, { payload: { rules: RULES }, clockMs: 0 }),
    ereignis('e-ende', 'MATCH_END', abpfiffBei),
  ];
  await store.addPendingBatch(konto, CTX.matchId, vorher);
  await store.resolveBatch(matchCopyKey(konto, CTX.matchId), {
    ackedIds: abpfiffBestaetigt ? vorher.map((e) => e.id) : ['e-start'], rejected: [], reviewIds: [],
  });
  let ansicht: MatchEngineView | null = null;
  const lies = async (): Promise<MatchEngineView> => {
    const kopie = await store.load(konto, CTX.matchId);
    if (!kopie) { throw new Error('Kopie fehlt'); }
    ansicht = viewOfCopy(kopie);
    return ansicht;
  };
  await lies();
  const commands = new MatchCommands({
    engine: { view: () => ansicht, serverNow: () => jetzt, notifyStoreChange: async () => { await lies(); } },
    store,
    sender: { kick: vi.fn(async () => undefined) },
    accountId: konto,
  });
  jetzt = T0 + (abpfiffBei + 20) * 1000;
  return {
    h, store, konto, lies,
    fortsetzen: (timing?: { clockMs: number; at: number }) => commands.reopen(CTX.matchId, CTX, 'helper', timing),
    /** Ein Sendeversuch des Ausgangs (wie nach „wieder online“ oder App-Neustart). */
    sende: async () => { await h.sender.start(konto); await h.settle(); },
    gesendet: () => h.api.mock.calls.map(([, events]) => events),
    uhr: async () => elapsedAt((await lies()).result.state.clock, jetzt),
  };
}

beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }); });
afterEach(() => { vi.useRealTimers(); });

describe('@SL-147 die Wartezeit zählt nicht als Spielzeit', () => {
  it('nach 60 s Warten läuft das Spiel mit dem gezeigten Stand weiter', async () => {
    const s = await aufbau(180);
    const reopenId = await s.fortsetzen();
    jetzt += 60_000;
    expect(await s.uhr()).toBe(180_000);
    await s.sende();
    const [stapel] = s.gesendet();
    expect(stapel.map((e) => e.type)).toEqual(['REOPEN', 'CLOCK_ADJUST']);
    expect(stapel[1]).toMatchObject({ clockMs: 180_000, at: jetzt, section: 1, payload: { reason: 'continueWait' } });
    expect(stapel[0].id).toBe(reopenId);
    const { log } = await s.lies();
    expect(log.map((e) => e.type)).toEqual(['MATCH_START', 'MATCH_END', 'REOPEN', 'CLOCK_ADJUST']);
    expect((await s.lies()).result.state.status).toBe('running');
    expect(await s.uhr()).toBe(180_000);
    jetzt += 5_000;
    expect(await s.uhr()).toBe(185_000);
  });

  it('Restzeit kleiner als die Wartezeit: kein vorzeitiges Ende, es bleiben 30 s', async () => {
    const s = await aufbau(330);
    await s.fortsetzen();
    jetzt += 60_000;
    await s.sende();
    expect(await s.uhr()).toBe(330_000);
  });

  it('mit Netz (unter 1 s) geht kein Zusatzeintrag mit', async () => {
    const s = await aufbau();
    await s.fortsetzen();
    jetzt += 400;
    await s.sende();
    expect(s.gesendet()[0].map((e) => e.type)).toEqual(['REOPEN']);
  });

  it('wartete das Gerät nicht (Abpfiff noch ungesendet), bleibt die Uhr wie sie ist', async () => {
    const s = await aufbau(180, false);
    await s.fortsetzen();
    jetzt += 60_000;
    await s.sende();
    expect(s.gesendet()[0].map((e) => e.type)).toEqual(['MATCH_END', 'REOPEN']);
  });

  it('die Wartenden-Zahl bleibt 1: die Korrektur wird nicht vorgemerkt', async () => {
    const s = await aufbau();
    await s.fortsetzen();
    jetzt += 60_000;
    s.h.api.mockRejectedValueOnce(networkError());
    await s.sende();
    expect((await s.store.load(s.konto, CTX.matchId))?.pending.map((e) => e.type)).toEqual(['REOPEN']);
  });

  it('nach Neustart der App (neuer Ausgang, gleiche Gerätekopie) geht die Korrektur mit', async () => {
    const s = await aufbau();
    await s.fortsetzen();
    jetzt += 60_000;
    const neu = makeHarness({ serverNow: () => jetzt, now: () => jetzt });
    await neu.sender.start(s.konto);
    await neu.settle();
    expect(neu.api.mock.calls[0][1].map((e) => e.type)).toEqual(['REOPEN', 'CLOCK_ADJUST']);
  });

  it('Antwort verloren: die Wiederholung trägt dieselbe ID, `duplicate` bucht beide', async () => {
    const s = await aufbau();
    await s.fortsetzen();
    jetzt += 60_000;
    s.h.api.mockRejectedValueOnce(networkError());
    await s.sende();
    jetzt += 30_000;
    s.h.api.mockImplementationOnce(async (_m, events) => success(events.map((e) => resultOf(e.id, 'duplicate'))));
    await s.sende();
    const [erst, zweit] = s.gesendet();
    expect(zweit[1].id).toBe(erst[1].id);
    expect(zweit[1].at).toBe(jetzt);
    expect((await s.lies()).log.map((e) => e.type)).toEqual(['MATCH_START', 'MATCH_END', 'REOPEN', 'CLOCK_ADJUST']);
  });

  it.each([
    ['abgelehnt', 'rejected' as const, 'DEPENDS_ON_REJECTED'],
    ['zur Klärung', 'review' as const, 'INVALID_TRANSITION'],
  ])('%s: die Korrektur wird nirgends gebucht, das Spiel bleibt beendet', async (_name, status, code) => {
    const s = await aufbau();
    await s.fortsetzen();
    jetzt += 60_000;
    s.h.api.mockImplementationOnce(async (_m, events) =>
      success([resultOf(events[0].id, status, 'AFTER_END'), resultOf(events[1].id, 'rejected', code)]));
    await s.sende();
    const kopie = await s.store.load(s.konto, CTX.matchId);
    const alle = [...(kopie?.pending ?? []), ...(kopie?.acked ?? []), ...(kopie?.review ?? []), ...(kopie?.rejected.map((r) => r.event) ?? [])];
    expect(alle.filter((e) => e.type === 'CLOCK_ADJUST')).toEqual([]);
    expect((await s.lies()).result.state.status).toBe('finished');
  });

  it('die Korrektur steht in der Klärung, wenn der Server sie dorthin legt: am Gerät bleibt nichts von ihr', async () => {
    const s = await aufbau();
    await s.fortsetzen();
    jetzt += 60_000;
    s.h.api.mockImplementationOnce(async (_m, events) => success(events.map((e) => resultOf(e.id, 'review', 'CONTROL_LOST'))));
    await s.sende();
    expect((await s.store.load(s.konto, CTX.matchId))?.review.map((e) => e.type)).toEqual(['REOPEN']);
  });

  /** @SL-074: 6:00-Spiel durch Ablauf beendet, „Spiel fortsetzen“ mit eingestellter Restzeit. */
  const mitRestzeit = async (restSekunden: number, warteMs: number) => {
    const s = await aufbau(360);
    await s.fortsetzen({ clockMs: 360_000 - restSekunden * 1000, at: jetzt });
    jetzt += warteMs;
    return s;
  };

  it.each([
    ['1:00', 60, 45_000, 300_000],
    ['0:40', 40, 60_000, 320_000],
  ])('@SL-074 Ende durch Ablauf, Restzeit %s: nach dem Warten bleibt sie erhalten und das Spiel läuft', async (_name, rest, warte, stand) => {
    const s = await mitRestzeit(rest, warte);
    await s.sende();
    expect(s.gesendet()[0].map((e) => [e.type, e.clockMs])).toEqual([['REOPEN', stand], ['CLOCK_ADJUST', stand]]);
    expect((await s.lies()).result.state.status).toBe('running');
    expect(await s.uhr()).toBe(stand);
    jetzt += 5_000;
    expect(await s.uhr()).toBe(stand + 5_000);
  });

  it('@SL-074 dasselbe nach Neustart der App: die Restzeit 0:40 gilt', async () => {
    const s = await mitRestzeit(40, 60_000);
    const neu = makeHarness({ serverNow: () => jetzt, now: () => jetzt });
    await neu.sender.start(s.konto);
    await neu.settle();
    expect(neu.api.mock.calls[0][1].map((e) => [e.type, e.clockMs])).toEqual([['REOPEN', 320_000], ['CLOCK_ADJUST', 320_000]]);
  });

  it('@SL-074 Verlängerung endet durch Ablauf, Restzeit 1:00: nach 45 s Warten bleibt 1:00', async () => {
    const rules = { ...RULES, knockout: true, tiebreak: 'overtime-then-shootout' as const, overtimeSeconds: 180 };
    const s = await aufbau(540, true, [
      ereignis('e-start', 'MATCH_START', 0, { payload: { rules }, clockMs: 0 }),
      ereignis('e-regulaer', 'MATCH_END', 360),
      ereignis('e-verlaengerung', 'SECTION_START', 420, { section: 2, clockMs: 360_000 }),
      ereignis('e-tor', 'GOAL', 480, { teamId: 'nord', section: 2, clockMs: 420_000 }),
      ereignis('e-ende', 'MATCH_END', 540, { section: 2 }),
    ]);
    expect((await s.lies()).result.state.status).toBe('finished');
    await s.fortsetzen({ clockMs: 480_000, at: jetzt });
    jetzt += 45_000;
    await s.sende();
    expect(s.gesendet()[0].map((e) => e.type)).toEqual(['REOPEN', 'CLOCK_ADJUST']);
    expect((await s.lies()).result.state.status).toBe('running');
    expect(await s.uhr()).toBe(480_000);
  });

  it('der Merker entsteht im selben Schreibschritt wie das Fortsetzen (Absturz dazwischen verliert nichts)', async () => {
    const s = await aufbau(360);
    await s.store.addPending(s.konto, CTX.matchId, ereignis('e-reopen', 'REOPEN', 380, { clockMs: 320_000 }));
    expect((await s.store.load(s.konto, CTX.matchId))?.fortsetzenMerker).toEqual({ eventId: 'e-reopen', clockMs: 320_000, section: 1 });
  });

  it('„Rückgängig“ überspringt die Korrektur (sonst käme die Wartezeit zurück)', async () => {
    const s = await aufbau();
    await s.fortsetzen();
    jetzt += 60_000;
    s.h.api.mockImplementation(async (_m, events) => acceptAll(events));
    await s.sende();
    const view = await s.lies();
    const ziel = undoTarget({ state: view.result.state, log: view.log, ctx: CTX, actor: 'helper', at: jetzt });
    expect(ziel.target?.kind).not.toBe('clockAdjust');
  });
});
