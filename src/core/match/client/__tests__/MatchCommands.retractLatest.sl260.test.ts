/**
 * PR-7, Entscheidung E (Plan 2026-12-06 „Spiel fortsetzen und Rückgängig“, 3.6): „Rückgängig“ wartet in der Kette und nimmt
 * den ZULETZT EINGEREIHTEN Eintrag zurück -- nie einen älteren, nie den Anpfiff.
 * Ebene `[Engine]`: echte `MatchEngine` + `LocalMatchStore`, das Speichern ist um 400 ms verzögert (Nachstellung 05.12.2026).
 * Die Tests stehen nach dem Gherkin (docs/anforderungen/2026-10-02_spiel-leiten.md), nicht nach dem Code.
 */
import 'fake-indexeddb/auto';
import { describe, it, expect, vi } from 'vitest';
import { effectiveScoreFor } from '../../types';
import { LocalMatchStore } from '../LocalMatchStore';
import { ClockSync } from '../ClockSync';
import { MatchEngine } from '../MatchEngine';
import { MatchCommands, PendingEntryNotSavedError } from '../MatchCommands';
import type { AmendFields } from '../matchCommandTypes';
import { ctx, RULES } from './fixtures';

const T0 = 1_790_000_000_000;
const SPEICHERN_MS = 400;
let zaehler = 0;

async function setup() {
  const accountId = `acc-sl260-${(zaehler += 1)}`;
  let now = T0;
  const store = new LocalMatchStore();
  const clock = new ClockSync(() => Promise.resolve(now), () => now, { get: () => null, set: () => undefined });
  const engine = new MatchEngine({
    store, clock, sender: { start: vi.fn(async () => undefined), stop: vi.fn() }, fetchConfirmed: vi.fn(), now: () => now,
  });
  await engine.start(accountId);
  await engine.ensureMatch(ctx.matchId, ctx);
  const commands = new MatchCommands({ engine, store, sender: { kick: vi.fn(async () => undefined) }, accountId });
  let verzoegert = false;
  let nurSpiel: string | null = null;
  const original = store.addPending.bind(store);
  vi.spyOn(store, 'addPending').mockImplementation(async (...args) => {
    if (verzoegert && (nurSpiel === null || args[1] === nurSpiel)) { await new Promise((resolve) => setTimeout(resolve, SPEICHERN_MS)); }
    await original(...args);
  });
  const state = () => engine.view(ctx.matchId)!.result.state;
  const types = async () => (await store.load(accountId, ctx.matchId))!.pending.map((e) => e.type);
  return {
    commands, state, types, store, accountId, engine,
    setNow: (at: number) => { now = at; },
    langsamSpeichern: (an: boolean, spiel: string | null = null) => { verzoegert = an; nurSpiel = spiel; },
    start: () => commands.start(ctx.matchId, ctx, 'leitung', RULES),
    foul: () => commands.foul(ctx.matchId, ctx, 'helper', ctx.teamBId),
    tor: () => commands.goal(ctx.matchId, ctx, 'helper', ctx.teamAId, false),
    zuruecknehmen: () => commands.retractLatest(ctx.matchId, ctx, 'helper'),
  };
}

const retractedIds = (s: ReturnType<Awaited<ReturnType<typeof setup>>['state']>) => s.retracted;

