/**
 * hf-l4sb (@FU-037, @FU-038, C-STEUER-EPOCHE-UNBEKANNT-NACH-ANPFIFF): Das Gerät kennt seine Steuer-Epoche sofort nach dem
 * Anpfiff und auch nach dem Neuladen ohne Netz, damit seine Einträge nach einer Übernahme gezählt werden oder in die
 * Klärungsliste kommen. Echter Weg: `useCockpitFieldControl`, `MatchCommands`, `OutboxSender` (fake-indexeddb). Der Server
 * ist ein Abbild: Anspruch bei freiem Feld, Antwort mit `control`; ein fremder Halter → NOT_CONTROLLER (Gegenstück
 * @FU-030). Werte aus dem Gherkin: Tom steuert Feld 1, Olli übernimmt.
 */
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useEffect } from 'react';
import { act, render, waitFor } from '@testing-library/react';

vi.unmock('i18next');
vi.unmock('react-i18next');
vi.mock('../../../../core/device/deviceId', () => ({ getDeviceId: () => 'tom-handy' }));

const server = vi.hoisted(() => ({
  feld: { epoch: 0, halter: null as string | null },
  online: true,
  /** `field_control_state` antwortet nie (Netz weg, bevor das Lesen ankommt). */
  standAntwortet: true,
  rpc: vi.fn(),
}));
vi.mock('../../../../lib/supabase', () => ({ isSupabaseConfigured: true, supabase: { rpc: server.rpc } }));

import { initRealDeI18n } from '../../../../test/realDeI18n';
import { MatchEngineContext } from '../../../match-engine/matchEngineContextInstance';
import { MatchCommands } from '../../../../core/match/client';
import { RULES } from '../../../../core/match/client/__tests__/fixtures';
import { networkError, resultOf, success } from '../../../../core/match/client/__tests__/outboxHarness';
import type { AppendableEvent, AppendOptions, AppendResult } from '../../../../core/repositories/appendMatchEventsRpc';
import { controlEpochFor, reloadControlEpochsForTests, resetControlEpochsForTests } from '../../../../core/fieldControl/controlEpochs';
import { buildValidMatches } from '../../../../hooks/engineMatchModel';
import type { LiveMatch } from '../../../../components/live-cockpit/types';
import { SPIEL_9, makeScheduleEngine, scheduleTournament, settle, type ScheduleEngine } from '../../../../test/scheduleEngineHarness';
import { useCockpitFieldControl, type CockpitFieldControl } from '../useCockpitFieldControl';

await initRealDeI18n();

function info(fragt: string) {
  const f = server.feld;
  return {
    field: 1, epoch: f.epoch, holderName: f.halter === null ? null : 'Tom', holderRole: f.halter === null ? null : 'helper',
    holderDeviceLabel: f.halter === null ? null : 'phone', isMine: f.halter === fragt, claimedAt: f.halter === null ? null : 1,
  };
}

function append(_matchId: string, events: readonly AppendableEvent[], options: AppendOptions): Promise<AppendResult> {
  if (!server.online) {
    return Promise.reject(networkError());
  }
  const geraet = options.deviceId ?? '';
  const results = events.map((event) => {
    if (server.feld.halter === null) {
      server.feld = { epoch: server.feld.epoch + 1, halter: geraet };
    }
    return server.feld.halter === geraet
      ? resultOf(event.id, 'accepted')
      : resultOf(event.id, 'rejected', 'NOT_CONTROLLER', { reason: 'OTHER_DEVICE' });
  });
  return Promise.resolve({ ...success(results), control: info(geraet) } as AppendResult);
}

const tournament = scheduleTournament();
const entry = (() => {
  const found = buildValidMatches(tournament).find((candidate) => candidate.externalId === SPIEL_9);
  if (!found) { throw new Error('Spiel 9 fehlt'); }
  return found;
})();

let steuer: CockpitFieldControl | null = null;

function Cockpit() {
  const stand = useCockpitFieldControl({
    tournamentId: tournament.id, feld: 1, feldName: 'Feld 1', canPlay: true, istLeitung: false, feldLaeuft: true,
    currentMatch: { id: entry.matchId, status: 'RUNNING' } as LiveMatch,
  });
  useEffect(() => { steuer = stand; });
  return null;
}

async function aufbau() {
  const h = await makeScheduleEngine('tom', { deviceId: 'tom-handy' });
  h.api.mockImplementation(append);
  const view = render(<MatchEngineContext.Provider value={h.value}><Cockpit /></MatchEngineContext.Provider>);
  await h.engine.ensureMatch(entry.matchId, entry.ctx, tournament.id);
  const commands = new MatchCommands({ engine: h.engine, store: h.store, sender: h.value.sender, accountId: h.value.accountId });
  return { h, commands, view };
}

type Aufbau = Awaited<ReturnType<typeof aufbau>>;

async function anpfiff({ commands }: Aufbau): Promise<void> {
  await act(async () => { await commands.start(entry.matchId, entry.ctx, 'leitung', RULES); await settle(); });
}

const kopie = (h: ScheduleEngine) => h.store.load(h.value.accountId, entry.matchId);

