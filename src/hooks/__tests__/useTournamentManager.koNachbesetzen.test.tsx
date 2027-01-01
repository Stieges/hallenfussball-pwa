/**
 * @TM-251 ohne Konto: Beim Öffnen werden fehlende Sieger und Gruppenplätze nachgetragen, sonst nichts geschrieben.
 * Echter Gastspeicher (`LocalStorageRepository`), Engine, Befehle und `useTournamentManager`.
 */
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { createElement, type ReactNode } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';

const env = vi.hoisted((): { repository: unknown } => ({ repository: undefined }));
vi.mock('../../core/contexts/RepositoryContext', () => ({ useRepositories: () => ({ tournamentRepository: env.repository, isRealtimeEnabled: false }) }));
vi.mock('../useRealtimeTournament', () => ({ useRealtimeTournament: () => ({ isConnected: false, status: 'disconnected' }) }));
vi.mock('../useActorRole', () => ({ useActorRole: () => 'leitung' }));

import type { Match, Tournament } from '../../types/tournament';
import type { MatchRules } from '../../core/match';
import { RULES } from '../../core/match/client/__tests__/fixtures';
import { LocalStorageRepository } from '../../core/repositories/LocalStorageRepository';
import { pendingSlot, slotTeamId, teamSlot } from '../../core/models/matchSlot';
import { CLOUD_READ_TIMEOUT_MS } from '../../core/repositories/cloudAdoption';
import { MatchEngineContext } from '../../features/match-engine/matchEngineContextInstance';
import { sharedMatchCommands } from '../../features/match-engine/sharedMatchCommands';
import { buildValidMatches } from '../engineMatchModel';
import { readAdvancementLocalState } from '../advancementLocalState';
import { TeamIdSchema } from '../../core/models/schemas/MatchSlotSchema';
import { readKoQueue, removeFromKoQueue } from '../koResolutionQueue';
import { useTournamentManager } from '../useTournamentManager';
import { createMockMatch } from '../../test/factories';
import { testUuid, vs } from '../../test/matchSlotFixtures';
import { FC_NORD, GAST, HEIM, SV_SUED, makeScheduleEngine, scheduleTournament, settle, type ScheduleEngine } from '../../test/scheduleEngineHarness';

const KO: MatchRules = { ...RULES, sections: 1, knockout: true, tiebreak: 'shootout', overtimeSeconds: 300 };
const HF1 = testUuid(901);
const HF2 = testUuid(902);
const FINALE = testUuid(903);

const sieger = (matchId: string) => ({ kind: 'matchResult' as const, matchId, role: 'winner' as const });
const ko = (id: string, matchNumber: number, phase: Match['phase'], extra: Partial<Match>): Match =>
  createMockMatch({ id, matchNumber, group: undefined, phase, isFinal: true, matchStatus: 'scheduled', ...extra });
/** Ergebnis, das am Spiel selbst steht (ohne Einträge auf dem Gerät). */
const beendet = (scoreA: number, scoreB: number): Partial<Match> => ({ matchStatus: 'finished', scoreA, scoreB });

/** Zwei Halbfinals, das Finale wartet auf beide Sieger. */
function halbfinals(id: string, extra: { hf1?: Partial<Match>; hf2?: Partial<Match>; finale?: Partial<Match>; turnier?: Partial<Tournament> } = {}): Tournament {
  const matches = [
    ko(HF1, 20, 'semifinal', { ...vs(HEIM, GAST), ...extra.hf1 }),
    ko(HF2, 21, 'semifinal', { ...vs(FC_NORD, SV_SUED), ...extra.hf2 }),
    ko(FINALE, 22, 'final', { slotA: pendingSlot(sieger(HF1)), slotB: pendingSlot(sieger(HF2)), originA: sieger(HF1), originB: sieger(HF2), ...extra.finale }),
  ];
  return { ...scheduleTournament(), id, ownerId: 'guest', sportId: 'football-indoor', matches, ...extra.turnier };
}

const rang = (rank: number, group = 'A') => ({ kind: 'groupRank' as const, group, rank });

/** Gruppe A (FC Nord schlägt SV Süd zweimal), Finale „Erster gegen Zweiter“ noch offen. */
function gruppe(id: string, abgeschlossen: boolean, finale: Partial<Match> = {}): Tournament {
  const basis = scheduleTournament();
  const spiele = basis.matches.slice(0, 2).map((match, index) => ({ ...match, ...beendet(index === 0 ? 2 : 0, index === 0 ? 0 : 2) }));
  return {
    ...basis, id, ownerId: 'guest', sportId: 'football-indoor',
    matches: [...spiele, ko(FINALE, 22, 'final', { slotA: pendingSlot(rang(1)), slotB: pendingSlot(rang(2)), originA: rang(1), originB: rang(2), ...finale })],
    ...(abgeschlossen ? { groupCompletions: [{ groupId: 'A', ranking: [FC_NORD, SV_SUED], openRanks: [], stale: false, completedAt: '2026-03-14T12:00:00.000Z' }] } : {}),
  };
}

