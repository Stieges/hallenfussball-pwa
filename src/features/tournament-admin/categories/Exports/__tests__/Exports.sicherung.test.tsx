/**
 * Turnier-Sicherung (Record `2026-10-03_turnier-exportieren`, @TE-001 bis @TE-019): echte Spiel-Engine, echter
 * Gerätespeicher, echte Rechte (`useCan`); nachgebildet ist nur der Server (Einträge, Klärungsliste, Zustand, Endstand).
 */
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const sitzung = vi.hoisted(() => ({ role: 'owner' }));
vi.mock('../../../../auth/hooks/useMyTournamentRole', () => ({
  useMyTournamentRole: () => ({ role: sitzung.role, isLoading: false }),
}));

const server = vi.hoisted(() => ({
  events: new Map<string, { id: string; seq: number }[]>(),
  reviews: [] as Record<string, unknown>[],
  standings: null as null | { snapshot: unknown; finished_at: string },
  standingsError: false,
  standingsNetz: null as null | { message: string; code: string },
  /** `tournaments.lifecycle_status`; `null`: der Server kennt das Turnier nicht. */
  lifecycle: null as null | string,
  lifecycleError: null as null | { message: string; code: string },
  idsError: null as null | { message: string; code: string },
  idsHang: false,
  nachSammelabfrage: null as null | (() => void),
  reviewsError: false,
  calls: 0,
}));

vi.mock('../../../../../lib/supabase', () => {
  const idsQuery = {
    select: () => idsQuery,
    not: () => idsQuery,
    in: (_column: string, ids: string[]) => ({
      order: () => ({
        range: () => {
          server.calls += 1;
          if (server.idsHang) { return new Promise(() => undefined); }
          if (server.idsError) { return Promise.resolve({ data: null, error: server.idsError }); }
          const withEntries = ids.filter((id) => (server.events.get(id)?.length ?? 0) > 0 || server.reviews.some((row) => row.matchId === id));
          const spaeter = server.nachSammelabfrage;
          server.nachSammelabfrage = null;
          spaeter?.();
          return Promise.resolve({ data: withEntries.map((id) => ({ match_id: id })), error: null });
        },
      }),
    }),
  };
  const standingsQuery = {
    select: () => standingsQuery,
    eq: () => standingsQuery,
    maybeSingle: () => {
      server.calls += 1;
      return Promise.resolve(server.standingsNetz ? { data: null, error: server.standingsNetz } : server.standingsError ? { data: null, error: { message: 'kaputt', code: 'XX000' } } : { data: server.standings, error: null });
    },
  };
  const lifecycleQuery = {
    select: () => lifecycleQuery,
    eq: () => lifecycleQuery,
    maybeSingle: () => {
      server.calls += 1;
      if (server.lifecycleError) { return Promise.resolve({ data: null, error: server.lifecycleError }); }
      return Promise.resolve({ data: server.lifecycle === null ? null : { lifecycle_status: server.lifecycle }, error: null });
    },
  };
  return {
    isSupabaseConfigured: true,
    supabase: {
      from: (table: string) => (table === 'match_events' ? idsQuery : table === 'tournaments' ? lifecycleQuery : standingsQuery),
      rpc: () => {
        server.calls += 1;
        return Promise.resolve(server.reviewsError ? { data: null, error: { message: 'kaputt', code: 'XX000' } } : { data: server.reviews, error: null });
      },
    },
  };
});

import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import userEvent from '@testing-library/user-event';

vi.unmock('i18next');
vi.unmock('react-i18next');

import { initRealDeI18n } from '../../../../../test/realDeI18n';
import { ToastProvider } from '../../../../../components/ui/Toast';
import { MatchEngineContext } from '../../../../match-engine/matchEngineContextInstance';
import { RepositoryContext } from '../../../../../core/contexts/RepositoryContext';
import { makeScheduleEngine, scheduleTournament, settle, type ScheduleEngine } from '../../../../../test/scheduleEngineHarness';
import { testUuid, vs } from '../../../../../test/matchSlotFixtures';
import { FC_NORD, SV_SUED, HEIM, GAST } from '../../../../../test/scheduleEngineHarness';
import { MatchCommands, type EngineEventWithSeq } from '../../../../../core/match/client';
import { acceptAll, networkError } from '../../../../../core/match/client/__tests__/outboxHarness';
import { RULES } from '../../../../../core/match/client/__tests__/fixtures';
import type { MatchContext, MatchRules } from '../../../../../core/match';
import type { Match, Tournament } from '../../../../../types/tournament';
import type { BackupFile } from '../backup/buildBackup';
import type { TournamentGetOptions } from '../../../../../core/repositories/ITournamentRepository';
import { withCloudReadTimeout } from '../../../../../core/repositories/cloudAdoption';
import enAdmin from '../../../../../i18n/locales/en/admin.json';
import deAdmin from '../../../../../i18n/locales/de/admin.json';
import { getAdminCategory } from '../../../constants/admin.constants';
import { setTournamentClosed, resetClosedTournaments } from '../../../../../core/services/closedTournaments';
import { ExportsCategory } from '../index';

await initRealDeI18n();

const NICHT_ENTHALTEN = 'Nicht enthalten: nicht übernommene Einträge, Einträge nach dem Abschluss und alles, was auf anderen Geräten noch wartet.';
const NOT_INCLUDED = 'Not included: entries that were not accepted, entries made after the tournament was finished, and anything still waiting on other devices.';
const SPIEL_8 = testUuid(88);
const SPIEL_9 = testUuid(89);
const FINALE = testUuid(91);
const CTX_8: MatchContext = { matchId: SPIEL_8, teamAId: FC_NORD, teamBId: SV_SUED };
const CTX_9: MatchContext = { matchId: SPIEL_9, teamAId: SV_SUED, teamBId: FC_NORD };
const CTX_FINALE: MatchContext = { matchId: FINALE, teamAId: HEIM, teamBId: GAST };
const KO_RULES: MatchRules = { ...RULES, sections: 1, knockout: true, tiebreak: 'shootout' };

const STANDINGS = {
  finished_at: '2026-10-03T17:00:00.000Z',
  snapshot: {
    format: 1,
    ranking: [{ place: 1, teamId: FC_NORD, teamName: 'FC Nord', origin: { kind: 'groupPlace', group: 'A', place: 1 } }],
    scorers: [],
    appVersion: '1.0.0',
    computedAt: '2026-10-03T17:00:00.000Z',
  },
};

/** Hallencup Ost: Spiel 8, Spiel 9, Finale; Stände wie nach den Einträgen. */
function cup(overrides: Record<string, Partial<Match>> = {}, extra: Partial<Tournament> = {}): Tournament {
  const base = scheduleTournament();
  const [a, b, c] = base.matches;
  const matches: Match[] = [
    { ...a, id: SPIEL_8, matchNumber: 8, ...vs(FC_NORD, SV_SUED) },
    { ...b, id: SPIEL_9, matchNumber: 9, ...vs(SV_SUED, FC_NORD) },
    { ...c, id: FINALE, matchNumber: 11 },
  ].map((match) => ({ ...match, ...overrides[match.id] }));
  return { ...base, title: 'Hallencup Ost', matches, ...extra };
}

const GESPIELT: Record<string, Partial<Match>> = {
  [SPIEL_8]: { scoreA: 2, scoreB: 1, matchStatus: 'finished' },
  [SPIEL_9]: { scoreA: 2, scoreB: 0, matchStatus: 'finished' },
};

let h: ScheduleEngine;
let commands: MatchCommands;
let downloads: { name: string; file: BackupFile }[];
const blobs: Blob[] = [];

