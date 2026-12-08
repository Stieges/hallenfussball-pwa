/**
 * SupabaseRepository.save() über den einen Aufruf `save_tournament` (Weg 3 PR 4, Plan `2026-12-06-speichern-in-einem-schritt.md`
 * Abschnitt 3.2, 3.4 und PR 4). Ebene [Repo]: das Repository gegen einen nachgebauten Server (`saveEinSchrittHelfer.ts`).
 * Szenarien in `docs/anforderungen/plattform/2026-09-24_fundament-gemeinsamer-stand.md`: @FU-140 (vier Ereignisse), @FU-141,
 * @FU-142, @FU-144, Gegenprobe @FU-126; berührt @FU-123, @FU-124, @FU-127, @FU-009, @TM-027.
 * Je Beispielzeile ein Test (GO-1); „Ereignis“-Zeilen: Neuladen und Tab zu schicken den Stand nach dem Neustart als gespeicherten
 * JSON-Text (frisch gelesen), Netzausfall und Sperren behalten das Objekt im Speicher.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const hoisted = vi.hoisted(() => {
  const schreibzugriffe: string[] = [];
  /** Kette, die jeden Aufruf annimmt und beim Warten das Ergebnis liefert (auch `.update().eq().eq().select()`). */
  function kette(ergebnis: unknown, name?: string): unknown {
    const p: unknown = new Proxy(function () { /* Aufruf */ }, {
      get: (_t, prop) => (prop === 'then' ? (res: (v: unknown) => unknown) => res(ergebnis) : p),
      apply: () => { if (name) { schreibzugriffe.push(name); } return p; },
    });
    return p;
  }
  const rpcMock = vi.fn();
  const getUserMock = vi.fn();
  const lesen = { matches: [] as unknown[], teams: [] as unknown[] };
  const von = (table: string) => ({
    select: () => kette({ data: table === 'matches' ? lesen.matches : table === 'teams' ? lesen.teams : [], error: null }),
    update: (..._a: unknown[]) => { schreibzugriffe.push(`${table}.update`); return kette({ data: [{ id: 'x' }], error: null }); },
    upsert: (..._a: unknown[]) => { schreibzugriffe.push(`${table}.upsert`); return kette({ data: [{ id: 'x' }], error: null }); },
    insert: (..._a: unknown[]) => { schreibzugriffe.push(`${table}.insert`); return kette({ data: [{ id: 'x' }], error: null }); },
    delete: (..._a: unknown[]) => { schreibzugriffe.push(`${table}.delete`); return kette({ data: [{ id: 'x' }], error: null }); },
  });
  const supabase = { from: von, rpc: rpcMock, auth: { getUser: getUserMock } };
  const meldung = vi.fn();
  return { schreibzugriffe, rpcMock, getUserMock, lesen, supabase, meldung };
});

vi.mock('../../../lib/supabase', () => ({ supabase: hoisted.supabase, isSupabaseConfigured: true }));
vi.mock('../../../lib/sentry', () => ({ captureFeatureError: hoisted.meldung }));

import { SupabaseRepository } from '../SupabaseRepository';
import { resetReportedOnceForTest } from '../reportOnce';
import {
  OptimisticLockError, OriginImmutableError, RepositoryError, TournamentGoneError, definitiveRejectionReason, isTransientMutationError,
} from '../../errors';
import { isAuthExpired } from '../../services/mutationQueueRetry';
import type { Tournament } from '../../models/types';
import { pendingSlot } from '../../models/matchSlot';
import { FUNKTION_FEHLT, MATCH_1, MATCH_2, TEAM_A, TEAM_B, nachgebauterServer, turnierMitVersion, type ServerStand } from './saveEinSchrittHelfer';

const { schreibzugriffe, rpcMock, getUserMock, lesen, meldung } = hoisted;

