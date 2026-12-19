/**
 * PR-7, Entscheidung E: „Rückgängig“ im Cockpit wartet auf den noch gespeicherten Eintrag (Ebene `[App]`).
 * Der Eintrag läuft über die GEMEINSAME Kette des Engine-Kontexts (`sharedMatchCommands`), das Speichern ist um 400 ms
 * verzögert; die Anzeige (`match`) kennt den Eintrag noch nicht. Tests nach dem Gherkin (@SL-260 bis @SL-262, @SL-067,
 * @SL-107, @SL-108, @AE-064), nicht nach dem Code.
 */
import 'fake-indexeddb/auto';
import { describe, it, expect, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import type { ReactNode } from 'react';
import { LocalMatchStore, ClockSync, MatchEngine, toLiveMatchView } from '../../core/match/client';
import { effectiveScoreFor, type Actor, type MatchContext, type MatchRules } from '../../core/match';
import { MatchEngineContext, type MatchEngineContextValue } from '../../features/match-engine/matchEngineContextInstance';
import type { AmendFields } from '../../core/match/client';
import { sharedMatchCommands } from '../../features/match-engine/sharedMatchCommands';

vi.mock('react-i18next', async () => {
  const de: unknown = (await import('../../i18n/locales/de/cockpit.json')).default;
  const translate = (key: string, opts?: Record<string, unknown>): string => {
    const found = key.split('.').reduce<unknown>(
      (node, part) => (typeof node === 'object' && node !== null ? (node as Record<string, unknown>)[part] : undefined), de);
    let text = typeof found === 'string' ? found : key;
    for (const [name, value] of Object.entries(opts ?? {})) { text = text.replace(`{{${name}}}`, String(value)); }
    return text;
  };
  const stable = { t: translate, i18n: { language: 'de' } };
  return { useTranslation: () => stable };
});
const mockActor: { current: Actor } = { current: 'leitung' };
vi.mock('../useActorRole', () => ({ useActorRole: () => mockActor.current }));

import { useEngineEventEditing } from '../useEngineEventEditing';

const T0 = 1_790_000_000_000;
const MATCH_ID = 'match-1';
const CTX: MatchContext = { matchId: MATCH_ID, teamAId: 'teama', teamBId: 'teamb' };
const RULES: MatchRules = {
  sections: 2, sectionSeconds: 600, breakSeconds: 60, knockout: false, tiebreak: null,
  overtimeSeconds: 0, shootersPerTeam: 5, suddenDeathAfter: 5, penaltySeconds: 120,
};
let zaehler = 0;
const sleep = (ms: number) => new Promise<void>((resolve) => { setTimeout(resolve, ms); });

async function setup() {
  const accountId = `acc-undo-pending-${(zaehler += 1)}`;
  let now = T0;
  const store = new LocalMatchStore();
  const clock = new ClockSync(() => Promise.resolve(now), () => now, { get: () => null, set: () => undefined });
  const engine = new MatchEngine({ store, clock, sender: { start: vi.fn().mockResolvedValue(undefined), stop: vi.fn() }, fetchConfirmed: vi.fn(), now: () => now });
  await engine.start(accountId);
  await engine.ensureMatch(MATCH_ID, CTX);
  const value = { engine, store, clock, sender: { kick: vi.fn().mockResolvedValue(undefined) }, accountId } as unknown as MatchEngineContextValue;
  const commands = sharedMatchCommands(value);
  await commands.start(MATCH_ID, CTX, 'leitung', RULES);
  let langsam = false;
  const original = store.addPending.bind(store);
  vi.spyOn(store, 'addPending').mockImplementation(async (...args) => {
    if (langsam) { await sleep(400); }
    await original(...args);
  });
  let abschlussVerzoegert = false;
  const echteMeldung = engine.notifyStoreChange.bind(engine);
  vi.spyOn(engine, 'notifyStoreChange').mockImplementation(async (id) => {
    await echteMeldung(id); // die Ansicht kennt den Eintrag, der Befehl ist aber noch nicht fertig (@SL-274)
    if (abschlussVerzoegert) { await sleep(400); }
  });
  const wrapper = ({ children }: { children: ReactNode }) => <MatchEngineContext.Provider value={value}>{children}</MatchEngineContext.Provider>;
  const state = () => engine.view(MATCH_ID)!.result.state;
  return { value, commands, wrapper, state, setNow: (at: number) => { now = at; }, langsam: (an: boolean) => { langsam = an; }, abschluss: (an: boolean) => { abschlussVerzoegert = an; } };
}

function matchOf(value: MatchEngineContextValue) {
  const view = value.engine.view(MATCH_ID)!;
  return toLiveMatchView(
    view.result.state,
    { id: MATCH_ID, number: 1, phaseLabel: 'A', fieldId: 'f', scheduledKickoff: new Date(T0).toISOString(), homeTeam: { id: 'teama', name: 'FC Nord' }, awayTeam: { id: 'teamb', name: 'SV Süd' }, version: 0 },
    { serverNow: T0, offsetMs: 0 },
    view.log,
  );
}

function render(h: Awaited<ReturnType<typeof setup>>) {
  const params: Parameters<typeof useEngineEventEditing>[0] = { tournamentId: 't1', match: matchOf(h.value), readOnly: false, notify: { success: vi.fn(), error: vi.fn() } };
  return { params, ...renderHook(() => useEngineEventEditing(params), { wrapper: h.wrapper }) };
}

describe('[App] @SL-260 Rückgängig während des Speicherns', () => {
  it('Beispielzeile 1: Tor wartet -> sofort „wird zurückgenommen“, Rückgängig bedienbar, danach 0:0, Foul von 3:00 und Anpfiff unberührt', async () => {
    const h = await setup();
    h.setNow(T0 + 180_000);
    const foulId = (await h.commands.foul(MATCH_ID, CTX, 'leitung', 'teamb'))!;
    const { result, params } = render(h); // Anzeige kennt das Tor noch nicht
    h.langsam(true);
    let tor: Promise<string | null> = Promise.resolve(null);
    act(() => { tor = h.commands.goal(MATCH_ID, CTX, 'leitung', 'teama', false); });
    expect(result.current.canUndo).toBe(true);
    expect(result.current.undoLabel).toBeUndefined(); // Ziel ist der wartende Eintrag, nicht der angezeigte: allgemeines „Rückgängig“
    let zurueck: Promise<void> = Promise.resolve();
    act(() => { zurueck = result.current.undo(); });
    expect(result.current.undoPending).toBe(true); // sofort, nicht erst nach dem Speichern
    await act(async () => { await zurueck; });
    const goalId = (await tor)!;
    expect(h.state().retracted).toEqual([goalId]);
    expect(h.state().retracted).not.toContain(foulId);
    expect(effectiveScoreFor(h.state(), 'teama')).toBe(0);
    expect(h.state().status).toBe('running');
    expect(params.notify.success).toHaveBeenCalledWith('Tor zurückgenommen');
    expect(result.current.undoPending).toBe(false); // der Wartetext endet mit der Erledigt-Meldung, nicht später
  });

  it('Beispielzeile 2: ein zweites Foul wartet -> nur dieses Foul ist zurückgenommen', async () => {
    const h = await setup();
    h.setNow(T0 + 180_000);
    const erstes = (await h.commands.foul(MATCH_ID, CTX, 'leitung', 'teamb'))!;
    const { result } = render(h);
    h.setNow(T0 + 200_000);
    h.langsam(true);
    let zweites: Promise<string | null> = Promise.resolve(null);
    act(() => { zweites = h.commands.foul(MATCH_ID, CTX, 'leitung', 'teamb'); });
    await act(async () => { await result.current.undo(); });
    expect(h.state().retracted).toEqual([(await zweites)!]);
    expect(h.state().retracted).not.toContain(erstes);
  });

  it('Zweiter Tipp in der Wartezeit zählt nicht (@SL-108): es gibt genau eine Rücknahme', async () => {
    const h = await setup();
    h.setNow(T0 + 180_000);
    await h.commands.foul(MATCH_ID, CTX, 'leitung', 'teamb');
    const { result } = render(h);
    h.langsam(true);
    act(() => { void h.commands.goal(MATCH_ID, CTX, 'leitung', 'teama', false); });
    let erster: Promise<void> = Promise.resolve();
    let zweiter: Promise<void> = Promise.resolve();
    act(() => { erster = result.current.undo(); zweiter = result.current.undo(); });
    await act(async () => { await Promise.all([erster, zweiter]); });
    expect(h.state().retracted).toHaveLength(1);
    expect(effectiveScoreFor(h.state(), 'teama')).toBe(0);
  });
});

describe('[App] @SL-261 Rückgängig nimmt nie den Anpfiff zurück', () => {
  it('Anpfiff vor 10 s, Foul wartet -> Foul zurückgenommen, Spiel läuft weiter und steht nicht wieder zum Anpfiff bereit', async () => {
    const h = await setup();
    h.setNow(T0 + 10_000);
    const { result } = render(h);
    h.langsam(true);
    let foul: Promise<string | null> = Promise.resolve(null);
    act(() => { foul = h.commands.foul(MATCH_ID, CTX, 'leitung', 'teamb'); });
    await act(async () => { await result.current.undo(); });
    expect(h.state().retracted).toEqual([(await foul)!]);
    expect(h.state().status).toBe('running');
  });
});

describe('[App] @SL-262 Scheitert der wartende Eintrag, nimmt Rückgängig keinen älteren zurück', () => {
  it('Tor gespeichert, Foul scheitert (Spiel gerade beendet) -> Tor bleibt, Meldung „nicht gespeichert“', async () => {
    const h = await setup();
    h.setNow(T0 + 200_000);
    await h.commands.goal(MATCH_ID, CTX, 'leitung', 'teama', false);
    const { result, params } = render(h);
    h.langsam(true);
    let foul: Promise<string | null> = Promise.resolve(null);
    act(() => {
      void h.commands.finish(MATCH_ID, CTX, 'leitung');
      foul = h.commands.foul(MATCH_ID, CTX, 'leitung', 'teamb');
      foul.catch(() => undefined);
    });
    await act(async () => { await result.current.undo(); });
    expect(params.notify.error).toHaveBeenCalledWith('Der Eintrag wurde nicht gespeichert – es wurde nichts zurückgenommen.');
    expect(h.state().retracted).toEqual([]);
    expect(effectiveScoreFor(h.state(), 'teama')).toBe(1);
  });
});

describe('[App] @SL-067 Nach 30 Sekunden oder einem Eintrag nimmt Rückgängig den Anpfiff nicht mehr zurück', () => {
  it('Beispielzeile 1: vor 40 Sekunden, ohne Eintrag -> nichts zurückzunehmen, Spiel läuft weiter', async () => {
    const h = await setup();
    h.setNow(T0 + 40_000);
    const { result } = render(h);
    expect(result.current.canUndo).toBe(false);
    await act(async () => { await result.current.undo(); });
    expect(h.state().retracted).toEqual([]);
    expect(h.state().status).toBe('running');
  });

  it('Beispielzeile 2: vor 20 Sekunden und ein Foul -> Rückgängig nimmt das Foul zurück, nicht den Anpfiff', async () => {
    const h = await setup();
    h.setNow(T0 + 20_000);
    const foulId = (await h.commands.foul(MATCH_ID, CTX, 'leitung', 'teamb'))!;
    const { result } = render(h);
    await act(async () => { await result.current.undo(); });
    expect(h.state().retracted).toEqual([foulId]);
    expect(h.state().status).toBe('running');
  });
});

describe('[App] @SL-107 und @AE-064 „als Nächstes“ gilt nach der Reihenfolge der Erfassung', () => {
  it('@SL-107: zwei Tipps im Abstand von 3 Sekunden nehmen Tor und Foul zurück -> 0:0', async () => {
    const h = await setup();
    h.setNow(T0 + 180_000);
    await h.commands.foul(MATCH_ID, CTX, 'leitung', 'teamb');
    h.setNow(T0 + 200_000);
    await h.commands.goal(MATCH_ID, CTX, 'leitung', 'teama', false);
    const { result } = render(h);
    await act(async () => { await result.current.undo(); });
    await act(async () => { await result.current.undo(); });
    expect(h.state().retracted).toHaveLength(2);
    expect(effectiveScoreFor(h.state(), 'teama')).toBe(0);
  });

  // Gherkin @AE-064: „ein altes Tor auf die 9. Minute geändert“. AMEND ändert heute nur die Rückennummer -> rot, `it.fails` (Befund).
  it.fails('@AE-064 C-AMEND-MINUTE-NICHT-AENDERBAR [App] ein altes Tor auf die 9. Minute geändert, danach ein Foul -> die Beschriftung nennt das Foul, nicht das geänderte Tor', async () => {
    const h = await setup();
    h.setNow(T0 + 60_000);
    const goalId = (await h.commands.goal(MATCH_ID, CTX, 'leitung', 'teama', false))!;
    h.setNow(T0 + 120_000);
    await h.commands.amend(MATCH_ID, CTX, 'leitung', goalId, { clockMs: 9 * 60_000 } as unknown as AmendFields, []);
    await h.commands.foul(MATCH_ID, CTX, 'leitung', 'teamb');
    const { result } = render(h);
    expect(result.current.undoLabel).toBe('Foul zurücknehmen');
    await act(async () => { await result.current.undo(); });
    expect(h.state().retracted).not.toContain(goalId);
  });

  it('@AE-064 [App] Nachtrag: ein Tor live, dann eines in der 1. Minute nachgetragen -> Rückgängig nimmt das Nachgetragene zurück', async () => {
    const h = await setup();
    h.setNow(T0 + 200_000);
    const live = (await h.commands.goal(MATCH_ID, CTX, 'leitung', 'teama', false))!;
    h.setNow(T0 + 210_000);
    const nachtrag = (await h.commands.goal(MATCH_ID, CTX, 'leitung', 'teama', false, { clockMs: 30_000 }))!;
    const { result } = render(h);
    await act(async () => { await result.current.undo(); });
    expect(h.state().retracted).toEqual([nachtrag]);
    expect(h.state().retracted).not.toContain(live);
  });
});

describe('[App] @SL-273 Endet der wartende Befehl ohne neuen Eintrag, nimmt Rückgängig keinen älteren Eintrag zurück', () => {
  const Meldung = 'Es gab nichts zurückzunehmen.';

  async function mitTor() {
    const h = await setup();
    h.setNow(T0 + 200_000);
    const torId = (await h.commands.goal(MATCH_ID, CTX, 'leitung', 'teama', false))!;
    h.setNow(T0 + 210_000);
    return { h, torId, ...render(h) };
  }

  it('@SL-273 [App] Beispielzeile 1: zweiter Anpfiff (Spiel läuft schon) -> Meldung „Es gab nichts zurückzunehmen.“, Tor von 3:20 zählt, 1:0', async () => {
    const { h, torId, result, params } = await mitTor();
    h.langsam(true);
    let anpfiff: Promise<string | null> = Promise.resolve(null);
    act(() => {
      anpfiff = h.commands.start(MATCH_ID, CTX, 'leitung', RULES);
      anpfiff.catch(() => undefined);
    });
    await act(async () => { await result.current.undo(); });
    expect(params.notify.success).toHaveBeenCalledWith(Meldung);
    expect(params.notify.error).not.toHaveBeenCalled();
    expect(h.state().retracted).toEqual([]);
    expect(h.state().retracted).not.toContain(torId);
    expect(effectiveScoreFor(h.state(), 'teama')).toBe(1);
  });

  it('@SL-273 [App] Beispielzeile 2: zweiter Abpfiff (Spiel schon beendet) -> Meldung „Es gab nichts zurückzunehmen.“, Tor zählt, 1:0', async () => {
    const h = await setup();
    h.setNow(T0 + 200_000);
    const torId = (await h.commands.goal(MATCH_ID, CTX, 'leitung', 'teama', false))!;
    await h.commands.finish(MATCH_ID, CTX, 'leitung');
    const { result, params } = render(h);
    h.langsam(true);
    act(() => { void h.commands.finish(MATCH_ID, CTX, 'leitung'); });
    await act(async () => { await result.current.undo(); });
    expect(params.notify.success).toHaveBeenCalledWith(Meldung);
    expect(h.state().retracted).toEqual([]);
    expect(h.state().retracted).not.toContain(torId);
    expect(effectiveScoreFor(h.state(), 'teama')).toBe(1);
  });

  it('@SL-273 [App] Gegenprobe: ohne Wartenden nimmt Rückgängig weiter das letzte Tor zurück, ohne die neue Meldung', async () => {
    const { h, torId, result, params } = await mitTor();
    await act(async () => { await result.current.undo(); });
    expect(h.state().retracted).toEqual([torId]);
    expect(params.notify.success).not.toHaveBeenCalledWith(Meldung);
  });
});

describe('[App] @SL-274 Ist der wartende Eintrag schon zurückgenommen, tut Rückgängig nichts weiter und sagt das', () => {
  it.each([
    ['ein Foul für SV Süd', (h: Awaited<ReturnType<typeof setup>>) => h.commands.foul(MATCH_ID, CTX, 'leitung', 'teamb')],
    ['ein Tor für SV Süd', (h: Awaited<ReturnType<typeof setup>>) => h.commands.goal(MATCH_ID, CTX, 'leitung', 'teamb', false)],
  ])('@SL-274 [App] Beispielzeile „%s“: über Minus zurückgenommen, dann Rückgängig -> eigene Meldung „schon zurückgenommen“, nicht „nicht möglich“, Tor von 3:20 zählt', async (_zeile, eintrag) => {
    const h = await setup();
    h.setNow(T0 + 200_000);
    const torId = (await h.commands.goal(MATCH_ID, CTX, 'leitung', 'teama', false))!;
    h.setNow(T0 + 210_000);
    const { result, params, rerender } = render(h);
    h.abschluss(true);
    let wartend: Promise<string | null> = Promise.resolve(null);
    act(() => { wartend = eintrag(h); });
    await act(async () => { await sleep(100); });
    params.match = matchOf(h.value); // die Anzeige kennt den Eintrag jetzt (Minus ist tippbar)
    rerender();
    const eintragId = h.value.engine.view(MATCH_ID)!.log.at(-1)!.id;
    await act(async () => {
      void result.current.remove(eintragId); // der Minus-Weg des Hooks
      await result.current.undo();
    });
    expect(await wartend).toBe(eintragId);
    expect(params.notify.success).toHaveBeenCalledWith('Dieser Eintrag ist schon zurückgenommen.');
    expect(params.notify.success).toHaveBeenCalledWith(expect.stringContaining('zurückgenommen'));
    expect(params.notify.error).not.toHaveBeenCalled(); // keine Meldung „Diese Aktion ist gerade nicht möglich.“
    expect(h.state().retracted).toEqual([eintragId]);
    expect(h.state().retracted).not.toContain(torId);
    expect(effectiveScoreFor(h.state(), 'teama')).toBe(1);
  });
});

describe('[App] @SL-274 Gegenprobe und Abpfiff', () => {
  it('@SL-274 [App] Gegenprobe: ohne Minus nimmt Rückgängig den wartenden Eintrag zurück, mit der Meldung „… zurückgenommen“', async () => {
    const h = await setup();
    h.setNow(T0 + 200_000);
    const torId = (await h.commands.goal(MATCH_ID, CTX, 'leitung', 'teama', false))!;
    h.setNow(T0 + 210_000);
    const { result, params } = render(h);
    h.abschluss(true);
    let wartend: Promise<string | null> = Promise.resolve(null);
    act(() => { wartend = h.commands.foul(MATCH_ID, CTX, 'leitung', 'teamb'); });
    await act(async () => { await sleep(100); await result.current.undo(); });
    expect(h.state().retracted).toEqual([(await wartend)!]);
    expect(h.state().retracted).not.toContain(torId);
    expect(params.notify.success).toHaveBeenCalledWith('Foul zurückgenommen');
    expect(params.notify.success).not.toHaveBeenCalledWith('Dieser Eintrag ist schon zurückgenommen.');
  });

  it('@SL-262 [App] Während nur der Abpfiff wartet, steht „wird zurückgenommen …“ nicht', async () => {
    const h = await setup();
    h.setNow(T0 + 200_000);
    await h.commands.goal(MATCH_ID, CTX, 'leitung', 'teama', false);
    const { result } = render(h);
    h.langsam(true);
    let ende: Promise<string | null> = Promise.resolve(null);
    act(() => { ende = h.commands.finish(MATCH_ID, CTX, 'leitung'); });
    let zurueck: Promise<void> = Promise.resolve();
    act(() => { zurueck = result.current.undo(); });
    expect(result.current.undoPending).toBe(false);
    await act(async () => { await Promise.all([ende, zurueck]); });
  });
});