/** Nachgebildeter Server: nimmt an, was der Sender schickt, und liefert es beim Nachladen aus. */
function connectServer(engine: ScheduleEngine): void {
  let seq = 0;
  engine.api.mockImplementation(async (matchId, events) => {
    const copy = await engine.store.load(engine.value.accountId, matchId);
    const list = server.events.get(matchId) ?? [];
    for (const sent of events) {
      const event = copy?.pending.find((candidate) => candidate.id === sent.id);
      if (event) { list.push({ ...event, seq: (seq += 1) }); }
    }
    server.events.set(matchId, list);
    return acceptAll(events);
  });
  engine.fetchConfirmed.mockImplementation(async (matchId, watermark) => {
    const events = ((server.events.get(matchId) ?? []) as EngineEventWithSeq[]).filter((event) => event.seq > watermark);
    return { events, newWatermark: events.at(-1)?.seq ?? watermark };
  });
}

async function engineFor(accountId?: string): Promise<void> {
  h = await makeScheduleEngine(accountId);
  connectServer(h);
  commands = new MatchCommands({ engine: h.engine, store: h.store, sender: h.value.sender, accountId: h.value.accountId });
}

async function open(ctx: MatchContext): Promise<void> {
  await h.engine.ensureMatch(ctx.matchId, ctx, 'T');
}

/** Spiel 8: drei Tore (2:1). Spiel 9: 1:0, danach auf 2:0 korrigiert. */
async function spieleSpielen(): Promise<void> {
  await open(CTX_8);
  await commands.start(SPIEL_8, CTX_8, 'leitung', RULES);
  await commands.goal(SPIEL_8, CTX_8, 'leitung', FC_NORD, false);
  await commands.goal(SPIEL_8, CTX_8, 'leitung', FC_NORD, false);
  await commands.goal(SPIEL_8, CTX_8, 'leitung', SV_SUED, false);
  await commands.finish(SPIEL_8, CTX_8, 'leitung');
  await open(CTX_9);
  await commands.start(SPIEL_9, CTX_9, 'leitung', RULES);
  await commands.goal(SPIEL_9, CTX_9, 'leitung', SV_SUED, false);
  await commands.finish(SPIEL_9, CTX_9, 'leitung');
  await commands.correct(SPIEL_9, CTX_9, 'leitung', { [SV_SUED]: 2, [FC_NORD]: 0 }, 'Tor übersehen', h.engine.view(SPIEL_9)?.result.state.lastScoreEventId ?? null, { knockout: false });
  await settle();
}

const onTournamentUpdate = vi.fn();

type Repo = { get: (id: string, options?: TournamentGetOptions) => Promise<Tournament | null> };

/** Ohne eigene Angabe liefert das frische Laden genau das angezeigte Turnier. */
function zeigen(tournament: Tournament, repository: Repo = { get: () => Promise.resolve(tournament) }) {
  const exports = <ExportsCategory tournamentId="T" tournament={tournament} onTournamentUpdate={onTournamentUpdate} />;
  return render(
    <ToastProvider>
      <MatchEngineContext.Provider value={h.value}>
        <RepositoryContext.Provider value={{ tournamentRepository: repository } as never}>{exports}</RepositoryContext.Provider>
      </MatchEngineContext.Provider>
    </ToastProvider>, { wrapper: MemoryRouter },
  );
}

const taste = () => screen.getByTestId('backup-download');

const bestaetigen = () => screen.getByTestId('confirm-dialog-confirm');

/** Taste und Bestätigung des Datenschutz-Hinweises (@TE-009). */
async function tippen(user = userEvent.setup()): Promise<void> {
  await user.click(taste());
  await user.click(bestaetigen());
}

/** Ein Versuch zu sichern; wartet, bis der Lauf fertig ist (Taste wieder bedienbar). */
async function sichern(user = userEvent.setup()): Promise<void> {
  await tippen(user);
  await vi.waitFor(() => expect(taste()).toBeEnabled());
}

async function datei(): Promise<BackupFile> {
  expect(downloads).toHaveLength(1);
  return downloads[0].file;
}

const entriesOf = (file: BackupFile, matchId: string) => file.matchEntries.find((match) => match.matchId === matchId)?.entries ?? [];
const typesOf = (file: BackupFile, matchId: string) => entriesOf(file, matchId).map((entry) => entry.type);

beforeEach(async () => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  Object.assign(server, { events: new Map(), reviews: [], standings: null, standingsError: false, standingsNetz: null, lifecycle: null, lifecycleError: null, idsError: null, idsHang: false, nachSammelabfrage: null, reviewsError: false, calls: 0 });
  sitzung.role = 'owner';
  localStorage.clear();
  resetClosedTournaments();
  downloads = [];
  blobs.length = 0;
  URL.createObjectURL = vi.fn((blob: Blob) => { blobs.push(blob); return 'blob:mock'; });
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    const name = this.download;
    const blob = blobs.at(-1);
    if (blob) { void blob.text().then((text) => downloads.push({ name, file: JSON.parse(text) as BackupFile })); }
  });
  onTournamentUpdate.mockReset();
  await engineFor();
});