/** Der Stand am Server liegt schon vor: beide Teams und beide Spiele gibt es dort. */
function serverHatTurnier(): void {
  lesen.teams = [{ id: TEAM_A, name: 'FC Nord' }, { id: TEAM_B, name: 'SV Süd' }];
  lesen.matches = [
    { id: MATCH_1, match_status: 'scheduled', match_number: 1, team_a_id: TEAM_A, team_b_id: TEAM_B },
    { id: MATCH_2, match_status: 'scheduled', match_number: 2, team_a_id: TEAM_B, team_b_id: TEAM_A },
  ];
}

/** Zeiten ab Spiel 2 um `minuten` nach hinten (die Verschiebung von @FU-140). */
function verschoben(t: Tournament, minuten: number): Tournament {
  return { ...t, matches: t.matches.map((m) => (m.id === MATCH_2 ? { ...m, scheduledTime: new Date(new Date(m.scheduledTime ?? 0).getTime() + minuten * 60_000) } : m)) };
}

function alsGespeichertGelesen(t: Tournament): Tournament {
  return JSON.parse(JSON.stringify(t)) as Tournament;
}

beforeEach(() => {
  vi.clearAllMocks();
  schreibzugriffe.length = 0;
  resetReportedOnceForTest();
  serverHatTurnier();
  getUserMock.mockResolvedValue({ data: { user: { id: 'user-1' } } });
});
afterEach(() => { vi.unstubAllGlobals(); });

/** Letzter Aufruf der Server-Funktion: Argumente. */
function letzteArgumente(): Record<string, unknown> {
  const aufruf = rpcMock.mock.calls.at(-1);
  expect(aufruf?.[0]).toBe('save_tournament');
  return aufruf?.[1] as Record<string, unknown>;
}

