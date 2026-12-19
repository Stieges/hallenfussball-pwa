/**
 * Weg 3, PR 3 (Auflage A1, Befund C-SPEICHERN-ABBRUCH-MITTENDRIN-FALSCHER-KONFLIKT): Reißt die Übertragung einer Speicherung
 * mittendrin ab (Seite neu geladen, Tab zu, Netz weg, Gerät gesperrt), hat der Server sie womöglich schon übernommen. Arbeitet
 * die Leitung weiter, darf die neue Änderung nicht in den schon versuchten Eintrag hineinwandern: sonst bekommt dessen Nutzlast
 * einen anderen Fingerprint, der zweite Versuch trifft auf die Version n+1 und die App meldet fälschlich „auf einem anderen
 * Gerät geändert“. Stattdessen bleibt der versuchte Eintrag unverändert (der Server erkennt ihn als „schon übernommen“ und
 * meldet seine Version), die neue Änderung wird angehängt und ihre Basis auf n+1 angehoben.
 *
 * Gherkin (Record plattform/2026-09-24_fundament-gemeinsamer-stand.md):
 * - @FU-141 „Geht nach einem übernommenen Speichern die Antwort verloren, kommen auch die nächsten Änderungen an“ (zwei
 *   Beispielzeilen: Spiel 17 +5 Minuten, Spiel 18 von Feld 1 auf Feld 2), Bau PR 3 und PR 4
 * - @FU-140 „Reißt die Übertragung … mittendrin ab, kommt sie danach vollständig an“ (vier Beispielzeilen; Ereignis in
 *   Ollis Alltag: Seite neu geladen / Tab geschlossen / Netz 5 s weg / Gerät gesperrt), „Ollis Gerät zeigt weder ‚auf einem
 *   anderen Gerät geändert‘ noch ‚nicht übernommen‘“
 * - @FU-110 Zwei Änderungen kurz nacheinander am selben Gerät kommen beide an
 * - @FU-122 Was beim Neustart noch nicht übertragen war, geht danach raus
 * - @FU-010 Wiederholte Übertragung erzeugt keinen zweiten Eintrag
 * - „Planregel A1“ (Plan 3.3, kein eigenes Szenario): unversuchte Einträge fassen sich zusammen, höchstens zwei je Turnier
 * - @FU-142 (eigener Stand wird erkannt) ist hier nur teilweise gedeckt (Queue); der Server-Teil liegt bei PR 2/PR 4
 *
 * Ebene [Queue] = Vitest an der echten MutationQueue mit nachgebautem Server (Wiedererkennen wie im SQL: Version = Basis + 1 und gleiche Kennung;
 * die SQL-Seite ist PR 2, der App-Schreibweg PR 4).
 */
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Tournament } from '../../models/types';
import { OptimisticLockError } from '../../errors';
import { createMockTeams, createMockTournament } from '../../../test/factories';
import { testTeamSlot } from '../../../test/matchSlotFixtures';

vi.mock('../../../lib/sentry', () => ({ captureFeatureError: vi.fn() }));
vi.mock('../../../lib/supabase', () => ({ isSupabaseConfigured: false, supabase: null }));
vi.mock('../../match/client/guestEngineEntries', () => ({ hasGuestEngineEntries: vi.fn(async () => false) }));

const QUEUE_KEY = 'mutation_queue_v1';

class MapStorage {
  private readonly data = new Map<string, string>();
  get length(): number { return this.data.size; }
  clear(): void { this.data.clear(); }
  getItem(key: string): string | null { return this.data.get(key) ?? null; }
  key(index: number): string | null { return [...this.data.keys()][index] ?? null; }
  removeItem(key: string): void { this.data.delete(key); }
  setItem(key: string, value: string): void { this.data.set(key, String(value)); }
}

function setOnline(value: boolean): void {
  Object.defineProperty(globalThis, 'navigator', { value: { onLine: value }, configurable: true, writable: true });
}