let lauf = 0;

describe('@TM-251 Nachtragen beim Öffnen ohne Konto', () => {
  let h: ScheduleEngine;
  let repo: LocalStorageRepository;
  let id: string;

  beforeEach(async () => {
    localStorage.clear();
    vi.stubGlobal('indexedDB', new IDBFactory());
    lauf += 1;
    id = `NB-${lauf}`;
    repo = new LocalStorageRepository({ viewer: 'guest' });
    env.repository = repo;
    h = await makeScheduleEngine('guest');
  });
  afterEach(() => {
    h.engine.stop();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  const wrapper = ({ children }: { children: ReactNode }) => createElement(MatchEngineContext.Provider, { value: h.value }, children);
  const ruhe = async () => { for (let i = 0; i < 4; i++) { await act(async () => { await settle(); }); } };
  async function oeffnen() {
    const view = renderHook(() => useTournamentManager(id), { wrapper });
    await ruhe();
    return view;
  }
  const seiten = async (matchId: string) => {
    const match = (await repo.get(id))?.matches.find((m) => m.id === matchId);
    return [match?.slotA, match?.slotB].map((slot) => (slot ? slotTeamId(slot) : undefined));
  };

  /** Alle Vormerkungen austragen (auch die Kopie im Arbeitsspeicher). */
  const vergessen = () => { removeFromKoQueue('guest', id, new Set(readKoQueue('guest', id).map((entry) => entry.eventId))); };

  /** Anpfiff, ein Heimtor, Spielende -- ohne dass ein Fenster das Turnier offen hat. */
  async function gespielt(matchId: string, bisEnde = true): Promise<void> {
    const entry = buildValidMatches((await repo.get(id))!).find((candidate) => candidate.externalId === matchId)!;
    const cmd = sharedMatchCommands(h.value);
    await h.engine.ensureMatch(entry.matchId, entry.ctx, id);
    await cmd.start(entry.matchId, entry.ctx, 'leitung', KO);
    await cmd.goal(entry.matchId, entry.ctx, 'leitung', entry.ctx.teamAId, false);
    if (bisEnde) { await cmd.finish(entry.matchId, entry.ctx, 'leitung'); }
    await settle();
  }

  it('beendete Halbfinals, Finale noch offen: Sieger stehen drin, ohne Zutun, auch nach erneutem Laden', async () => {
    await repo.save(halbfinals(id, { hf1: beendet(2, 1), hf2: beendet(0, 3) }));
    const view = await oeffnen();

    expect(await seiten(FINALE)).toEqual([HEIM, SV_SUED]);
    expect(view.result.current.tournament?.matches.find((m) => m.id === FINALE)?.slotA).toMatchObject({ teamId: HEIM });
    expect(view.result.current.tournament?.matches.find((m) => m.id === HF1)).toMatchObject({ matchStatus: 'finished', scoreA: 2, scoreB: 1 });
    expect(readKoQueue('guest', id)).toEqual([]);
    view.unmount();
    await oeffnen();
    expect(await seiten(FINALE)).toEqual([HEIM, SV_SUED]);
  });

  it('Ergebnis steht nur in den Einträgen des Geräts, Vormerkung schon ausgetragen: wird nachgetragen', async () => {
    await repo.save(halbfinals(id));
    await gespielt(HF1);
    vergessen(); // wie ein zweiter Tab: die Vormerkung ist weg, der Platz offen
    await oeffnen();

    expect(await seiten(FINALE)).toEqual([HEIM, undefined]);
  });

  it('abgeschlossene Gruppe, Platz der Finalrunde offen: wird besetzt', async () => {
    await repo.save(gruppe(id, true));
    const view = await oeffnen();

    expect(await seiten(FINALE)).toEqual([FC_NORD, SV_SUED]);
    expect(view.result.current.tournament?.matches.find((m) => m.id === FINALE)?.slotB).toMatchObject({ teamId: SV_SUED });
  });

  it('Gegenbeispiel: alle Gruppenspiele beendet, Gruppe nicht abgeschlossen: Platz bleibt offen (@TM-044)', async () => {
    await repo.save(gruppe(id, false));
    const schreiben = vi.spyOn(repo, 'updateMatches');
    await oeffnen();

    expect(await seiten(FINALE)).toEqual([undefined, undefined]);
    expect(schreiben).not.toHaveBeenCalled();
  });

  it('von Hand gesetztes Team bleibt, nur die offene Seite wird besetzt', async () => {
    await repo.save(halbfinals(id, { hf1: beendet(2, 1), hf2: beendet(0, 3), finale: { slotA: teamSlot(GAST) } }));
    await oeffnen();
    expect(await seiten(FINALE)).toEqual([GAST, SV_SUED]);
  });

  it('von Hand gesetztes Team bleibt auch bei abgeschlossener Gruppe', async () => {
    await repo.save(gruppe(id, true, { slotA: teamSlot(GAST) }));
    await oeffnen();
    expect(await seiten(FINALE)).toEqual([GAST, SV_SUED]);
  });

  it.each(['running', 'finished'] as const)('ein Folgespiel im Zustand %s bleibt, wie es ist', async (matchStatus) => {
    await repo.save(halbfinals(id, { hf1: beendet(2, 1), hf2: beendet(0, 3), finale: { slotA: teamSlot(GAST, sieger(HF1)), slotB: teamSlot(FC_NORD, sieger(HF2)), matchStatus } }));
    const schreiben = vi.spyOn(repo, 'updateMatches');
    await oeffnen();

    expect(await seiten(FINALE)).toEqual([GAST, FC_NORD]);
    expect(schreiben).not.toHaveBeenCalled();
  });

  /** Nichtantritt als Eintrag, wie am Spielplan. */
  async function nichtAngetreten(matchId: string, absent: 'B' | 'both'): Promise<void> {
    const entry = buildValidMatches((await repo.get(id))!).find((candidate) => candidate.externalId === matchId)!;
    await h.engine.ensureMatch(entry.matchId, entry.ctx, id);
    await sharedMatchCommands(h.value).forfeit(entry.matchId, entry.ctx, 'leitung', absent, { a: absent === 'B' ? 2 : 0, b: 0 });
    await settle();
    vergessen();
  }

  it('Nichtantritt eines Teams: das angetretene steht im Finale', async () => {
    await repo.save(halbfinals(id));
    await nichtAngetreten(HF1, 'B');
    await oeffnen();
    expect(await seiten(FINALE)).toEqual([HEIM, undefined]);
  });

  it('beide nicht angetreten: ohne Festlegung offen, mit „Weiterkommen festlegen“ steht das festgelegte Team da', async () => {
    await repo.save(halbfinals(id));
    await nichtAngetreten(HF1, 'both');
    const view = await oeffnen();
    expect(await seiten(FINALE)).toEqual([undefined, undefined]);

    const localState = await readAdvancementLocalState(h.value, view.result.current.tournament!, HF1);
    view.unmount();
    await repo.setAdvancement(id, { matchId: HF1, choice: { teamId: TeamIdSchema.parse(GAST) }, reason: 'Los', localState });
    // wie ein zweiter Tab: die Festlegung steht am Spiel, die Besetzung fehlt
    await repo.updateMatches(id, [{ id: FINALE, slotA: pendingSlot(sieger(HF1)) }]);
    await oeffnen();
    expect(await seiten(FINALE)).toEqual([GAST, undefined]);
  });

  it('geteilter Platz ohne Sieger: nichts nachzutragen', async () => {
    await repo.save(halbfinals(id, { hf1: { matchStatus: 'finished', forfeitAbsent: 'both', advanceShared: true, scoreA: 0, scoreB: 0 } }));
    const schreiben = vi.spyOn(repo, 'updateMatches');
    await oeffnen();
    expect(schreiben).not.toHaveBeenCalled();
  });

  it('Achtelfinale: die Sieger rücken ins Viertelfinale, spätere Runden bleiben offen', async () => {
    const [af1, af2, vf, hf] = [testUuid(911), testUuid(912), testUuid(913), testUuid(914)];
    const matches = [
      ko(af1, 30, 'roundOf16', { ...vs(HEIM, GAST), ...beendet(1, 0) }),
      ko(af2, 31, 'roundOf16', { ...vs(FC_NORD, SV_SUED), ...beendet(0, 1) }),
      ko(vf, 40, 'quarterfinal', { slotA: pendingSlot(sieger(af1)), slotB: pendingSlot(sieger(af2)) }),
      ko(hf, 50, 'semifinal', { slotA: pendingSlot(sieger(vf)), slotB: pendingSlot(sieger(testUuid(915))) }),
    ];
    await repo.save({ ...halbfinals(id), matches });
    await oeffnen();
    expect(await seiten(vf)).toEqual([HEIM, SV_SUED]);
    expect(await seiten(hf)).toEqual([undefined, undefined]);
  });

  it('unentschieden ohne Entscheidung: Platz bleibt offen, nichts vorgemerkt', async () => {
    await repo.save(halbfinals(id, { hf1: beendet(1, 1) }));
    const schreiben = vi.spyOn(repo, 'updateMatches');
    await oeffnen();

    expect(await seiten(FINALE)).toEqual([undefined, undefined]);
    expect(schreiben).not.toHaveBeenCalled();
    expect(readKoQueue('guest', id)).toEqual([]);
  });

  it('laufendes Vorgängerspiel zählt nicht', async () => {
    await repo.save(halbfinals(id));
    await gespielt(HF1, false);
    vergessen();
    const schreiben = vi.spyOn(repo, 'updateMatches');
    await oeffnen();

    expect(schreiben).not.toHaveBeenCalled();
  });

  it('abgeschlossenes Turnier: das Öffnen ändert nichts', async () => {
    await repo.save(halbfinals(id, { hf1: beendet(2, 1), turnier: { status: 'published', lifecycleStatus: 'finished' } }));
    const vorher = await repo.get(id);
    const schreiben = vi.spyOn(repo, 'updateMatches');
    await oeffnen();

    expect(schreiben).not.toHaveBeenCalled();
    expect(await repo.get(id)).toEqual(vorher);
    expect(readKoQueue('guest', id)).toEqual([]);
  });

  it('nichts offen: kein Speichern beim Öffnen, Stand und Versionsnummer gleich', async () => {
    await repo.save(halbfinals(id, { hf1: beendet(2, 1), hf2: beendet(0, 3), finale: { slotA: teamSlot(HEIM, sieger(HF1)), slotB: teamSlot(SV_SUED, sieger(HF2)) } }));
    const vorher = await repo.get(id);
    const schreiben = vi.spyOn(repo, 'updateMatches');
    await oeffnen();

    expect(schreiben).not.toHaveBeenCalled();
    expect(await repo.get(id)).toEqual(vorher);
  });

  it('beim Nachtragen bleibt die Versionsnummer gleich', async () => {
    await repo.save(halbfinals(id, { hf1: beendet(2, 1) }));
    const version = (await repo.get(id))?.version;
    await oeffnen();

    expect(await seiten(FINALE)).toEqual([HEIM, undefined]);
    expect((await repo.get(id))?.version).toBe(version);
  });

  it('mit Konto passiert beim Öffnen nichts', async () => {
    h.engine.stop();
    h = await makeScheduleEngine();
    await repo.save(halbfinals(id, { hf1: beendet(2, 1), hf2: beendet(0, 3) }));
    const schreiben = vi.spyOn(repo, 'updateMatches');
    await oeffnen();

    expect(schreiben).not.toHaveBeenCalled();
    expect(readKoQueue(h.value.accountId, id)).toEqual([]);
  });

  it('V5: antwortet der Gerätespeicher nicht, läuft es nach der Zeitgrenze weiter und der Eintrag bleibt vorgemerkt', async () => {
    await repo.save(halbfinals(id, { hf1: beendet(2, 1) }));
    const echt = repo.updateMatches.bind(repo);
    const schreiben = vi.spyOn(repo, 'updateMatches').mockImplementationOnce(() => new Promise<void>(() => undefined)).mockImplementation(echt);
    // nur die Zeitgrenze und der erste neue Versuch laufen schneller ab, alles andere in echter Zeit
    const echtTimeout = globalThis.setTimeout;
    vi.spyOn(globalThis, 'setTimeout').mockImplementation(((handler: () => void, ms?: number) =>
      echtTimeout(handler, ms === CLOUD_READ_TIMEOUT_MS || ms === 5_000 ? 400 : ms)) as typeof setTimeout);
    const view = renderHook(() => useTournamentManager(id), { wrapper });
    await waitFor(() => expect(schreiben).toHaveBeenCalledTimes(1), { timeout: 4_000 });
    expect(readKoQueue('guest', id)).toHaveLength(1);

    await waitFor(() => expect(readKoQueue('guest', id)).toEqual([]), { timeout: 4_000 });
    expect(schreiben.mock.calls.length).toBeGreaterThan(1);
    expect(await seiten(FINALE)).toEqual([HEIM, undefined]);
    view.unmount();
  });
});
