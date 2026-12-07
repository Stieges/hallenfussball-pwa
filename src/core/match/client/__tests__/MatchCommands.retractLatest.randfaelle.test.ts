/**
 * @SL-273 / @SL-274 (Schärfung zu @SL-260, Befund C-RUECKGAENGIG-RANDFAELLE-KETTE): Randfälle von „Rückgängig wartet“.
 * Ebene `[Engine]`: echte `MatchEngine` + `LocalMatchStore`, das Speichern ist um 400 ms verzögert.
 * Tests nach dem Gherkin (docs/anforderungen/2026-10-02_spiel-leiten.md), nicht nach dem Code.
 */
import 'fake-indexeddb/auto';
import { describe, it, expect, vi } from 'vitest';
import { effectiveScoreFor } from '../../types';
import { LocalMatchStore } from '../LocalMatchStore';
import { ClockSync } from '../ClockSync';
import { MatchEngine } from '../MatchEngine';
import { MatchCommands, MatchCommandRejectedError, PendingEntryNotSavedError } from '../MatchCommands';
import { ctx, RULES } from './fixtures';

const T0 = 1_790_000_000_000;
let zaehler = 0;

async function setup() {
  const accountId = `acc-sl273-${(zaehler += 1)}`;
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
  const original = store.addPending.bind(store);
  let naechstesScheitert = false;
  vi.spyOn(store, 'addPending').mockImplementation(async (...args) => {
    if (verzoegert) { await new Promise((resolve) => setTimeout(resolve, 400)); }
    if (naechstesScheitert) { naechstesScheitert = false; throw new Error('Speichern fehlgeschlagen'); }
    await original(...args);
  });
  const state = () => engine.view(ctx.matchId)!.result.state;
  let abschlussVerzoegert = false;
  const echteMeldung = engine.notifyStoreChange.bind(engine);
  vi.spyOn(engine, 'notifyStoreChange').mockImplementation(async (id) => {
    await echteMeldung(id); // die Ansicht kennt den Eintrag jetzt ...
    if (abschlussVerzoegert) { await new Promise((resolve) => setTimeout(resolve, 400)); } // ... der Befehl ist aber noch nicht fertig
  });
  return {
    commands, state,
    scheitern: () => { naechstesScheitert = true; },
    abschlussVerzoegern: (an: boolean) => { abschlussVerzoegert = an; },
    letzterEintrag: () => engine.view(ctx.matchId)!.log.at(-1)?.id, setNow: (at: number) => { now = at; },
    langsam: (an: boolean) => { verzoegert = an; },
    start: () => commands.start(ctx.matchId, ctx, 'leitung', RULES),
    foul: () => commands.foul(ctx.matchId, ctx, 'helper', ctx.teamBId),
    tor: () => commands.goal(ctx.matchId, ctx, 'helper', ctx.teamAId, false),
    toreFuerA: () => effectiveScoreFor(state(), ctx.teamAId),
    zuruecknehmen: () => commands.retractLatest(ctx.matchId, ctx, 'helper'),
  };
}

/** Gegeben Spiel 11 läuft bei 1:0 durch ein gespeichertes Tor für FC Nord bei 3:20. */
async function spielMitTor() {
  const h = await setup();
  await h.start();
  h.setNow(T0 + 200_000);
  const torId = (await h.tor())!;
  h.setNow(T0 + 210_000);
  return { h, torId };
}

describe('[Engine] @SL-273 Endet der wartende Befehl ohne neuen Eintrag, nimmt Rückgängig keinen älteren Eintrag zurück', () => {
  it('@SL-273 [Engine] Beispielzeile 1: ein zweiter Anpfiff (Spiel läuft schon) endet ohne Eintrag -> nichts zurückgenommen, Tor von 3:20 zählt, 1:0', async () => {
    const { h, torId } = await spielMitTor();
    h.langsam(true);
    const zweiterAnpfiff = h.start();
    const abgelehnt = expect(zweiterAnpfiff).rejects.toBeInstanceOf(MatchCommandRejectedError); // der Anpfiff wird nicht gespeichert
    const zurueck = h.zuruecknehmen();
    expect(h.commands.hasWaitingEntry(ctx.matchId)).toBe(true); // der Anpfiff wartet in der Kette
    await abgelehnt;
    const done = await zurueck;
    expect(done).toEqual({ reason: 'noEntry' });
    expect(h.state().retracted).toEqual([]);
    expect(h.state().retracted).not.toContain(torId);
    expect(h.toreFuerA()).toBe(1);
  });

  it('@SL-273 [Engine] Beispielzeile 2: ein zweiter Abpfiff (Spiel schon beendet) endet ohne Eintrag -> nichts zurückgenommen, Tor zählt, 1:0', async () => {
    const { h, torId } = await spielMitTor();
    await h.commands.finish(ctx.matchId, ctx, 'leitung');
    h.langsam(true);
    const zweiterAbpfiff = h.commands.finish(ctx.matchId, ctx, 'leitung');
    const zurueck = h.zuruecknehmen();
    expect(await zweiterAbpfiff).toBeNull();
    const done = await zurueck;
    expect(done).toEqual({ reason: 'noEntry' });
    expect(h.state().retracted).toEqual([]);
    expect(h.state().retracted).not.toContain(torId);
    expect(h.toreFuerA()).toBe(1);
  });

  it('@SL-273 [Engine] Gegenprobe: ohne wartenden Befehl nimmt Rückgängig weiter das letzte Tor zurück', async () => {
    const { h, torId } = await spielMitTor();
    const done = await h.zuruecknehmen();
    expect(done?.targetId).toBe(torId);
    expect(h.toreFuerA()).toBe(0);
  });
});