describe('[Engine] @SL-260 Rückgängig während des Speicherns nimmt genau den zuletzt getippten Eintrag zurück', () => {
  it('Beispielzeile 1: ein Tor für FC Nord wartet, Rückgängig wartet auf das Speichern -> 0:0, Foul von 3:00 und Anpfiff unberührt', async () => {
    const h = await setup();
    await h.start();
    h.setNow(T0 + 180_000);
    const foulId = await h.foul(); // 3:00, gespeichert
    h.langsamSpeichern(true);
    const tor = h.tor(); // „wird gespeichert“ (400 ms)
    const zurueck = h.zuruecknehmen();
    expect(h.commands.hasWaitingEntry(ctx.matchId)).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(await h.types()).not.toContain('RETRACT'); // Rückgängig wartet auf den Eintrag
    const goalId = await tor;
    const done = await zurueck;
    expect(done?.targetId).toBe(goalId);
    expect(effectiveScoreFor(h.state(), ctx.teamAId)).toBe(0);
    expect(retractedIds(h.state())).toEqual([goalId]);
    expect(retractedIds(h.state())).not.toContain(foulId);
    expect(h.state().status).toBe('running');
    expect(h.commands.hasWaitingEntry(ctx.matchId)).toBe(false);
  });

  it('Beispielzeile 2: ein zweites Foul wartet -> nur dieses Foul ist zurückgenommen, das Foul von 3:00 zählt weiter', async () => {
    const h = await setup();
    await h.start();
    h.setNow(T0 + 180_000);
    const erstes = await h.foul();
    h.setNow(T0 + 200_000);
    h.langsamSpeichern(true);
    const zweites = h.foul();
    const zurueck = h.zuruecknehmen();
    const zweitesId = await zweites;
    await zurueck;
    expect(retractedIds(h.state())).toEqual([zweitesId]);
    expect(h.state().accepted[erstes!]).toBeDefined();
    expect(h.state().fouls.filter((f) => !h.state().retracted.includes(f.id)).map((f) => f.id)).toEqual([erstes]);
  });
});

describe('[Engine] @SL-261 Rückgängig während des Speicherns nimmt nie den Anpfiff zurück', () => {
  it('Anpfiff vor 10 s, noch nichts eingetragen, Foul wartet -> Foul zurückgenommen, Spiel läuft weiter, nicht wieder „geplant“', async () => {
    const h = await setup();
    await h.start();
    h.setNow(T0 + 10_000);
    h.langsamSpeichern(true);
    const foul = h.foul();
    const zurueck = h.zuruecknehmen();
    const foulId = await foul;
    await zurueck;
    expect(retractedIds(h.state())).toEqual([foulId]);
    expect(h.state().status).toBe('running');
    expect(h.state().status).not.toBe('scheduled');
  });
});

describe('[Engine] @SL-262 Scheitert der noch gespeicherte Eintrag, nimmt Rückgängig keinen älteren zurück', () => {
  it('Tor von 3:20 gespeichert, Foul scheitert (Spiel gerade beendet) -> Tor bleibt, 1:0, Fehler „nicht gespeichert“', async () => {
    const h = await setup();
    await h.start();
    h.setNow(T0 + 200_000);
    await h.tor();
    h.langsamSpeichern(true);
    const ende = h.commands.finish(ctx.matchId, ctx, 'leitung'); // das Spiel wird gerade beendet ...
    const foul = h.foul(); // ... das Foul kommt danach an und kann nicht gespeichert werden
    const zurueck = h.zuruecknehmen();
    await ende;
    await expect(foul).rejects.toThrow();
    await expect(zurueck).rejects.toBeInstanceOf(PendingEntryNotSavedError);
    expect(retractedIds(h.state())).toEqual([]);
    expect(effectiveScoreFor(h.state(), ctx.teamAId)).toBe(1);
    expect(await h.types()).not.toContain('RETRACT');
  });
});

describe('[Engine] @SL-067 Nach 30 Sekunden oder einem Eintrag nimmt Rückgängig den Anpfiff nicht mehr zurück', () => {
  it('Beispielzeile 1: vor 40 Sekunden, ohne Eintrag -> Rückgängig nimmt nichts zurück, Spiel läuft weiter', async () => {
    const h = await setup();
    await h.start();
    h.setNow(T0 + 40_000);
    expect(await h.zuruecknehmen()).toBeNull();
    expect(retractedIds(h.state())).toEqual([]);
    expect(h.state().status).toBe('running');
  });

  it('Beispielzeile 2: vor 20 Sekunden und ein Foul erfasst -> Rückgängig nimmt das Foul zurück, nicht den Anpfiff', async () => {
    const h = await setup();
    await h.start();
    h.setNow(T0 + 20_000);
    const foulId = await h.foul();
    const done = await h.zuruecknehmen();
    expect(done?.targetId).toBe(foulId);
    expect(retractedIds(h.state())).toEqual([foulId]);
    expect(h.state().status).toBe('running');
  });
});