/** Tor eintragen und die Steuer-Epoche lesen, mit der es gespeichert wurde (`null` = ohne). */
async function torOhneNetz({ h, commands }: Aufbau): Promise<number | null> {
  server.online = false;
  let id: string | null = null;
  await act(async () => { id = await commands.goal(entry.matchId, entry.ctx, 'leitung', entry.ctx.teamAId, false); await settle(); });
  const tor = (await kopie(h))?.pending.find((event) => event.id === id) as AppendableEvent | undefined;
  expect(tor, 'das Tor ist gespeichert').toBeDefined();
  return tor?.controlEpoch ?? null;
}

const standGelesen = () => waitFor(() => expect(server.rpc).toHaveBeenCalledWith('field_control_state', expect.anything()));

/** Der Gerätespeicher des Tests (`setup.dom` ersetzt `localStorage` durch leere Attrappen). */
const speicher = new Map<string, string>();
function geraeteSpeicher(): void {
  speicher.clear();
  vi.mocked(localStorage.getItem).mockImplementation((key) => speicher.get(key) ?? null);
  vi.mocked(localStorage.setItem).mockImplementation((key, value) => { speicher.set(key, value); });
  vi.mocked(localStorage.removeItem).mockImplementation((key) => { speicher.delete(key); });
  vi.mocked(localStorage.clear).mockImplementation(() => { speicher.clear(); });
}

describe('hf-l4sb: Steuer-Nummer sofort und nach dem Neuladen ohne Netz', () => {
  beforeEach(() => {
    vi.stubGlobal('indexedDB', new IDBFactory());
    geraeteSpeicher();
    resetControlEpochsForTests();
    server.feld = { epoch: 0, halter: null };
    server.online = true;
    server.standAntwortet = true;
    server.rpc.mockReset();
    server.rpc.mockImplementation((fn: string, args: { p_device_id: string }) => {
      if (fn !== 'field_control_state') {
        return Promise.resolve({ data: { status: 'unchanged', control: info(args.p_device_id), serverTime: 1 }, error: null });
      }
      if (!server.standAntwortet) {
        return new Promise(() => undefined);
      }
      return Promise.resolve(server.online ? { data: [info(args.p_device_id)], error: null } : { data: null, error: { message: 'offline' } });
    });
  });

  it('@FU-037 Anpfiff angenommen, der Stand wird nie gelesen: das nächste Tor trägt die eigene Epoche', async () => {
    server.standAntwortet = false;
    const a = await aufbau();
    await anpfiff(a);
    expect(await torOhneNetz(a)).toBe(1);
    expect(steuer?.epoche, 'die Anzeige folgt allein dem gelesenen Stand').toBeNull();
  });

  async function nachNeuladenOhneNetz(): Promise<Aufbau> {
    server.feld = { epoch: 4, halter: 'tom-handy' };
    const vorher = await aufbau();
    await waitFor(() => expect(controlEpochFor(entry.matchId)).toBe(4));
    await anpfiff(vorher);
    vorher.view.unmount();
    reloadControlEpochsForTests();
    server.online = false;
    server.rpc.mockClear();
    const a = await aufbau();
    await standGelesen();
    return a;
  }

  it('@FU-038 App ohne Netz neu geladen: das nächste Tor trägt die gemerkte Epoche, die Anzeige bleibt ohne Stand', async () => {
    const a = await nachNeuladenOhneNetz();
    expect(await torOhneNetz(a)).toBe(4);
    expect(steuer).toMatchObject({ kannSteuern: true, steuerung: null, epoche: null, halter: {} });
  });

  it('danach mit Netz: der Server nennt ein fremdes Gerät → Nummer gelöscht, nichts gestempelt', async () => {
    const a = await nachNeuladenOhneNetz();
    server.feld = { epoch: 5, halter: 'olli-tablet' };
    server.online = true;
    await act(async () => { window.dispatchEvent(new Event('online')); await settle(); });
    await waitFor(() => expect(steuer?.kannSteuern).toBe(false));
    expect(controlEpochFor(entry.matchId)).toBeNull();
    a.view.unmount();
    reloadControlEpochsForTests();
    server.online = false;
    const neu = await aufbau();
    expect(await torOhneNetz(neu), 'auch nach erneutem Neuladen ohne Netz').toBeNull();
  });

  it('@FU-030 Verlierer des gleichzeitigen Anpfiffs: keine Epoche, die Ablehnung bleibt', async () => {
    server.standAntwortet = false;
    const a = await aufbau();
    server.feld = { epoch: 1, halter: 'clara-handy' };
    await anpfiff(a);
    expect((await kopie(a.h))?.rejected.map((r) => r.code)).toEqual(['NOT_CONTROLLER']);
    expect(controlEpochFor(entry.matchId)).toBeNull();
  });

  it('Gegenbeispiel: ein wartender Eintrag wird nicht nachträglich gestempelt', async () => {
    server.standAntwortet = false;
    const a = await aufbau();
    server.online = false;
    await anpfiff(a);
    await torOhneNetz(a);
    server.online = true;
    await act(async () => { await a.h.sender.kick(entry.matchId); await settle(); });
    expect(a.h.api.mock.calls.at(-1)?.[1].map((event) => event.controlEpoch ?? null)).toEqual([null, null]);
  });

  it('@FU-004 Speicher wirft: der Eintrag wird trotzdem gespeichert', async () => {
    server.standAntwortet = false;
    const a = await aufbau();
    const wurf = () => { throw new Error('SecurityError'); };
    vi.mocked(localStorage.getItem).mockImplementation(wurf);
    vi.mocked(localStorage.setItem).mockImplementation(wurf);
    await anpfiff(a);
    await torOhneNetz(a);
  });
});