describe('[Engine] @SL-274 Ist der wartende Eintrag schon zurückgenommen, tut Rückgängig nichts weiter', () => {
  // „Wird gespeichert“ = der Eintrag steht schon in der Ansicht (Minus ist tippbar), das Abschließen der Kette dauert noch (400 ms).
  it.each([
    ['ein Foul für SV Süd', (h: Awaited<ReturnType<typeof setup>>) => h.foul()],
    ['ein Tor für SV Süd', (h: Awaited<ReturnType<typeof setup>>) => h.commands.goal(ctx.matchId, ctx, 'helper', ctx.teamBId, false)],
  ])('@SL-274 [Engine] Beispielzeile „%s“: über Minus zurückgenommen, dann Rückgängig -> nichts weiter zurückgenommen, Tor von 3:20 zählt, Grund „schon zurückgenommen“', async (_zeile, eintrag) => {
    const { h, torId } = await spielMitTor();
    h.abschlussVerzoegern(true);
    const wartend = eintrag(h);
    await new Promise((resolve) => setTimeout(resolve, 100));
    const eintragId = h.letzterEintrag()!;
    expect(h.commands.hasWaitingEntry(ctx.matchId)).toBe(true);
    const minus = h.commands.retract(ctx.matchId, ctx, 'helper', eintragId);
    const zurueck = h.zuruecknehmen();
    expect(await wartend).toBe(eintragId);
    await minus;
    const done = await zurueck;
    expect(done).toEqual({ reason: 'alreadyRetracted' });
    expect(h.state().retracted).toEqual([eintragId]);
    expect(h.state().retracted).not.toContain(torId);
    expect(h.toreFuerA()).toBe(1);
  });

  it('@SL-274 [Engine] Gegenprobe: zweimal Rückgängig nacheinander ohne Wartenden nimmt erst den Eintrag, dann das Tor zurück', async () => {
    const { h, torId } = await spielMitTor();
    const foulId = (await h.foul())!;
    expect((await h.zuruecknehmen())?.targetId).toBe(foulId);
    h.setNow(T0 + 215_000);
    expect((await h.zuruecknehmen())?.targetId).toBe(torId);
  });
});

describe('[Engine] @SL-262 Ein wartender Abpfiff verdrängt den wartenden Eintrag nicht', () => {
  it('@SL-262 [Engine] Foul wartet und scheitert, danach der Abpfiff -> Rückgängig meldet „nicht gespeichert“, das Tor von 3:20 zählt weiter', async () => {
    const { h, torId } = await spielMitTor();
    h.langsam(true);
    h.scheitern();
    const foul = h.foul();
    const abgelehnt = expect(foul).rejects.toThrow();
    const ende = h.commands.finish(ctx.matchId, ctx, 'leitung');
    const zurueck = expect(h.zuruecknehmen()).rejects.toBeInstanceOf(PendingEntryNotSavedError);
    await abgelehnt;
    await ende;
    await zurueck;
    expect(h.state().retracted).toEqual([]);
    expect(h.state().retracted).not.toContain(torId);
    expect(h.toreFuerA()).toBe(1);
  });

  it('@SL-262 [Engine] Gegenprobe: ein Tor wartet und wird gespeichert, danach der Abpfiff -> Ziel bleibt dieses Tor (nicht der Abpfiff, nie das ältere Tor); nach dem Abpfiff ist es nicht mehr zurücknehmbar, nichts wird zurückgenommen', async () => {
    const { h, torId } = await spielMitTor();
    h.langsam(true);
    const zweitesTor = h.tor();
    const ende = h.commands.finish(ctx.matchId, ctx, 'leitung');
    const zurueck = expect(h.commands.retractLatest(ctx.matchId, ctx, 'leitung')).rejects.toBeInstanceOf(MatchCommandRejectedError);
    const zweitesId = (await zweitesTor)!;
    await ende;
    await zurueck;
    expect(zweitesId).not.toBe(torId);
    expect(h.state().retracted).toEqual([]); // das ältere Tor von 3:20 bleibt unberührt
    expect(h.toreFuerA()).toBe(2);
  });
});