afterEach(() => {
  h.engine.stop();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const ohneNetz = () => vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
const fertig = () => vi.waitFor(() => expect(downloads).toHaveLength(1));

describe('@TE-001 Sicherung vor dem Turniertag', () => {
  it('Datei mit Stammdaten, Teams, Spielplan, Einstellungen und Monitoren, mit Turnier und Zeitpunkt', async () => {
    const tournament = cup({}, { monitors: [{ id: 'mon-1', name: 'Halle' }] as never });
    zeigen(tournament);
    await sichern();
    await fertig();

    const file = await datei();
    expect(file.tournament).toEqual(JSON.parse(JSON.stringify(tournament))); // unverändert unter demselben Schlüssel
    expect(file.counts).toEqual({ matches: 3, teams: 4, entries: 0, events: 0 });
    expect(Number.isNaN(Date.parse(file.exportedAt))).toBe(false);
    expect(downloads[0].name).toContain('Hallencup_Ost');
  });
});

describe('@TE-002 nach dem Abschluss: alle Ereignisse, Korrekturen und der Endstand', () => {
  it('alle Spiele mit Ereignissen, die Korrektur, der gespeicherte Endstand; die Zahlen stimmen', async () => {
    await spieleSpielen();
    server.standings = STANDINGS;
    zeigen(cup(GESPIELT, { lifecycleStatus: 'finished' }));
    await sichern();
    await fertig();

    const file = await datei();
    expect(file.source).toBe('server');
    expect(file.version).toBe('2.0');
    expect(typesOf(file, SPIEL_8)).toEqual(['MATCH_START', 'GOAL', 'GOAL', 'GOAL', 'MATCH_END']);
    expect(typesOf(file, SPIEL_9)).toEqual(['MATCH_START', 'GOAL', 'MATCH_END', 'CORRECTION']);
    expect(file.finalStandings).toEqual({ snapshot: STANDINGS.snapshot, finishedAt: STANDINGS.finished_at });
    expect(file.counts).toEqual({ matches: 3, teams: 4, entries: 9, events: 4 });
  });

  it('auch Einträge, die nur der Server kennt (anderes Gerät), stehen in der Datei', async () => {
    await spieleSpielen();
    const vomServer = new Map(server.events);
    h.engine.stop();
    vi.stubGlobal('indexedDB', new IDBFactory()); // Ollis anderes Gerät: leerer Speicher
    await engineFor();
    server.events = vomServer;
    zeigen(cup(GESPIELT));
    await sichern();
    await fertig();

    expect(entriesOf(await datei(), SPIEL_8)).toHaveLength(5);
  });

  it('Abpfiff, Strafstoßschuss und zurückgenommenes Tor stehen in der Datei', async () => {
    await open(CTX_FINALE);
    await commands.start(FINALE, CTX_FINALE, 'leitung', KO_RULES);
    await commands.goal(FINALE, CTX_FINALE, 'leitung', HEIM, false);
    const tor = h.engine.view(FINALE)?.log.at(-1)?.id ?? '';
    await commands.retract(FINALE, CTX_FINALE, 'leitung', tor);
    await commands.finish(FINALE, CTX_FINALE, 'leitung');
    await commands.recordShot(FINALE, CTX_FINALE, 'leitung', HEIM, true, 7);
    await settle();
    zeigen(cup({ [FINALE]: { scoreA: 0, scoreB: 0, penaltyScoreA: 1, penaltyScoreB: 0, matchStatus: 'running' } }));
    await sichern();
    await fertig();

    const file = await datei();
    expect(typesOf(file, FINALE)).toEqual(['MATCH_START', 'GOAL', 'RETRACT', 'MATCH_END', 'SHOOTOUT_KICK']);
    expect(file.counts.events).toBe(0); // das zurückgenommene Tor zählt nicht
  });
});

describe('@TE-010 vor dem Abschluss', () => {
  it('alle Spiele und die 3 Tore von Spiel 8, kein Endstand', async () => {
    await spieleSpielen();
    server.standings = STANDINGS; // selbst wenn eine alte Zeile da wäre
    zeigen(cup(GESPIELT));
    await sichern();
    await fertig();

    const file = await datei();
    expect(typesOf(file, SPIEL_8).filter((type) => type === 'GOAL')).toHaveLength(3);
    expect(file.matchEntries).toHaveLength(3);
    expect(file).not.toHaveProperty('finalStandings');
  });
});

describe('@TE-005 keine halbe Datei', () => {
  const UNVOLLSTAENDIG = /Die Sicherung ist nicht vollständig\./;

  async function erwarteAbbruch(): Promise<void> {
    await sichern();
    expect(await screen.findByText(UNVOLLSTAENDIG)).toBeInTheDocument();
    expect(downloads).toHaveLength(0);
    expect(screen.getByTestId('backup-from-device')).toBeInTheDocument(); // @TE-019: auch bei antwortendem Server ein Ausweg
    expect(taste()).toBeEnabled();
  }

  it('Server liefert die Ereignisse von Spiel 8 nicht → Meldung, keine Datei; zweiter Tipp gelingt', async () => {
    await spieleSpielen();
    const liefern = h.fetchConfirmed.getMockImplementation();
    h.fetchConfirmed.mockImplementation((matchId, watermark) => (matchId === SPIEL_8 ? Promise.reject(new Error('500')) : liefern!(matchId, watermark)));
    zeigen(cup(GESPIELT));
    await erwarteAbbruch();

    h.fetchConfirmed.mockImplementation(liefern!);
    await sichern();
    await fertig();
    expect(entriesOf(await datei(), SPIEL_8)).toHaveLength(5);
    expect(screen.queryByText(UNVOLLSTAENDIG)).not.toBeInTheDocument();
  });

  it.each([
    ['nicht lesbar', () => { server.standingsError = true; }],
    ['nicht vorhanden', () => { server.standings = null; }],
  ])('abgeschlossen und Endstand %s → keine Datei', async (_name, vorbereiten) => {
    await spieleSpielen();
    vorbereiten();
    zeigen(cup(GESPIELT, { lifecycleStatus: 'finished' }));
    await erwarteAbbruch();
  });

  it('Klärungsliste nicht lesbar → keine Datei', async () => {
    server.reviewsError = true;
    zeigen(cup());
    await erwarteAbbruch();
  });

  it('Server kennt Einträge zu einem Spiel, das der Lauf nicht laden kann → keine Datei', async () => {
    await spieleSpielen();
    zeigen({ ...cup(GESPIELT), teams: cup().teams.filter((team) => team.id !== FC_NORD) });
    await erwarteAbbruch();
  });

  it('ein Spiel weicht dauerhaft vom Server ab → keine Datei', async () => {
    await spieleSpielen();
    vi.spyOn(h.engine, 'status').mockReturnValue({ lastError: null, divergent: true });
    zeigen(cup(GESPIELT));
    await erwarteAbbruch();
  });

  it('Turnierobjekt älter als die Einträge und kein frisches da → keine Datei', async () => {
    await spieleSpielen();
    zeigen(cup());
    await sichern();
    expect(await screen.findByText(/Der Spielstand hat sich gerade geändert/)).toBeInTheDocument();
    expect(downloads).toHaveLength(0);
  });

  it('Turnierobjekt älter als die Einträge → frisch geladen, die Datei trägt den neuen Stand', async () => {
    await spieleSpielen();
    zeigen(cup(), { get: () => Promise.resolve(cup(GESPIELT)) });
    await sichern();
    await fertig();
    expect((await datei()).tournament.matches[0]).toMatchObject({ scoreA: 2, scoreB: 1 });
  });
});

describe('@TE-004 wartende Einträge', () => {
  it('2 wartende Tore stehen in der Datei und sind markiert, bestätigte nicht', async () => {
    await open(CTX_8);
    await commands.start(SPIEL_8, CTX_8, 'leitung', RULES);
    await settle();
    h.api.mockImplementation(() => Promise.reject(networkError()));
    await commands.goal(SPIEL_8, CTX_8, 'leitung', FC_NORD, false);
    await commands.goal(SPIEL_8, CTX_8, 'leitung', FC_NORD, false);
    await settle();
    zeigen(cup({ [SPIEL_8]: { scoreA: 0, scoreB: 0, matchStatus: 'running' } }));
    await sichern();
    await fertig();

    const file = await datei();
    expect(entriesOf(file, SPIEL_8).map((entry) => [entry.type, entry.pending])).toEqual([['MATCH_START', false], ['GOAL', true], ['GOAL', true]]);
  });
});

describe('@TE-003 / @TE-011 / @TE-012 ohne Netz', () => {
  it('@TE-003 Datei aus dem Gerät, Hinweis „Stand vom Gerät“, derselbe Vermerk in der Datei, kein Server-Zugriff', async () => {
    await spieleSpielen();
    ohneNetz();
    zeigen(cup(GESPIELT));
    await sichern();
    await fertig();

    const file = await datei();
    expect(file.source).toBe('device');
    expect(entriesOf(file, SPIEL_8)).toHaveLength(5);
    const hinweis = screen.getByTestId('backup-device-notice');
    expect(hinweis).toHaveTextContent('Stand vom Gerät');
    expect(file.hints?.[0]).toBe('Stand vom Gerät');
    expect(file.hints?.at(-1)).toBe(NICHT_ENTHALTEN); // steht bei der Taste, nicht im Geräte-Hinweis
    for (const zeile of file.hints?.slice(0, -1) ?? []) { expect(hinweis).toHaveTextContent(zeile); }
    expect(screen.getByText(NICHT_ENTHALTEN)).toBeInTheDocument();
    expect(server.calls).toBe(0);
    expect(h.fetchConfirmed).not.toHaveBeenCalled();
  });

  it('@TE-011 nach dem Abschluss fehlt der Endstand, Olli liest es und die Datei nennt es', async () => {
    await spieleSpielen();
    server.standings = STANDINGS;
    ohneNetz();
    zeigen(cup(GESPIELT, { lifecycleStatus: 'finished' }));
    await sichern();
    await fertig();

    const file = await datei();
    const satz = 'Der Endstand fehlt. Sichere mit Netz noch einmal.';
    expect(file).not.toHaveProperty('finalStandings');
    expect(file.hints).toContain(satz);
    expect(screen.getByTestId('backup-device-notice')).toHaveTextContent(satz);
  });

  it('@TE-012 Spiel 8 beendet ohne Einträge auf dem Gerät: Anzahl sichtbar, Spiel in der Datei gekennzeichnet', async () => {
    ohneNetz();
    zeigen(cup({ [SPIEL_8]: { scoreA: 2, scoreB: 1, matchStatus: 'finished' } }));
    await sichern();
    await fertig();

    const file = await datei();
    expect(screen.getByTestId('backup-device-notice')).toHaveTextContent('Zu 1 Spiel fehlen die Einträge (Tore, Karten) auf diesem Gerät.');
    expect(file.matchEntries.filter((match) => match.missingOnDevice).map((match) => match.matchId)).toEqual([SPIEL_8]);
  });

  it('Gegenbeispiel: mit Netz kein Geräte-Hinweis; in der Datei nur, was nie enthalten ist', async () => {
    zeigen(cup());
    await sichern();
    await fertig();
    expect(screen.queryByTestId('backup-device-notice')).not.toBeInTheDocument();
    expect((await datei()).hints).toEqual([NICHT_ENTHALTEN]);
  });
});

describe('@TE-013 Server im Hallen-WLAN nicht erreichbar', () => {
  async function erwarteAngebot(): Promise<void> {
    expect(await screen.findByTestId('backup-unreachable')).toHaveTextContent('Der Server ist nicht erreichbar.');
    expect(downloads).toHaveLength(0);
  }

  it('Netzfehler → keine Datei, ein Tipp sichert den Stand vom Gerät', async () => {
    server.idsError = { message: 'TypeError: Failed to fetch', code: '' };
    const user = userEvent.setup();
    zeigen(cup());
    await sichern(user);
    await erwarteAngebot();

    await user.click(screen.getByTestId('backup-from-device'));
    await fertig();
    expect((await datei()).source).toBe('device');
    expect(screen.queryByTestId('backup-unreachable')).not.toBeInTheDocument();
  });

  it('gar keine Antwort → nach der Zeitgrenze dieselbe Meldung statt endlos warten', async () => {
    server.idsHang = true;
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime.bind(vi) });
    zeigen(cup());
    await tippen(user);
    await vi.waitFor(() => expect(server.calls).toBe(1));
    await act(() => vi.advanceTimersByTimeAsync(8000));
    await erwarteAngebot();
  });
});