describe('@FU-140 [Repo] ein schreibender Aufruf', () => {
  it('@FU-140 [Repo] neuer Weg: genau ein schreibender Aufruf trägt Versionsprüfung, Teams und Spiele', async () => {
    const stand: ServerStand = { version: 7, fingerprint: null, aufrufe: 0 };
    rpcMock.mockImplementation(nachgebauterServer(stand));

    await expect(new SupabaseRepository().save(verschoben(turnierMitVersion(7), 10))).resolves.toBe(8);

    expect(rpcMock).toHaveBeenCalledTimes(1);
    expect(schreibzugriffe, 'keine Schreibanfrage mit Inhalt auf tournaments oder matches; nur der Realtime-Anstoß (Team mit eigenem Namen), siehe @FU-105 unten').toEqual(['teams.update']);
    const args = letzteArgumente();
    expect(args.p_expected_version).toBe(7);
    expect(args.p_tournament_id).toBe('tournament-1');
    expect(args.p_must_exist).toBe(false);
    expect(args.p_tournament).not.toHaveProperty('version');
    expect((args.p_teams_changed as unknown[]).length).toBe(2);
    expect((args.p_matches_schedule as Array<{ id: string }>).map((m) => m.id).sort()).toEqual([MATCH_1, MATCH_2].sort());
    expect(typeof args.p_fingerprint).toBe('string');
  });

  it('@FU-105 [Repo] reine Änderung der Turnierzeile (Ort): nach dem Aufruf geht ein Anstoß an die Teams, damit andere Geräte neu laden (tournaments ist nicht in der Realtime-Publikation)', async () => {
    const stand: ServerStand = { version: 7, fingerprint: null, aufrufe: 0 };
    rpcMock.mockImplementation(nachgebauterServer(stand));
    const ort = { ...turnierMitVersion(7), location: { name: 'Halle Z4-1' } } as Tournament;
    await expect(new SupabaseRepository().save(ort)).resolves.toBe(8);
    expect(schreibzugriffe).toEqual(['teams.update']);
  });

  it('@FU-105 [Repo] legt der Aufruf selbst ein Team an, kommt der Anstoß vom Aufruf: kein zusätzlicher Schreibzugriff', async () => {
    const stand: ServerStand = { version: 7, fingerprint: null, aufrufe: 0 };
    rpcMock.mockImplementation(nachgebauterServer(stand));
    lesen.teams = [{ id: TEAM_A, name: 'FC Nord' }]; // Team B gibt es am Server noch nicht
    await expect(new SupabaseRepository().save(turnierMitVersion(7))).resolves.toBe(8);
    expect(schreibzugriffe).toEqual([]);
  });

  it('@FU-140 [Repo] Speichern ohne Version bleibt auf dem alten Weg (Upsert), der Aufruf wird nicht versucht', async () => {
    await expect(new SupabaseRepository().save(turnierMitVersion(null))).resolves.toBe(1);
    expect(rpcMock).not.toHaveBeenCalled();
    expect(schreibzugriffe).toContain('tournaments.upsert');
    expect(meldung, 'kein Rückfall, keine Meldung').not.toHaveBeenCalled();
  });

  it('@FU-140 [Repo] crypto.subtle fehlt (unsicherer Ursprung): alter Weg mit Meldung, kein Aufruf', async () => {
    vi.stubGlobal('crypto', {});
    await expect(new SupabaseRepository().save(turnierMitVersion(3))).resolves.toBe(4);
    expect(rpcMock).not.toHaveBeenCalled();
    expect(schreibzugriffe).toContain('tournaments.update');
    expect(meldung).toHaveBeenCalledTimes(1);
  });

  it('@FU-140 [Repo] Funktion fehlt (PGRST202): alter Weg, kein Fehlversuch, Meldung einmal je Sitzung', async () => {
    rpcMock.mockResolvedValue(FUNKTION_FEHLT);
    const repo = new SupabaseRepository();
    await expect(repo.save(turnierMitVersion(3))).resolves.toBe(4);
    await expect(repo.save(turnierMitVersion(4))).resolves.toBe(5);
    expect(schreibzugriffe.filter((s) => s === 'tournaments.update')).toHaveLength(2);
    expect(meldung, 'einmal je Sitzung, nicht je Speichern').toHaveBeenCalledTimes(1);
  });

  it('@FU-140 [Repo] Funktion fehlt (42883 toleriert): alter Weg', async () => {
    rpcMock.mockResolvedValue({ data: null, error: { code: '42883', message: 'function does not exist' } });
    await expect(new SupabaseRepository().save(turnierMitVersion(3))).resolves.toBe(4);
    expect(schreibzugriffe).toContain('tournaments.update');
  });

  it('@FU-140 [Repo] Fingerprint: gleicher Endstand ergibt dieselbe Kennung, auch wenn der Plan anders ist (Spiele schon am Server oder noch nicht)', async () => {
    const stand: ServerStand = { version: 7, fingerprint: null, aufrufe: 0 };
    rpcMock.mockImplementation(nachgebauterServer(stand));
    const repo = new SupabaseRepository();
    lesen.teams = []; lesen.matches = []; // erster Versuch: alles neu
    await repo.save(turnierMitVersion(7));
    const erste = letzteArgumente();
    serverHatTurnier(); // zweiter Versuch: alles „bestehend“
    await repo.save(turnierMitVersion(7));
    const zweite = letzteArgumente();
    expect((erste.p_teams_new as unknown[]).length).toBe(2);
    expect((zweite.p_teams_new as unknown[]).length).toBe(0);
    expect(zweite.p_fingerprint).toBe(erste.p_fingerprint);
  });

  it('@TM-027 [Repo] lokal offene Seite wird als NULL gesendet, die Besetzung am Server entscheidet die Funktion (kein Raten am Gerät)', async () => {
    const stand: ServerStand = { version: 2, fingerprint: null, aufrufe: 0 };
    rpcMock.mockImplementation(nachgebauterServer(stand));
    const offen = turnierMitVersion(2);
    const mitOffenerSeite: Tournament = {
      ...offen,
      matches: offen.matches.map((m) => (m.id === MATCH_2 ? { ...m, slotA: pendingSlot({ kind: 'groupRank', group: 'A', rank: 1 }) } : m)),
    };
    await new SupabaseRepository().save(mitOffenerSeite);
    const zeile = (letzteArgumente().p_matches_schedule as Array<Record<string, unknown>>).find((m) => m.id === MATCH_2);
    expect(zeile?.team_a_id).toBeNull();
    expect(zeile?.slot_a_source).toEqual({ kind: 'groupRank', group: 'A', rank: 1 });
  });
});