async function loadQueueModule(storage: MapStorage) {
  vi.resetModules();
  vi.stubGlobal('window', Object.assign(new EventTarget(), { localStorage: storage, sessionStorage: storage }));
  const { MutationQueue } = await import('../MutationQueue');
  return MutationQueue;
}

async function flush(): Promise<void> {
  for (let i = 0; i < 20; i++) { await new Promise<void>((resolve) => setTimeout(resolve, 0)); }
}

/** Zeitplan-Teil der Nutzlast: Spiel, Feld, Anstoß – das, was die Verschiebungen ändern. */
const kennung = (t: Tournament): string => `${t.title}|${String(t.version)}|${JSON.stringify(t.matches.map((m) => [m.id, m.field, new Date(m.scheduledTime ?? 0).toISOString()]))}`; // Date oder (nach dem Neustart) ISO-Text

/**
 * Server wie im SQL (`already_applied`): nur bei aktueller Version = Basis + 1 und gleicher, nicht geleerter Kennung; sonst
 * Versionsprüfung mit `OptimisticLockError`. Ein geplanter Verlust der Antwort wird nur bei einer echten Übernahme verbraucht.
 */
function nachgebauterServer(ausgang: Tournament = mitTitel('Hallen-Cup Ost')) {
  const server = { version: 1, titel: ausgang.title, stand: ausgang, uebernommen: 0, letzteKennung: null as string | null, antwortVerlieren: [] as Array<() => Error> };
  const save = vi.fn(async (payload: Tournament): Promise<number> => {
    const fingerprint = kennung(payload);
    if (server.version === (payload.version ?? 0) + 1 && server.letzteKennung === fingerprint) { return server.version; } // already_applied
    if (payload.version !== server.version) { throw new OptimisticLockError('Turnier wurde inzwischen auf einem anderen Gerät geändert'); }
    server.version += 1;
    server.titel = payload.title;
    server.stand = payload;
    server.uebernommen += 1;
    server.letzteKennung = fingerprint;
    const verlieren = server.antwortVerlieren.shift();
    if (verlieren) { throw verlieren(); } // der Server hat übernommen, die Antwort kommt nicht an
    return server.version;
  });
  return { server, save };
}

const netzweg = () => new TypeError('Failed to fetch');
const gesperrt = () => Object.assign(new Error('The operation was aborted'), { name: 'AbortError' });

const DAY = '2026-11-28';
const at = (hhmm: string) => new Date(`${DAY}T${hhmm}:00`);
function spiel(nr: number, field: number, hhmm: string): Tournament['matches'][number] {
  const teams = createMockTeams(4, 1);
  return { id: `m${String(nr)}`, round: 1, field, matchNumber: nr, slotA: testTeamSlot(teams[0].id), slotB: testTeamSlot(teams[1].id), scheduledTime: at(hhmm) };
}
/** Stand nach Ollis Verschiebung um 10 Minuten (A): Spiel 17 um 15:40 und Spiel 18 um 15:50, beide auf Feld 1. */
const mitTitel = (titel: string): Tournament => createMockTournament({ id: 'hallencup-ost', title: titel, serverVersion: 1, numberOfFields: 2, matches: [spiel(17, 1, '15:40'), spiel(18, 1, '15:50')] });
const weitere: Record<string, (t: Tournament) => Tournament> = {
  'Spiel 17 auf Feld 2 zusätzlich um 5 Minuten nach hinten': (t) => ({ ...t, title: 'B', matches: t.matches.map((m) => (m.matchNumber === 17 ? { ...m, field: 2, scheduledTime: at('15:45') } : m)) }),
  'Spiel 18 von Feld 1 auf Feld 2 gelegt': (t) => ({ ...t, title: 'B', matches: t.matches.map((m) => (m.matchNumber === 18 ? { ...m, field: 2 } : m)) }),
};
const titelB = (t: Tournament): Tournament => ({ ...t, title: 'B: weitergearbeitet' });
const localRepo = () => ({ get: vi.fn(async () => null), confirmUpload: vi.fn(async () => undefined) });
const gespeichert = (storage: MapStorage): Array<{ id: string; type: string; payload: Tournament; attempted?: boolean }> =>
  JSON.parse(storage.getItem(QUEUE_KEY) ?? '[]') as Array<{ id: string; type: string; payload: Tournament; attempted?: boolean }>;