describe('@TE-014 Einträge in der Klärung', () => {
  it('Tor vom Server-Klärungsstapel steht als „in Klärung“ in der Datei und zählt nicht', async () => {
    await spieleSpielen();
    server.reviews = [{
      eventId: testUuid(95), matchId: SPIEL_8, matchNumber: 8, field: 1, kind: 'review', reason: 'CONTROL_LOST', detail: {},
      receivedAt: 1_790_000_000_000, author: 'Tom', deviceLabel: null, decision: null,
      entry: { type: 'GOAL', teamId: FC_NORD, section: 1, clockMs: 1000, payload: {}, targetId: null, deviceAt: 1_790_000_000_000 },
    }];
    zeigen(cup(GESPIELT));
    await sichern();
    await fertig();

    const file = await datei();
    expect(entriesOf(file, SPIEL_8).find((entry) => entry.id === testUuid(95))).toMatchObject({ type: 'GOAL', inReview: true });
    expect(file.counts.events).toBe(4); // 3 Tore Spiel 8, 1 Tor Spiel 9
    expect(file.tournament.matches[0]).toMatchObject({ scoreA: 2, scoreB: 1 });
  });

  it('ohne Netz: vom Gerät übergebener Eintrag ebenso „in Klärung“', async () => {
    await open(CTX_8);
    await commands.start(SPIEL_8, CTX_8, 'leitung', RULES);
    await settle();
    h.api.mockImplementation(async (_matchId, events) => ({
      serverTime: 1, state: null, results: events.map((event) => ({ id: event.id, status: 'review' as const, code: 'CONTROL_LOST' })),
    }));
    await commands.goal(SPIEL_8, CTX_8, 'leitung', FC_NORD, false);
    await settle();
    ohneNetz();
    zeigen(cup({ [SPIEL_8]: { scoreA: 0, scoreB: 0, matchStatus: 'running' } }));
    await sichern();
    await fertig();

    const file = await datei();
    expect(entriesOf(file, SPIEL_8).filter((entry) => entry.inReview)).toEqual([expect.objectContaining({ type: 'GOAL', pending: false })]);
    expect(file.counts.events).toBe(0);
  });
});

describe('@TE-006 lesbar, Version, Name', () => {
  it.each([
    ['Hallencup Ost', 'Hallencup_Ost_backup_2026-10-03_18-30.json'],
    ['Jürgens Fußball-Cup Öst', 'Juergens_Fussball_Cup_Oest_backup_2026-10-03_18-30.json'],
  ])('%s → %s', async (title, name) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 9, 3, 18, 30));
    zeigen(cup({}, { title }));
    await sichern();
    await fertig();
    expect(downloads[0].name).toBe(name);
    expect(downloads[0].file.version).toBe('2.0');
  });
});

describe('@TE-007 / @TE-008 Recht', () => {
  it.each(['owner', 'co-admin'])('@TE-007 %s lädt die Sicherung, auch nach dem Abschluss', async (role) => {
    sitzung.role = role;
    server.standings = STANDINGS;
    zeigen(cup({}, { lifecycleStatus: 'finished' }));
    await sichern();
    await fertig();
  });

  it.each(['helper', 'collaborator', 'viewer'])('@TE-008 %s findet keine Sicherung (auch beim direkten Aufruf)', (role) => {
    sitzung.role = role;
    zeigen(cup());
    expect(screen.queryByTestId('backup-download')).not.toBeInTheDocument();
    expect(screen.queryByText('Turnier exportieren')).not.toBeInTheDocument();
  });

  it('Gast auf eigenem Gerät behält sie, ohne Server-Zugriff', async () => {
    h.engine.stop();
    await engineFor('guest');
    zeigen(cup());
    await sichern();
    await fertig();
    expect((await datei()).source).toBe('device');
    expect(server.calls).toBe(0);
  });
});

describe('Wiederherstellen aus 2.0 (Bestand @FU-091)', () => {
  it('speichert nur das Turnier, die Zusatzfelder nicht', async () => {
    await spieleSpielen();
    server.standings = STANDINGS;
    const user = userEvent.setup();
    const { container } = zeigen(cup(GESPIELT));
    await sichern(user);
    await fertig();
    const file = await datei();

    const input = container.querySelector<HTMLInputElement>('input[type="file"]');
    await user.upload(input!, new File([JSON.stringify(file)], 'backup.json', { type: 'application/json' }));
    await vi.waitFor(() => expect(onTournamentUpdate).toHaveBeenCalledTimes(1));
    const restored = onTournamentUpdate.mock.calls[0][0] as Record<string, unknown>;
    expect(restored.title).toBe('Hallencup Ost');
    expect(restored).not.toHaveProperty('matchEntries');
  });
});