describe('@FU-140 [Repo] Antworten des Servers', () => {
  it('@FU-140 [Repo] already_applied bestätigt die Version, kein Konflikt (die Warteschlange hebt damit wartende Einträge an)', async () => {
    rpcMock.mockResolvedValue({ data: { status: 'already_applied', version: 8 }, error: null });
    await expect(new SupabaseRepository().save(turnierMitVersion(7))).resolves.toBe(8);
    expect(schreibzugriffe, 'nur der Realtime-Anstoß, kein Rückfall auf den alten Weg').toEqual(['teams.update']);
  });

  it('@FU-126 [Repo] conflict wird zu OptimisticLockError mit unverändertem Text und gilt als eindeutige Ablehnung „conflict“', async () => {
    rpcMock.mockResolvedValue({ data: { status: 'conflict', version: 9 }, error: null });
    const fehler = await new SupabaseRepository().save(turnierMitVersion(7)).catch((e: unknown) => e);
    expect(fehler).toBeInstanceOf(OptimisticLockError);
    expect((fehler as Error).message).toBe('Turnier wurde zwischenzeitlich verändert. Bitte neu laden.');
    expect(definitiveRejectionReason(fehler)).toBe('conflict');
    expect(schreibzugriffe, 'kein Rückfall auf den alten Weg bei einem echten Konflikt').toEqual([]);
  });

  it('@FU-123 [Repo] gone → TournamentGoneError (mustExist wird mitgegeben), nicht neu angelegt', async () => {
    rpcMock.mockResolvedValue({ data: { status: 'gone', version: null }, error: null });
    const fehler = await new SupabaseRepository().save(turnierMitVersion(7), { mustExist: true }).catch((e: unknown) => e);
    expect(fehler).toBeInstanceOf(TournamentGoneError);
    expect(letzteArgumente().p_must_exist).toBe(true);
    expect(definitiveRejectionReason(fehler)).toBe('tournamentGone');
  });

  it('@FU-124 [Repo] Neuanlage: der Server legt mit Version 1 an, save() liefert 1', async () => {
    rpcMock.mockResolvedValue({ data: { status: 'ok', version: 1 }, error: null });
    await expect(new SupabaseRepository().save(turnierMitVersion(2))).resolves.toBe(1);
    expect(letzteArgumente().p_must_exist).toBe(false);
  });

  it('@FU-127 [Repo] unklarer Fehler (Netz) wird wiederholt, nicht als „nicht übernommen“ gemeldet', async () => {
    rpcMock.mockResolvedValue({ data: null, error: { code: '', message: 'TypeError: Failed to fetch' } });
    const fehler = await new SupabaseRepository().save(turnierMitVersion(7)).catch((e: unknown) => e);
    expect(fehler).toBeInstanceOf(RepositoryError);
    expect(isTransientMutationError(fehler)).toBe(true);
    expect(definitiveRejectionReason(fehler)).toBeNull();
  });

  it('@FU-127 [Repo] unklarer Fehler des Servers (5xx ohne bekannten Code) ist keine endgültige Ablehnung', async () => {
    rpcMock.mockResolvedValue({ data: null, error: { code: 'XX000', message: 'internal error' } });
    const fehler = await new SupabaseRepository().save(turnierMitVersion(7)).catch((e: unknown) => e);
    expect(definitiveRejectionReason(fehler)).toBeNull();
    expect(schreibzugriffe).toEqual([]);
  });

  it.each(['40P01', '55P03'])('@FU-140 [Repo] %s (Verklemmung, Sperr-Wartezeit) → RepositoryError, zählt als Fehlversuch, nichts geschrieben', async (code) => {
    rpcMock.mockResolvedValue({ data: null, error: { code, message: 'canceling statement due to lock timeout' } });
    const fehler = await new SupabaseRepository().save(turnierMitVersion(7)).catch((e: unknown) => e);
    expect(fehler).toBeInstanceOf(RepositoryError);
    expect(isTransientMutationError(fehler), 'zählt als Fehlversuch, hängt den Kopf nicht endlos').toBe(false);
    expect(definitiveRejectionReason(fehler), 'wird wiederholt, nicht sofort abgelegt').toBeNull();
    expect(schreibzugriffe).toEqual([]);
  });

  it('@FU-140 [Repo] 57014 (Zeitgrenze) zählt als Fehlversuch, auch wenn der Ursprungsfehler „statement timeout“ trägt', async () => {
    rpcMock.mockResolvedValue({ data: null, error: { code: '57014', message: 'canceling statement due to statement timeout' } });
    const fehler = await new SupabaseRepository().save(turnierMitVersion(7)).catch((e: unknown) => e);
    expect(fehler).toBeInstanceOf(RepositoryError);
    expect((fehler as RepositoryError).originalError, 'kein Ursprungsfehler, dessen Text als Netzfehler gälte').toBeUndefined();
    expect(isTransientMutationError(fehler)).toBe(false);
    expect(definitiveRejectionReason(fehler)).toBeNull();
  });

  it('@FU-140 [Repo] 42501 (kein EXECUTE-Recht): Fehler, kein Rückfall auf den alten Weg', async () => {
    rpcMock.mockResolvedValue({ data: null, error: { code: '42501', message: 'permission denied for function save_tournament' } });
    const fehler = await new SupabaseRepository().save(turnierMitVersion(7)).catch((e: unknown) => e);
    expect(fehler).toBeInstanceOf(RepositoryError);
    expect(schreibzugriffe, 'der alte Weg wird nicht versucht').toEqual([]);
    expect(meldung).not.toHaveBeenCalled();
  });

  it('@FU-009 [Repo] 401 (PGRST301) aus der Funktion hält die Warteschlange an (Anmeldung abgelaufen)', async () => {
    rpcMock.mockResolvedValue({ data: null, error: { code: 'PGRST301', message: 'JWT expired' } });
    const fehler = await new SupabaseRepository().save(turnierMitVersion(7)).catch((e: unknown) => e);
    expect(isAuthExpired(fehler)).toBe(true);
  });

  it('@FU-140 [Repo] 55000 TOURNAMENT_FINISHED aus der Funktion bleibt erkennbar: „nicht übernommen – Turnier ist abgeschlossen“', async () => {
    rpcMock.mockResolvedValue({ data: null, error: { code: '55000', message: 'TOURNAMENT_FINISHED: Turnier ist abgeschlossen (Turnier tournament-1).' } });
    const fehler = await new SupabaseRepository().save(turnierMitVersion(7)).catch((e: unknown) => e);
    expect(definitiveRejectionReason(fehler)).toBe('tournamentFinished');
    expect(schreibzugriffe).toEqual([]);
  });

  it('@FU-140 [Repo] P0001 (Zählabweichung, nichts geschrieben) wird als Fehlversuch gewertet und wiederholt, nicht als endgültige Ablehnung', async () => {
    rpcMock.mockResolvedValue({ data: null, error: { code: 'P0001', message: 'save_tournament: 0 von 1 Spielen geaendert (0 Zeilen: keine Berechtigung?)' } });
    const fehler = await new SupabaseRepository().save(turnierMitVersion(7)).catch((e: unknown) => e);
    expect(fehler).toBeInstanceOf(RepositoryError);
    expect(definitiveRejectionReason(fehler)).toBeNull();
    expect(isTransientMutationError(fehler)).toBe(false);
  });

  it('@FU-140 [Repo] HF002 mit Spiel-Kennung im Text → OriginImmutableError mit dieser Kennung (Herkunft origin_a/origin_b)', async () => {
    rpcMock.mockResolvedValue({ data: null, error: { code: 'HF002', message: `Herkunft eines Platzes ist unveraenderlich (Spiel ${MATCH_2}, Seite A)` } });
    const fehler = await new SupabaseRepository().save(turnierMitVersion(7)).catch((e: unknown) => e);
    expect(fehler).toBeInstanceOf(OriginImmutableError);
    expect((fehler as OriginImmutableError).matchId).toBe(MATCH_2);
    expect(definitiveRejectionReason(fehler)).toBe('invalidValue');
  });

  it('@FU-140 [Repo] HF002 ohne UUID in message → invalidValue ohne Spielbezug', async () => {
    rpcMock.mockResolvedValue({ data: null, error: { code: 'HF002', message: 'Herkunft eines Platzes ist unveraenderlich' } });
    const fehler = await new SupabaseRepository().save(turnierMitVersion(7)).catch((e: unknown) => e);
    expect(fehler).not.toBeInstanceOf(OriginImmutableError);
    expect(fehler).toBeInstanceOf(RepositoryError);
    expect(definitiveRejectionReason(fehler)).toBe('invalidValue');
  });

  it.each([
    ['Spiel 1 auf Feld 1', 'es schon angepfiffen ist'],
    ['Spiel 9 auf Feld 2', 'die neue Uhrzeit in der Vergangenheit liegt'],
  ])('@FU-144 [Repo] Beispielzeile „%s“, weil %s: HF005 lehnt ab → nichts übernommen, „nicht übernommen“ (ungültiger Wert), kein Teilschreiben', async (_spiel, _grund) => {
    rpcMock.mockResolvedValue({ data: null, error: { code: 'HF005', message: `Uhrzeit nicht angenommen (Spiel ${MATCH_1})` } });
    const fehler = await new SupabaseRepository().save(verschoben(turnierMitVersion(7), 10)).catch((e: unknown) => e);
    expect(fehler).toBeInstanceOf(RepositoryError);
    expect(definitiveRejectionReason(fehler)).toBe('invalidValue');
    expect(schreibzugriffe, 'es gibt keinen zweiten Schreibversuch, der „den Rest“ doch übernimmt').toEqual([]);
    expect(rpcMock).toHaveBeenCalledTimes(1);
  });
});

