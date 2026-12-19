/**
 * Verdrahtung des Änderungssignals im Browser (`erzeugeBrowserLaufzeit` über `<HallLautsprecherLaufzeit/>`): Beschreibung
 * „Wie der Lautsprecher das Ende kennt“ im Record `docs/anforderungen/2026-10-15_hallenton.md`. `subscribeDisplaySignal` ist ersetzt;
 * geprüft wird, dass der tönende Tab für sein Turnier zuhört, ein Signal eine Abfrage anstößt und das Ausschalten abmeldet.
 * Der Worker ist ein Doppel ohne Takt: jede Abfrage im Test stammt allein vom Signal.
 */
import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FalscherAudioKontext, tonDaten } from '../../../test/hallenton/falscherAudioKontext';
import { FalscherSupabase } from '../../../test/hallenton/falscherSupabase';
import { FalscherSpeicher } from '../../../test/hallenton/falschesGeraet';
import { erzeugeHallTonSpieler } from '../runtime/hallTonSpieler';
import { __setzeGeraetFuerTests, GERAET_SCHLUESSEL, geraetStand } from '../lautsprecherGeraet';

const sb = vi.hoisted((): { client: unknown } => ({ client: null }));
const signal = vi.hoisted(() => ({
  turnierIds: [] as string[],
  hoerer: new Set<() => void>(),
  abmeldungen: 0,
}));
const engineKontext = vi.hoisted(() => {
  const je: Record<string, unknown> = {};
  return (accountId: string) => {
    je[accountId] ??= {
      accountId,
      clock: { serverNow: () => Date.now(), sync: () => Promise.resolve(true) },
      engine: { view: () => null, subscribe: () => () => undefined },
    };
    return je[accountId];
  };
});

vi.mock('../../../lib/supabase', () => ({
  get supabase() { return sb.client; },
  isSupabaseConfigured: true,
}));
vi.mock('../../../core/realtime/displaySignal', () => ({
  subscribeDisplaySignal: (turnierId: string, beiSignal: () => void) => {
    signal.turnierIds.push(turnierId);
    signal.hoerer.add(beiSignal);
    return () => {
      signal.hoerer.delete(beiSignal);
      signal.abmeldungen += 1;
    };
  },
}));
vi.mock('../../../hooks/useWakeLock', () => ({
  useWakeLock: () => ({ status: 'idle', request: vi.fn(), release: vi.fn() }),
}));
const turnier = vi.hoisted((): { wert: unknown } => ({ wert: null }));
const repos = vi.hoisted(() => ({ tournamentRepository: { get: () => Promise.resolve(turnier.wert) } }));
vi.mock('../../../core/contexts/RepositoryContext', () => ({ useRepositories: () => repos }));
vi.mock('../lokalesTurnier', () => ({ ladeTurnierLokal: () => Promise.resolve(turnier.wert) }));
vi.mock('../../match-engine/useMatchEngineContext', () => ({
  useMatchEngineContextOptional: () => engineKontext('konto-olli'),
}));

import { HallLautsprecherLaufzeit } from '../HallLautsprecherLaufzeit';

const TID = '22222222-2222-4222-8222-222222222222';
let falsch: FalscherSupabase;

class FalscherWorker {
  onmessage: ((e: MessageEvent) => void) | null = null;
  onerror: (() => void) | null = null;
  onmessageerror: (() => void) | null = null;
  postMessage(): void { /* kein Takt im Test */ }
  terminate(): void { /* nichts */ }
}

const kontoPruefungen = (): number => falsch.rpcLog.filter((r) => r.fn === 'is_real_account').length;

async function fluss(): Promise<void> {
  for (let i = 0; i < 5; i += 1) {
    await act(async () => { await new Promise((r) => { setTimeout(r, 0); }); });
  }
}

beforeEach(() => {
  signal.turnierIds = [];
  signal.hoerer.clear();
  signal.abmeldungen = 0;
  turnier.wert = null;
  const speicher = new FalscherSpeicher();
  vi.mocked(localStorage.getItem).mockImplementation((k: string) => speicher.getItem(k));
  vi.mocked(localStorage.setItem).mockImplementation((k: string, w: string) => speicher.setItem(k, w));
  vi.mocked(localStorage.removeItem).mockImplementation((k: string) => speicher.removeItem(k));
  falsch = new FalscherSupabase();
  sb.client = falsch.client;
  const kontext = new FalscherAudioKontext();
  __setzeGeraetFuerTests({
    spieler: erzeugeHallTonSpieler({
      erzeugeKontext: () => kontext,
      ladeDaten: () => Promise.resolve(tonDaten(2)),
      speicher: localStorage,
    }),
  });
  vi.stubGlobal('Worker', FalscherWorker);
  localStorage.setItem(GERAET_SCHLUESSEL, JSON.stringify({ turnierId: TID, felder: [1], name: 'Rechner der Turnierleitung' }));
});

afterEach(() => {
  vi.unstubAllGlobals();
  __setzeGeraetFuerTests();
});

describe('Änderungssignal im Browser: Verdrahtung von `erzeugeBrowserLaufzeit`', () => {
  it('Beschreibung „Wie der Lautsprecher das Ende kennt“: ein Lautsprecher-Tab, der Ton noch nicht aktiviert hat, hört nicht zu', async () => {
    render(<HallLautsprecherLaufzeit />);
    await fluss();
    expect(signal.turnierIds).toEqual([]);
    expect(kontoPruefungen()).toBe(0);
  });

  it('Beschreibung „Wie der Lautsprecher das Ende kennt“: mit dem Beginnen hört der Tab genau einmal auf das Signal seines Turniers', async () => {
    render(<HallLautsprecherLaufzeit />);
    await act(async () => { await geraetStand().laufzeit?.tonAktivieren(); });
    expect(geraetStand().laufzeit?.getSnapshot().rolle).toBe('toent');
    expect(signal.turnierIds).toEqual([TID]);
    expect(signal.hoerer.size).toBe(1);
  });

  it('Beschreibung „Wie der Lautsprecher das Ende kennt“: ein Signal stößt sofort eine Abfrage an (ohne Takt; ohne Signal keine)', async () => {
    render(<HallLautsprecherLaufzeit />);
    await act(async () => { await geraetStand().laufzeit?.tonAktivieren(); });
    await fluss();
    expect(kontoPruefungen()).toBe(0);
    await act(async () => { for (const fn of [...signal.hoerer]) { fn(); } });
    await fluss();
    expect(kontoPruefungen()).toBe(1);
  });

  it('Beschreibung „Wie der Lautsprecher das Ende kennt“: beim Ausschalten wird abgemeldet, danach hört niemand mehr zu', async () => {
    const { unmount } = render(<HallLautsprecherLaufzeit />);
    await act(async () => { await geraetStand().laufzeit?.tonAktivieren(); });
    unmount();
    await fluss();
    expect(signal.abmeldungen).toBe(1);
    expect(signal.hoerer.size).toBe(0);
  });
});