describe('[Engine] @SL-107 / @AE-064 „als Nächstes“ gilt nach der Reihenfolge der Erfassung', () => {
  it('@SL-107: Foul bei 3:00, Tor bei 3:20, zweimal Rückgängig (3 s Abstand) -> 0:0, beide zurückgenommen', async () => {
    const h = await setup();
    await h.start();
    h.setNow(T0 + 180_000);
    const foulId = await h.foul();
    h.setNow(T0 + 200_000);
    const goalId = await h.tor();
    await h.zuruecknehmen();
    h.setNow(T0 + 203_000);
    await h.zuruecknehmen();
    expect(effectiveScoreFor(h.state(), ctx.teamAId)).toBe(0);
    expect(retractedIds(h.state())).toEqual([goalId, foulId]);
  });

  // Gherkin @AE-064: „ein altes Tor auf die 9. Minute geändert und danach ein Foul erfasst“. AMEND kann heute nur die Rückennummer ändern
  // (`AmendFields`), nicht die Minute -> der Test steht aus dem Gherkin, ist rot und als `it.fails` markiert (Befund, Bericht an die Hauptsitzung).
  it.fails('@AE-064 C-AMEND-MINUTE-NICHT-AENDERBAR [Engine] ein altes Tor wurde auf die 9. Minute geändert, danach ein Foul -> Rückgängig trifft das Foul, nicht das geänderte Tor', async () => {
    const h = await setup();
    await h.start();
    h.setNow(T0 + 60_000);
    const goalId = (await h.tor())!;
    h.setNow(T0 + 120_000);
    await h.commands.amend(ctx.matchId, ctx, 'helper', goalId, { clockMs: 9 * 60_000 } as unknown as AmendFields, []);
    const foulId = await h.foul();
    const done = await h.zuruecknehmen();
    expect(done?.targetId).toBe(foulId);
    expect(retractedIds(h.state())).not.toContain(goalId);
  });

  it('@AE-064 [Engine] Nachtrag: ein Tor live erfasst, dann eines in der 1. Minute nachgetragen -> Rückgängig nimmt das Nachgetragene zurück, das Live-Tor bleibt', async () => {
    const h = await setup();
    await h.start();
    h.setNow(T0 + 200_000);
    const live = (await h.tor())!;
    h.setNow(T0 + 210_000);
    const nachtrag = (await h.commands.goal(ctx.matchId, ctx, 'helper', ctx.teamAId, false, { clockMs: 30_000 }))!;
    const done = await h.zuruecknehmen();
    expect(done?.targetId).toBe(nachtrag);
    expect(retractedIds(h.state())).toEqual([nachtrag]);
    expect(retractedIds(h.state())).not.toContain(live);
  });
});

describe('[Engine] Plan 3.6 Ein Ergebnis-Eintrag der Turnierleitung hängt nie in der Cockpit-Kette', () => {
  it('Cockpit-Kette von Spiel A wartet (Tor, 400 ms); die Ergebnis-Eingabe der Leitung für Spiel B (eigene Instanz) wird sofort fertig und ist nie Ziel von Rückgängig', async () => {
    const h = await setup();
    const ctxB = { matchId: 'spiel-b', teamAId: 'teamC', teamBId: 'teamD' };
    await h.engine.ensureMatch(ctxB.matchId, ctxB);
    await h.start();
    h.setNow(T0 + 30_000);
    h.langsamSpeichern(true, ctx.matchId); // nur Spiel A speichert langsam
    const torA = h.tor();
    let torFertig = false;
    void torA.then(() => { torFertig = true; });
    const andere = new MatchCommands({ engine: h.engine, store: h.store, sender: { kick: vi.fn(async () => undefined) }, accountId: h.accountId });
    await andere.enterResult(ctxB.matchId, ctxB, 'leitung', { teamC: 2, teamD: 1 }, undefined, false);
    expect(torFertig).toBe(false); // B ist fertig, obwohl A noch speichert -> B hing nicht in der Kette von A
    const done = await h.zuruecknehmen();
    expect(done?.targetId).toBe(await torA);
    expect(h.state().retracted).toEqual([done!.targetId]);
  });
});