describe('@TE-013 Netzfehler mitten im Lauf, langsames WLAN', () => {
  const NETZ = { message: 'TypeError: Failed to fetch', code: '' }; // so liefert ihn der Server-Client

  async function angebot(): Promise<void> {
    expect(await screen.findByTestId('backup-unreachable')).toHaveTextContent('Der Server ist nicht erreichbar.');
    expect(screen.getByTestId('backup-from-device')).toBeInTheDocument();
    expect(downloads).toHaveLength(0);
  }

  it('ein Spiel von mehreren scheitert am Netz → keine Datei, Meldung mit der Taste', async () => {
    await spieleSpielen();
    const liefern = h.fetchConfirmed.getMockImplementation()!;
    // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- der Server-Client wirft ein schlichtes Objekt, keinen Error
    h.fetchConfirmed.mockImplementation((matchId, watermark) => (matchId === SPIEL_8 ? Promise.reject(NETZ) : liefern(matchId, watermark)));
    zeigen(cup(GESPIELT));
    await sichern();
    await angebot();
  });

  it('der Endstand scheitert am Netz → keine Datei, Meldung mit der Taste', async () => {
    await spieleSpielen();
    server.standingsNetz = NETZ;
    zeigen(cup(GESPIELT, { lifecycleStatus: 'finished' }));
    await sichern();
    await angebot();
  });

  /** Jedes Spiel antwortet erst nach `ms(matchId)`; `null` = nie. */
  function langsam(ms: (matchId: string) => number | null): void {
    const liefern = h.fetchConfirmed.getMockImplementation()!;
    h.fetchConfirmed.mockImplementation((matchId, watermark) => {
      const warten = ms(matchId);
      return new Promise((resolve, reject) => {
        if (warten !== null) { setTimeout(() => { void liefern(matchId, watermark).then(resolve, reject); }, warten); }
      });
    });
  }

  /** Lässt die Zeit in kleinen Schritten laufen, bis der Lauf fertig ist. Keine feste Dauer: unter Last kommt das Nachladen später dran. */
  async function tippenUndWarten(): Promise<void> {
    fireEvent.click(taste());
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    fireEvent.click(bestaetigen());
    const fertigGelaufen = () => downloads.length > 0 || screen.queryByTestId('backup-unreachable') !== null;
    for (let i = 0; i < 400 && !fertigGelaufen(); i += 1) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(250);
        await new Promise((resolve) => { setImmediate(resolve); });
      });
    }
    vi.useRealTimers();
  }

  it('langsam, aber es geht voran (zusammen über 8 s) → die Datei entsteht', async () => {
    await spieleSpielen();
    langsam((matchId) => (matchId === SPIEL_8 ? 6000 : 12_000));
    zeigen(cup(GESPIELT));
    await tippenUndWarten();
    await fertig();
    expect(entriesOf(await datei(), SPIEL_9).length).toBeGreaterThan(0);
  });

  it('ein Spiel antwortet nie → nach der Grenze ohne Fortschritt keine Datei, Meldung mit der Taste', async () => {
    await spieleSpielen();
    langsam((matchId) => (matchId === SPIEL_8 ? null : 1000));
    zeigen(cup(GESPIELT));
    await tippenUndWarten();
    await angebot();
  });
});

/** Frisches Gerät: die Einträge liegen nur noch auf dem Server. */
async function leeresGeraet(): Promise<void> {
  h.engine.stop();
  vi.stubGlobal('indexedDB', new IDBFactory());
  await engineFor();
}

const abgeschlossen = (matches: Record<string, Partial<Match>> = GESPIELT) => cup(matches, { lifecycleStatus: 'finished' });

describe('@TE-002 @TE-005 alles aus einem frisch geladenen Turnier', () => {
  it('auf einem anderen Gerät abgeschlossen → die Datei trägt „abgeschlossen“ samt Endstand', async () => {
    await spieleSpielen();
    server.standings = STANDINGS;
    zeigen(cup(GESPIELT), { get: () => Promise.resolve(abgeschlossen()) });
    await sichern();
    await fertig();
    const file = await datei();
    expect(file.tournament.lifecycleStatus).toBe('finished');
    expect(file.finalStandings?.finishedAt).toBe(STANDINGS.finished_at);
  });

  it('dort abgeschlossen, Endstand nicht vorhanden → keine Datei', async () => {
    await spieleSpielen();
    zeigen(cup(GESPIELT), { get: () => Promise.resolve(abgeschlossen()) });
    await sichern();
    expect(await screen.findByText(/Die Sicherung ist nicht vollständig/)).toBeInTheDocument();
    expect(downloads).toHaveLength(0);
  });

  it('nur Teams und Spielplan veraltet → die Datei trägt den frischen Stand', async () => {
    await spieleSpielen();
    const frisch = cup({ ...GESPIELT, [FINALE]: { field: 7 } });
    frisch.teams = frisch.teams.map((team, index) => (index === 0 ? { ...team, name: 'FC Nord II' } : team));
    zeigen(cup(GESPIELT), { get: () => Promise.resolve(frisch) });
    await sichern();
    await fertig();
    const file = await datei();
    expect(file.tournament.teams[0].name).toBe('FC Nord II');
    expect(file.tournament.matches[2].field).toBe(7);
  });

  it('ein Spiel, das erst das frische Turnier kennt, hat seine Einträge', async () => {
    await spieleSpielen();
    await leeresGeraet();
    const alt = cup(GESPIELT);
    zeigen({ ...alt, matches: alt.matches.filter((match) => match.id !== SPIEL_9) }, { get: () => Promise.resolve(cup(GESPIELT)) });
    await sichern();
    await fertig();
    expect(typesOf(await datei(), SPIEL_9)).toContain('GOAL');
  });

  it('ein Spiel beginnt nach der Sammelabfrage → der Lauf wird wiederholt, seine Einträge sind dabei', async () => {
    await spieleSpielen();
    const spaeter = server.events.get(SPIEL_9);
    server.events.delete(SPIEL_9);
    await leeresGeraet();
    let stand = cup({ [SPIEL_8]: GESPIELT[SPIEL_8] });
    server.nachSammelabfrage = () => {
      server.events.set(SPIEL_9, spaeter ?? []);
      stand = cup(GESPIELT);
    };
    zeigen(cup(), { get: () => Promise.resolve(stand) });
    await sichern();
    await fertig();
    const file = await datei();
    expect(typesOf(file, SPIEL_9)).toContain('GOAL');
    expect(file.tournament.matches[1]).toMatchObject({ scoreA: 2, scoreB: 0 });
  });

  it('der Stand ändert sich in jedem Lauf → genau eine Wiederholung, dann die Meldung', async () => {
    let feld = 0;
    const get = vi.fn(() => Promise.resolve(cup({ [FINALE]: { field: (feld += 1) } })));
    zeigen(cup(), { get });
    await sichern();
    expect(await screen.findByText(/Der Spielstand hat sich gerade geändert/)).toBeInTheDocument();
    expect(downloads).toHaveLength(0);
    expect(get).toHaveBeenCalledTimes(4); // je Lauf vorher und nachher
  });

  it('frisches Laden fällt auf die lokale Kopie zurück → „nicht erreichbar“ mit Taste (@TE-013)', async () => {
    zeigen(cup(), { get: (_id, options) => { options?.onLocalFallback?.(); return Promise.resolve(cup()); } });
    await sichern();
    expect(await screen.findByTestId('backup-unreachable')).toBeInTheDocument();
    expect(downloads).toHaveLength(0);
  });
});