describe('Weg 3 PR 3: versuchte Einträge werden nicht zusammengefasst (@FU-140, A1)', () => {
  beforeEach(() => { vi.spyOn(console, 'warn').mockImplementation(() => undefined); setOnline(true); });
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  /** Gemeinsamer Ablauf: A geht zum Server, Antwort geht verloren (`fehler`), Olli ändert weiter (B), danach wieder Netz. */
  async function verlorenUndWeitergearbeitet(fehler: () => Error, aenderung: (t: Tournament) => Tournament = titelB) {
    const storage = new MapStorage();
    const MutationQueue = await loadQueueModule(storage);
    const { server, save } = nachgebauterServer();
    server.antwortVerlieren.push(fehler);
    const queue = new MutationQueue({ save } as never, localRepo() as never);
    queue.enqueue('SAVE_TOURNAMENT', mitTitel('A: Zeiten verschoben'));
    await flush();
    setOnline(false);
    queue.enqueue('SAVE_TOURNAMENT', aenderung(mitTitel('A: Zeiten verschoben')));
    const wartend = queue.getPendingCount();
    setOnline(true);
    await queue.process();
    await flush();
    const ergebnis = { wartend, failed: queue.getFailedCount(), pendingEnde: queue.getPendingCount(), server, save };
    queue.dispose();
    return ergebnis;
  }

  it.each([
    ['@FU-140 [Queue] Beispielzeile „Ollis Netz für 5 Sekunden ausfällt“: die Weiterarbeit wird angehängt, nichts landet als Konflikt', netzweg],
    ['@FU-140 [Queue] Beispielzeile „Ollis Gerät gesperrt und wieder entsperrt wird“: die Weiterarbeit wird angehängt, nichts landet als Konflikt', gesperrt],
  ])('%s', async (_titel, fehler) => {
    const r = await verlorenUndWeitergearbeitet(fehler);
    expect(r.wartend).toBe(2); // A bleibt unverändert stehen, B wird angehängt
    expect(r.failed).toBe(0); // weder „anderes Gerät“ noch „nicht übernommen“
    expect(r.pendingEnde).toBe(0);
    expect(r.server.titel).toBe('B: weitergearbeitet');
    expect(r.server.version).toBe(3);
  });

  it.each(Object.entries(weitere))('@FU-141 [Queue] Beispielzeile „%s“: beide Änderungen stehen am Server, keine Meldung', async (_zeile, aenderung) => {
    const r = await verlorenUndWeitergearbeitet(netzweg, aenderung);
    const stand = r.server.stand.matches.map((m) => [m.matchNumber, m.field, String(m.scheduledTime)]);
    expect(r.wartend).toBe(2); // A (übernommen, Antwort verloren) bleibt unverändert, die weitere Änderung wird angehängt
    expect(r.failed).toBe(0); // weder „auf einem anderen Gerät geändert“ noch „nicht übernommen“
    expect(r.pendingEnde).toBe(0);
    expect(r.server.uebernommen).toBe(2); // beide Änderungen, jede einmal
    expect(r.server.version).toBe(3);
    // die Verschiebung um 10 Minuten (A) ist nicht verloren: in beiden Zeilen steht die weitere Änderung auf dem Stand von A
    expect(stand).toEqual(aenderung(mitTitel('A')).matches.map((m) => [m.matchNumber, m.field, String(m.scheduledTime)]));
  });

  it('@FU-010 [Queue] wiederholte Übertragung: der Server übernimmt einmal, das Gerät zeigt nichts Wartendes und nichts Gescheitertes', async () => {
    const storage = new MapStorage();
    const MutationQueue = await loadQueueModule(storage);
    const { server, save } = nachgebauterServer();
    server.antwortVerlieren.push(netzweg);
    const queue = new MutationQueue({ save } as never, localRepo() as never);
    queue.enqueue('SAVE_TOURNAMENT', mitTitel('A: Zeiten verschoben'));
    await flush();
    await queue.process(); // erneute Übertragung desselben Eintrags
    await flush();
    expect(save).toHaveBeenCalledTimes(2);
    expect(server.uebernommen).toBe(1);
    expect(server.version).toBe(2);
    expect(queue.getPendingCount()).toBe(0);
    expect(queue.getFailedCount()).toBe(0);
    queue.dispose();
  });

  it('@FU-140 [Queue] Beispielzeile „Ollis Seite neu geladen wird“: die Marke „versucht“ steht vor dem Senden im Speicher und übersteht den Neustart', async () => {
    const storage = new MapStorage();
    const MutationQueue = await loadQueueModule(storage);
    const { server, save } = nachgebauterServer();
    let antwortOffen = false;
    const haengt = vi.fn(async (payload: Tournament) => { antwortOffen = true; await save(payload); return await new Promise<number>(() => undefined); });
    const vorher = new MutationQueue({ save: haengt } as never, localRepo() as never);
    vorher.enqueue('SAVE_TOURNAMENT', mitTitel('A: Zeiten verschoben'));
    await flush();
    expect(antwortOffen).toBe(true);
    expect(gespeichert(storage).map((e) => e.attempted)).toEqual([true]); // vor dem Senden gespeichert
    vorher.dispose(); // Seite neu geladen: die Antwort kommt nie an

    const nachher = new MutationQueue({ save } as never, localRepo() as never);
    nachher.enqueue('SAVE_TOURNAMENT', mitTitel('B: weitergearbeitet'));
    expect(nachher.getPendingCount()).toBe(2); // A (versucht, aus dem Speicher) + B angehängt
    await nachher.process();
    await flush();
    expect(nachher.getFailedCount()).toBe(0);
    expect(server.titel).toBe('B: weitergearbeitet');
    nachher.dispose();
  });

  it('@FU-140 [Queue] Beispielzeile „Ollis Tab geschlossen und die App neu geöffnet wird“: ohne Netz weitergearbeitet, danach kommen beide an', async () => {
    const storage = new MapStorage();
    const MutationQueue = await loadQueueModule(storage);
    const { server, save } = nachgebauterServer();
    server.antwortVerlieren.push(netzweg);
    const vorher = new MutationQueue({ save } as never, localRepo() as never);
    vorher.enqueue('SAVE_TOURNAMENT', mitTitel('A: Zeiten verschoben'));
    await flush();
    vorher.dispose(); // Tab zu

    setOnline(false); // App wird ohne Netz neu geöffnet, Olli ändert weiter
    const nachher = new MutationQueue({ save } as never, localRepo() as never);
    nachher.enqueue('SAVE_TOURNAMENT', mitTitel('B: weitergearbeitet'));
    expect(gespeichert(storage).map((e) => [e.payload.title, e.attempted === true])).toEqual([['A: Zeiten verschoben', true], ['B: weitergearbeitet', false]]);
    setOnline(true);
    await nachher.process();
    await flush();
    expect(nachher.getFailedCount()).toBe(0);
    expect(server.version).toBe(3);
    nachher.dispose();
  });

  it('@FU-140 @FU-110 [Queue] nach „ok“ des ersten Eintrags steht die Basis des zweiten auf n+1', async () => {
    const storage = new MapStorage();
    const MutationQueue = await loadQueueModule(storage);
    const { save } = nachgebauterServer();
    let ersteAntwort!: (version: number) => void;
    const erster = new Promise<number>((resolve) => { ersteAntwort = resolve; });
    const bearbeitet = vi.fn(async (payload: Tournament) => (bearbeitet.mock.calls.length === 1 ? await erster : await save(payload)));
    const queue = new MutationQueue({ save: bearbeitet } as never, localRepo() as never);
    queue.enqueue('SAVE_TOURNAMENT', mitTitel('A: Zeiten verschoben'));
    await flush();
    queue.enqueue('SAVE_TOURNAMENT', mitTitel('B: weitergearbeitet')); // während A unterwegs ist
    expect(queue.getPendingCount()).toBe(2);
    ersteAntwort(2);
    await flush();
    expect(bearbeitet.mock.calls.map(([t]) => [t.title, t.version])).toEqual([['A: Zeiten verschoben', 1], ['B: weitergearbeitet', 2]]);
    queue.dispose();
  });

  it('@FU-140 @FU-110 [Queue] nach „already_applied“ des ersten Eintrags steht die Basis des zweiten auf n+1 (teilweise @FU-142: eigener Stand erkannt)', async () => {
    const r = await verlorenUndWeitergearbeitet(netzweg);
    expect(r.save.mock.calls.map(([t]) => [t.title, t.version])).toEqual([
      ['A: Zeiten verschoben', 1], // erster Versuch, Antwort verloren
      ['A: Zeiten verschoben', 1], // zweiter Versuch: schon übernommen, Version 2 aus der Antwort
      ['B: weitergearbeitet', 2], // angehoben von 1 auf 2
    ]);
  });

  it('@FU-122 [Queue] ein Eintrag im alten Format (Fixture, ohne Marke) gilt als unversucht und wird gesendet', async () => {
    const storage = new MapStorage();
    storage.setItem(QUEUE_KEY, readFileSync(new URL('./fixtures/queue-save-tournament-altes-format.json', import.meta.url), 'utf8'));
    const MutationQueue = await loadQueueModule(storage);
    const { server, save } = nachgebauterServer();
    const queue = new MutationQueue({ save } as never, localRepo() as never);
    expect(queue.getPendingCount()).toBe(1);
    await queue.process();
    await flush();
    expect(save).toHaveBeenCalledTimes(1);
    expect(server.titel).toBe('Hallen-Cup Ost');
    expect(queue.getPendingCount()).toBe(0);
    expect(queue.getFailedCount()).toBe(0);
    queue.dispose();
  });

  it('Planregel A1 [Queue] unversuchte Einträge fassen sich weiter zusammen (ein Eintrag; auch der aus dem alten Format)', async () => {
    const storage = new MapStorage();
    storage.setItem(QUEUE_KEY, readFileSync(new URL('./fixtures/queue-save-tournament-altes-format.json', import.meta.url), 'utf8'));
    const MutationQueue = await loadQueueModule(storage);
    setOnline(false);
    const queue = new MutationQueue({ save: vi.fn() } as never, localRepo() as never);
    queue.enqueue('SAVE_TOURNAMENT', mitTitel('B'));
    queue.enqueue('SAVE_TOURNAMENT', mitTitel('C'));
    expect(queue.getPendingCount()).toBe(1);
    expect(gespeichert(storage).map((e) => e.payload.title)).toEqual(['C']);
    queue.dispose();
  });

  it('Planregel A1 [Queue] höchstens zwei Einträge je Turnier warten: hinter dem versuchten fassen sich weitere zusammen', async () => {
    const storage = new MapStorage();
    const MutationQueue = await loadQueueModule(storage);
    const { server, save } = nachgebauterServer();
    server.antwortVerlieren.push(netzweg);
    const queue = new MutationQueue({ save } as never, localRepo() as never);
    queue.enqueue('SAVE_TOURNAMENT', mitTitel('A: Zeiten verschoben'));
    await flush();
    setOnline(false);
    queue.enqueue('SAVE_TOURNAMENT', mitTitel('B'));
    queue.enqueue('SAVE_TOURNAMENT', mitTitel('C'));
    queue.enqueue('SAVE_TOURNAMENT', mitTitel('D'));
    expect(queue.getPendingCount()).toBe(2);
    expect(gespeichert(storage).map((e) => e.payload.title)).toEqual(['A: Zeiten verschoben', 'D']);
    queue.dispose();
  });
});