describe('@FU-140 @FU-142 @FU-141 [Repo] Antwort verloren, danach weiter', () => {
  const ereignisse: Array<[string, (t: Tournament) => Tournament]> = [
    ['Ollis Seite neu geladen wird', alsGespeichertGelesen],
    ['Ollis Tab geschlossen und die App neu geöffnet wird', alsGespeichertGelesen],
    ['Ollis Netz für 5 Sekunden ausfällt', (t) => t],
    ['Ollis Gerät gesperrt und wieder entsperrt wird', (t) => t],
  ];

  it.each(ereignisse)('@FU-140 [Repo] Beispielzeile „%s“: der Server hat gespeichert, die Antwort ging verloren – der zweite Versuch erkennt den eigenen Stand (kein Konflikt, Version bleibt n+1)', async (_ereignis, nachEreignis) => {
    const stand: ServerStand = { version: 7, fingerprint: null, aufrufe: 0 };
    rpcMock.mockImplementation(nachgebauterServer(stand, 1));
    const repo = new SupabaseRepository();
    const stapel = verschoben(turnierMitVersion(7), 10);

    const erster = await repo.save(stapel).catch((e: unknown) => e);
    expect(isTransientMutationError(erster), 'verlorene Antwort = Netzfehler, wird wiederholt').toBe(true);
    expect(stand.version, 'der Server hat gespeichert').toBe(8);

    await expect(repo.save(nachEreignis(stapel))).resolves.toBe(8);
    expect(stand.version, 'nichts doppelt gespeichert').toBe(8);
  });

  it.each([
    ['Ollis Seite neu geladen wird', alsGespeichertGelesen],
    ['Ollis Netz für 5 Sekunden ausfällt', (t: Tournament) => t],
  ])('@FU-142 [Repo] Beispielzeile „%s“, bevor Ollis Gerät die Antwort bekommen hat: der zweite Versuch trägt dieselbe Kennung und liefert n+1', async (_ereignis, nachEreignis) => {
    const stand: ServerStand = { version: 7, fingerprint: null, aufrufe: 0 };
    rpcMock.mockImplementation(nachgebauterServer(stand, 1));
    const repo = new SupabaseRepository();
    const stapel = verschoben(turnierMitVersion(7), 10);
    await repo.save(stapel).catch(() => undefined);
    await expect(repo.save(nachEreignis(stapel))).resolves.toBe(8);
    const kennungen = rpcMock.mock.calls.map((c) => (c[1] as { p_fingerprint: string }).p_fingerprint);
    expect(kennungen[1]).toBe(kennungen[0]);
  });

  it.each([
    ['Spiel 17 auf Feld 2 zusätzlich um 5 Minuten nach hinten', (t: Tournament) => verschoben(t, 5)],
    ['Spiel 18 von Feld 1 auf Feld 2 gelegt', (t: Tournament) => ({ ...t, matches: t.matches.map((m) => (m.id === MATCH_1 ? { ...m, field: 2 } : m)) })],
  ])('@FU-141 [Repo] Beispielzeile „%s“: nach verlorener Antwort kommt die weitere Änderung an (Basis n+1 aus der Antwort), kein Konflikt', async (_aenderung, weitere) => {
    const stand: ServerStand = { version: 7, fingerprint: null, aufrufe: 0 };
    rpcMock.mockImplementation(nachgebauterServer(stand, 1));
    const repo = new SupabaseRepository();
    const ersteAenderung = verschoben(turnierMitVersion(7), 10);
    await repo.save(ersteAenderung).catch(() => undefined);
    expect(stand.version).toBe(8);

    // Die echte Kette: Neuversuch des ersten Eintrags → already_applied bestätigt die Version (n+1) …
    const bestaetigt = await repo.save(ersteAenderung);
    expect(bestaetigt, 'already_applied liefert die Version, kein Fehler').toBe(8);
    expect(stand.version, 'der Neuversuch hat nichts doppelt gespeichert').toBe(8);

    // … die Warteschlange hebt den wartenden Eintrag auf diese Version (PR 3, rebasePending), dann geht er durch
    const zweite = { ...weitere(ersteAenderung), version: bestaetigt };
    await expect(repo.save(zweite)).resolves.toBe(9);
    expect(stand.version, 'beide Änderungen am Server, Version n+2').toBe(9);
  });

  it('@FU-126 [Repo] Gegenprobe: hat ein anderes Gerät inzwischen gespeichert (andere Version, andere Kennung), bleibt es ein Konflikt', async () => {
    const stand: ServerStand = { version: 7, fingerprint: null, aufrufe: 0 };
    rpcMock.mockImplementation(nachgebauterServer(stand, 1));
    const repo = new SupabaseRepository();
    const stapel = verschoben(turnierMitVersion(7), 10);
    await repo.save(stapel).catch(() => undefined);
    stand.version = 9; stand.fingerprint = 'fremd'; // Maria hat zweimal gespeichert
    const fehler = await repo.save(stapel).catch((e: unknown) => e);
    expect(fehler).toBeInstanceOf(OptimisticLockError);
  });
});