describe('@TE-013 Zeitgrenze je Anfrage wie im Betrieb', () => {
  it('eine Seite läuft in die Grenze, andere Spiele kommen voran → Meldung mit der Taste', async () => {
    await spieleSpielen();
    const liefern = h.fetchConfirmed.getMockImplementation()!;
    h.fetchConfirmed.mockImplementation((matchId, watermark) => (matchId === SPIEL_8
      ? withCloudReadTimeout(new Promise<never>(() => undefined))
      : new Promise((resolve, reject) => { setTimeout(() => { void liefern(matchId, watermark).then(resolve, reject); }, 3000); })));
    zeigen(cup(GESPIELT));
    fireEvent.click(taste());
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    fireEvent.click(bestaetigen());
    for (let i = 0; i < 400 && downloads.length === 0 && !screen.queryByTestId('backup-unreachable') && !screen.queryByText(/nicht vollständig/); i += 1) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(250);
        await new Promise((resolve) => { setImmediate(resolve); });
      });
    }
    vi.useRealTimers();
    expect(screen.getByTestId('backup-unreachable')).toBeInTheDocument();
    expect(screen.getByTestId('backup-from-device')).toBeInTheDocument();
  });
});

describe('@TE-002 @TE-007 Sichern während einer Pause, leeres Gerät', () => {
  it('Halbzeit', async () => {
    await open(CTX_8);
    await commands.start(SPIEL_8, CTX_8, 'leitung', RULES);
    await commands.goal(SPIEL_8, CTX_8, 'leitung', FC_NORD, false);
    await commands.endSection(SPIEL_8, CTX_8, 'leitung');
    await settle();
    expect(h.engine.view(SPIEL_8)?.result.state.status).toBe('section_break'); // der Server führt das als „paused“
    await leeresGeraet();
    zeigen(cup({ [SPIEL_8]: { scoreA: 1, scoreB: 0, matchStatus: 'paused' } }));
    await sichern();
    await fertig();
    expect(typesOf(await datei(), SPIEL_8)).toContain('GOAL');
  });

  it('Strafstoßschießen', async () => {
    await open(CTX_FINALE);
    await commands.start(FINALE, CTX_FINALE, 'leitung', KO_RULES);
    await commands.finish(FINALE, CTX_FINALE, 'leitung');
    await commands.recordShot(FINALE, CTX_FINALE, 'leitung', HEIM, true, 7);
    await settle();
    await leeresGeraet();
    zeigen(cup({ [FINALE]: { scoreA: 0, scoreB: 0, penaltyScoreA: 1, penaltyScoreB: 0, matchStatus: 'paused' } }));
    await sichern();
    await fertig();
    expect(typesOf(await datei(), FINALE)).toContain('SHOOTOUT_KICK');
  });
});

describe('@TE-002 was nie in der Datei steht, wird gesagt', () => {
  it('bei der Taste steht der Satz, die Beschreibung verspricht nicht „alle“', () => {
    zeigen(cup());
    expect(screen.getByText(NICHT_ENTHALTEN)).toBeInTheDocument();
    expect(screen.getByText(/^Speichert eine Datei/)).not.toHaveTextContent(/\ballen?\b/);
    expect(enAdmin.exports.backupNotIncluded).toBe(NOT_INCLUDED);
    expect(enAdmin.exports.backupDescription).not.toMatch(/\ball\b/);
  });

  it('der Vermerk steht auch beim Stand vom Gerät in der Datei, der Hinweis beginnt mit „gespeichert“', async () => {
    ohneNetz();
    zeigen(cup());
    await sichern();
    await fertig();
    expect((await datei()).hints).toContain(NICHT_ENTHALTEN);
    expect(screen.getByTestId('backup-device-notice')).toHaveTextContent(/Stand vom Gerät\s*Die Datei wurde gespeichert\./);
  });
});

const HINWEIS = 'Die Datei enthält Namen und Kontaktdaten. Sie ist nur für den Veranstalter bestimmt.';
const AENDERUNG = 'Eine Änderung am Turnier wartet auf diesem Gerät noch auf die Übertragung. Sichere danach noch einmal.';
const OHNE_DATEI = 'Es wurde keine Datei gespeichert. Versuche es noch einmal oder sichere den Stand vom Gerät.';

describe('@TE-009 Datenschutz-Hinweis vor dem Speichern', () => {
  it('Tipp auf die Taste: Hinweis, noch keine Datei, kein Serverzugriff', async () => {
    const user = userEvent.setup();
    zeigen(cup());
    expect(screen.queryByText(HINWEIS)).not.toBeInTheDocument(); // der Satz steht nirgends sonst auf der Seite
    await user.click(taste());
    expect(screen.getByRole('dialog')).toHaveTextContent(HINWEIS);
    expect(screen.getByRole('heading', { name: 'Turnier exportieren' })).toBeInTheDocument();
    expect(bestaetigen()).toHaveTextContent('Datei speichern');
    expect(screen.getByTestId('confirm-dialog-cancel')).toHaveTextContent('Abbrechen');
    await settle();
    expect(downloads).toHaveLength(0);
    expect(server.calls).toBe(0);
  });

  it('bestätigen: genau eine Datei', async () => {
    zeigen(cup());
    await sichern();
    await fertig();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('abbrechen: keine Datei, kein Serverzugriff', async () => {
    const user = userEvent.setup();
    zeigen(cup());
    await user.click(taste());
    await user.click(screen.getByTestId('confirm-dialog-cancel'));
    await settle();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(downloads).toHaveLength(0);
    expect(server.calls).toBe(0);
  });

  it('@TE-013 Server weg, dann „Stand vom Gerät sichern“: ein Tipp, keine zweite Frage', async () => {
    server.idsError = { message: 'TypeError: Failed to fetch', code: '' };
    const user = userEvent.setup();
    zeigen(cup());
    await sichern(user);
    await user.click(await screen.findByTestId('backup-from-device'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await fertig();
  });
});

describe('@TE-001 die Taste heißt „Turnier exportieren“', () => {
  it('deutsche Seite ohne „Backup“, der Bereich heißt „Turnier sichern“', () => {
    zeigen(cup());
    expect(taste()).toHaveTextContent('Turnier exportieren');
    expect(screen.getByText('Turnier sichern')).toBeInTheDocument();
    expect(screen.getByText('Sicherung wiederherstellen')).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/backup/i);
  });

  it('kein deutscher Text der Exporte und des Menüs nennt „Backup“; Englisch wie vereinbart', () => {
    const texte = [...Object.values(deAdmin.exports).filter((value): value is string => typeof value === 'string'), deAdmin.categories.exportsDesc, getAdminCategory('exports')?.description ?? ''];
    expect(texte.filter((value) => /backup/i.test(value))).toEqual([]);
    expect([enAdmin.exports.backupTitle, enAdmin.exports.downloadBackup, enAdmin.exports.restoreBackup]).toEqual(['Back up tournament', 'Export tournament', 'Restore backup']);
  });

  it('Wiederherstellen sagt, was nicht zurückkommt', () => {
    zeigen(cup());
    expect(screen.getByText(/Tore, Karten und Endstand kommen nicht zurück\./)).toBeInTheDocument();
    expect(enAdmin.exports.restoreWarning).toContain('Goals, cards and final standings are not restored.');
  });
});

const BEREICHE = ['Spielereignisse exportieren', 'Turnier-Audit-Log exportieren'];

describe('@TE-015 Spielereignisse und Audit-Log nur für die Turnierleitung', () => {
  it.each(['helper', 'collaborator', 'viewer'])('%s: nur das Spielplan-PDF', (role) => {
    sitzung.role = role;
    zeigen(cup());
    expect(screen.getByText('Spielplan als PDF')).toBeInTheDocument();
    for (const bereich of BEREICHE) { expect(screen.queryByText(bereich)).not.toBeInTheDocument(); }
  });

  it.each(['owner', 'co-admin'])('%s: beides, auch nach dem Abschluss', (role) => {
    sitzung.role = role;
    setTournamentClosed(cup().id, true);
    zeigen(cup({}, { lifecycleStatus: 'finished' }));
    for (const bereich of BEREICHE) { expect(screen.getByText(bereich)).toBeInTheDocument(); }
  });

  it('Gast: beides', async () => {
    h.engine.stop();
    await engineFor('guest');
    zeigen(cup());
    for (const bereich of BEREICHE) { expect(screen.getByText(bereich)).toBeInTheDocument(); }
  });
});

describe('@TE-016 kaputte Datei beim Wiederherstellen', () => {
  const KAPUTT = 'Diese Datei ist keine lesbare Turnier-Sicherung. Es wurde nichts geändert.';

  async function hochladen(inhalt: string): Promise<void> {
    const { container } = zeigen(cup());
    const input = container.querySelector<HTMLInputElement>('input[type="file"]');
    await userEvent.setup().upload(input!, new File([inhalt], 'sicherung.json', { type: 'application/json' }));
  }

  it.each([['kein JSON', '{ kaputt'], ['null', 'null'], ['leeres Objekt', '{}'], ['Turnier ohne Spiele', '{"tournament":{"id":"x"}}']])('%s: verständlicher Satz, keine Vorab-Datei, kein Speichern', async (_name, inhalt) => {
    await hochladen(inhalt);
    expect(await screen.findByText(KAPUTT)).toBeInTheDocument();
    expect(blobs).toHaveLength(0);
    expect(onTournamentUpdate).not.toHaveBeenCalled();
  });

  it('scheitert das Speichern danach, steht kein technischer Text', async () => {
    onTournamentUpdate.mockRejectedValue(new Error('duplicate key value violates unique constraint'));
    await hochladen(JSON.stringify({ version: '2.0', tournament: cup() }));
    expect(await screen.findByText('Fehler beim Wiederherstellen der Sicherung')).toBeInTheDocument();
    expect(screen.queryByText(/duplicate key/)).not.toBeInTheDocument();
    expect(enAdmin.exports.invalidBackupFormat).toBe('This file is not a readable tournament backup. Nothing was changed.');
  });
});

/** Wartende Tore unter einem anderen Konto auf demselben Gerät. */
async function fremdeTore(ctx: MatchContext, ids: string[], accountId = 'konto-maria'): Promise<void> {
  await h.store.create(accountId, ctx.matchId, ctx, 'T');
  for (const id of ids) {
    await h.store.addPending(accountId, ctx.matchId, { id, type: 'GOAL', actor: 'helper', actorUser: 'user-maria', at: 1_790_000_000_000, section: 1, clockMs: 1000, teamId: ctx.teamAId, payload: {} });
  }
}

const FREMD_1 = testUuid(65);
const FREMD_2 = testUuid(66);

describe('@TE-017 wartende Einträge eines anderen Kontos', () => {
  const satz = 'Unter einem anderen Konto warten hier 2 Einträge (Spiel 8). Sie stehen in der Datei, zählen aber nicht mit.';

  it('stehen markiert in der Datei, zählen nicht, der Hinweis nennt das Spiel, kein Konto', async () => {
    await spieleSpielen();
    await fremdeTore(CTX_8, [FREMD_1, FREMD_2]);
    zeigen(cup(GESPIELT));
    await sichern();
    await fertig();

    const file = await datei();
    const fremd = entriesOf(file, SPIEL_8).filter((entry) => entry.otherAccount);
    expect(fremd.map((entry) => [entry.id, entry.type, entry.pending])).toEqual([[FREMD_1, 'GOAL', true], [FREMD_2, 'GOAL', true]]);
    expect(file.counts).toMatchObject({ entries: 11, events: 4 });
    expect(JSON.stringify(file)).not.toMatch(/konto-maria|user-maria/);
    expect(screen.getByText(satz)).toBeInTheDocument();
    expect(file.hints).toContain(satz);
  });

  it('der Hinweis bleibt stehen; zwei Spiele, Einzahl', async () => {
    await fremdeTore(CTX_9, [FREMD_2]);
    await fremdeTore(CTX_8, [FREMD_1]);
    ohneNetz();
    zeigen(cup());
    await sichern();
    await fertig();
    expect((await datei()).hints).toContain('Unter einem anderen Konto warten hier 2 Einträge (Spiel 8, Spiel 9). Sie stehen in der Datei, zählen aber nicht mit.');
  });

  it('Einzahl', async () => {
    await fremdeTore(CTX_8, [FREMD_1]);
    zeigen(cup());
    await sichern();
    await fertig();
    expect(screen.getByText('Unter einem anderen Konto wartet hier 1 Eintrag (Spiel 8). Er steht in der Datei, zählt aber nicht mit.')).toBeInTheDocument();
    expect((await datei()).matchEntries.every((match) => !match.missingOnDevice)).toBe(true);
  });

  it('die fehlenden eigenen Einträge bleiben als fehlend gemeldet', async () => {
    await fremdeTore(CTX_8, [FREMD_1]);
    ohneNetz();
    zeigen(cup(GESPIELT));
    await sichern();
    await fertig();
    expect((await datei()).matchEntries.find((match) => match.matchId === SPIEL_8)?.missingOnDevice).toBe(true);
  });

  it('anderes Konto, anderes Turnier: nichts in der Datei, kein Hinweis', async () => {
    await fremdeTore({ matchId: testUuid(60), teamAId: FC_NORD, teamBId: SV_SUED }, [FREMD_1]);
    zeigen(cup());
    await sichern();
    await fertig();
    const file = await datei();
    expect(file.counts.entries).toBe(0);
    expect(JSON.stringify(file)).not.toContain(FREMD_1);
    expect(screen.queryByText(/anderen Konto/)).not.toBeInTheDocument();
  });

  it('am Server schon bestätigt: steht einmal darin, kein Hinweis', async () => {
    await spieleSpielen();
    const tor = server.events.get(SPIEL_8)?.[1]?.id ?? '';
    await fremdeTore(CTX_8, [tor]);
    zeigen(cup(GESPIELT));
    await sichern();
    await fertig();
    expect(entriesOf(await datei(), SPIEL_8).filter((entry) => entry.id === tor)).toHaveLength(1);
    expect(screen.queryByText(/anderen Konto/)).not.toBeInTheDocument();
  });

  it('schon in der Klärungsliste: steht einmal als „in Klärung“ darin, kein Hinweis', async () => {
    await fremdeTore(CTX_8, [FREMD_1]);
    server.reviews = [{
      eventId: FREMD_1, matchId: SPIEL_8, matchNumber: 8, field: 1, kind: 'review', reason: 'CONTROL_LOST', detail: {},
      receivedAt: 1_790_000_000_000, author: 'Tom', deviceLabel: null, decision: null,
      entry: { type: 'GOAL', teamId: FC_NORD, section: 1, clockMs: 1000, payload: {}, targetId: null, deviceAt: 1_790_000_000_000 },
    }];
    zeigen(cup());
    await sichern();
    await fertig();
    expect(entriesOf(await datei(), SPIEL_8).map((entry) => [entry.id, entry.inReview])).toEqual([[FREMD_1, true]]);
    expect(screen.queryByText(/anderen Konto/)).not.toBeInTheDocument();
  });

  it('Gast: die Kopie eines Kontos bleibt draußen', async () => {
    h.engine.stop();
    await engineFor('guest');
    await fremdeTore(CTX_8, [FREMD_1]);
    zeigen(cup());
    await sichern();
    await fertig();
    expect(JSON.stringify(await datei())).not.toContain(FREMD_1);
    expect(screen.queryByText(/anderen Konto/)).not.toBeInTheDocument();
  });

  it('danach: die Kopie des anderen Kontos ist unverändert, nichts gesendet', async () => {
    await fremdeTore(CTX_8, [FREMD_1, FREMD_2]);
    const vorher = await h.store.load('konto-maria', SPIEL_8);
    zeigen(cup());
    await sichern();
    await fertig();
    await settle();
    expect(await h.store.load('konto-maria', SPIEL_8)).toEqual(vorher);
    expect(h.api).not.toHaveBeenCalled();
  });
});

describe('@TE-018 eine eigene Änderung am Turnier wartet', () => {
  it('am Server abgeschlossen, im Turnierobjekt nicht: Endstand und Vermerk in der Datei, Hinweis sichtbar', async () => {
    await spieleSpielen();
    server.lifecycle = 'finished';
    server.standings = STANDINGS;
    zeigen(cup(GESPIELT));
    await sichern();
    await fertig();
    const file = await datei();
    expect(file.finalStandings?.finishedAt).toBe(STANDINGS.finished_at);
    expect(file.hints).toContain(AENDERUNG);
    expect(screen.getByText(AENDERUNG)).toBeInTheDocument();
  });

  it('am Server wieder geöffnet, im Objekt „abgeschlossen“: kein Endstand, Vermerk', async () => {
    await spieleSpielen();
    server.lifecycle = 'fixed';
    server.standings = STANDINGS;
    zeigen(cup(GESPIELT, { lifecycleStatus: 'finished' }));
    await sichern();
    await fertig();
    const file = await datei();
    expect(file).not.toHaveProperty('finalStandings');
    expect(file.hints).toContain(AENDERUNG);
    expect(screen.getByText(AENDERUNG)).toBeInTheDocument();
  });

  it('Gegenbeispiel: beide „abgeschlossen“ → Endstand, kein Vermerk', async () => {
    await spieleSpielen();
    server.lifecycle = 'finished';
    server.standings = STANDINGS;
    zeigen(cup(GESPIELT, { lifecycleStatus: 'finished' }));
    await sichern();
    await fertig();
    const file = await datei();
    expect(file.finalStandings).toBeDefined();
    expect(file.hints).toEqual([NICHT_ENTHALTEN]);
    expect(screen.queryByText(AENDERUNG)).not.toBeInTheDocument();
  });

  it.each([
    ['Netzfehler', { message: 'TypeError: Failed to fetch', code: '' }, 'Der Server ist nicht erreichbar.'],
    ['Server-Fehler', { message: 'kaputt', code: 'XX000' }, 'Die Sicherung ist nicht vollständig.'],
  ])('Zustand am Server nicht lesbar (%s): keine Datei', async (_name, error, meldung) => {
    server.lifecycleError = error;
    zeigen(cup());
    await sichern();
    expect(await screen.findByText(meldung)).toBeInTheDocument();
    expect(downloads).toHaveLength(0);
  });
});

describe('@TE-013 Abruf beim Server gescheitert, ohne lokale Kopie', () => {
  it('„nicht erreichbar“ mit Taste, nicht „nicht vollständig“', async () => {
    zeigen(cup(), { get: (_id, options) => { options?.onServerOutcome?.('fehler'); return Promise.resolve(null); } });
    await sichern();
    expect(await screen.findByTestId('backup-unreachable')).toBeInTheDocument();
    expect(screen.queryByText(/nicht vollständig/)).not.toBeInTheDocument();
  });
});

describe('@TE-019 bleibt die Sicherung unvollständig, geht der Stand vom Gerät', () => {
  it('Klärungsliste nicht lesbar: keine Datei; ein Tipp sichert den Gerätestand', async () => {
    server.reviewsError = true;
    const user = userEvent.setup();
    zeigen(cup());
    await sichern(user);
    expect(await screen.findByTestId('backup-incomplete')).toHaveTextContent(OHNE_DATEI);
    expect(downloads).toHaveLength(0);
    await user.click(screen.getByTestId('backup-from-device'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await fertig();
    expect((await datei()).source).toBe('device');
    expect(screen.queryByTestId('backup-incomplete')).not.toBeInTheDocument();
  });

  it('Spielstand ändert sich in jedem Lauf: dieselbe Taste', async () => {
    let feld = 0;
    const user = userEvent.setup();
    zeigen(cup(), { get: () => Promise.resolve(cup({ [FINALE]: { field: (feld += 1) } })) });
    await sichern(user);
    expect(await screen.findByTestId('backup-stale')).toHaveTextContent(OHNE_DATEI);
    expect(screen.getByTestId('backup-stale')).not.toHaveTextContent(/Lade die Seite neu/);
    await user.click(screen.getByTestId('backup-from-device'));
    await fertig();
  });
});

describe('@TE-002 Verlängerung und Strafstöße ändern sich während des Laufs', () => {
  /** Der Server bekommt den letzten Eintrag erst nach der Sammelabfrage; das Turnierobjekt folgt. */
  async function nachgereicht(vorher: Partial<Match>, nachher: Partial<Match>): Promise<BackupFile> {
    await settle();
    const alle = [...(server.events.get(FINALE) ?? [])];
    server.events.set(FINALE, alle.slice(0, -1));
    await leeresGeraet();
    let stand = cup({ [FINALE]: vorher });
    server.nachSammelabfrage = () => {
      server.events.set(FINALE, alle);
      stand = cup({ [FINALE]: nachher });
    };
    zeigen(cup({ [FINALE]: vorher }), { get: () => Promise.resolve(stand) });
    await sichern();
    await fertig();
    const file = await datei();
    expect(entriesOf(file, FINALE)).toHaveLength(alle.length);
    return file;
  }

  it('Strafstoß: zweiter Lauf, Stand und Einträge gleich', async () => {
    await open(CTX_FINALE);
    await commands.start(FINALE, CTX_FINALE, 'leitung', KO_RULES);
    await commands.finish(FINALE, CTX_FINALE, 'leitung');
    await commands.recordShot(FINALE, CTX_FINALE, 'leitung', HEIM, true, 7);
    await commands.recordShot(FINALE, CTX_FINALE, 'leitung', GAST, true, 9);
    const stand = { scoreA: 0, scoreB: 0, matchStatus: 'paused' as const };
    const file = await nachgereicht({ ...stand, penaltyScoreA: 1, penaltyScoreB: 0 }, { ...stand, penaltyScoreA: 1, penaltyScoreB: 1 });
    expect(file.tournament.matches[2]).toMatchObject({ penaltyScoreA: 1, penaltyScoreB: 1 });
  });

  it('Tor in der Verlängerung: zweiter Lauf, Stand und Einträge gleich', async () => {
    const regeln: MatchRules = { ...KO_RULES, tiebreak: 'overtime-then-shootout', overtimeSeconds: 300 };
    await open(CTX_FINALE);
    await commands.start(FINALE, CTX_FINALE, 'leitung', regeln);
    await commands.finish(FINALE, CTX_FINALE, 'leitung');
    await commands.startSection(FINALE, CTX_FINALE, 'leitung');
    await commands.goal(FINALE, CTX_FINALE, 'leitung', HEIM, false);
    expect(h.engine.view(FINALE)?.result.state.scores[HEIM]?.overtime).toBe(1);
    const stand = { scoreA: 0, scoreB: 0, matchStatus: 'running' as const };
    const file = await nachgereicht({ ...stand, overtimeScoreA: 0, overtimeScoreB: 0 }, { ...stand, overtimeScoreA: 1, overtimeScoreB: 0 });
    expect(file.tournament.matches[2]).toMatchObject({ overtimeScoreA: 1, overtimeScoreB: 0 });
  });
});
