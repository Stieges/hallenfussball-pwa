/**
 * @TM-250 ohne Konto, Wettläufe rund um das Speichern der Besetzung (Review PR #858, V1 und V2): Wird währenddessen das
 * ganze Turnier aus altem Stand gespeichert oder das Turnier gewechselt, geht weder eine Besetzung noch die andere
 * Änderung verloren. Echter Gastspeicher (`LocalStorageRepository`), Engine, Befehle und `useTournamentManager`.
 */
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { createElement, type ReactNode } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';

const env = vi.hoisted((): { repository: unknown } => ({ repository: undefined }));
vi.mock('../../core/contexts/RepositoryContext', () => ({ useRepositories: () => ({ tournamentRepository: env.repository, isRealtimeEnabled: false }) }));
vi.mock('../useRealtimeTournament', () => ({ useRealtimeTournament: () => ({ isConnected: false, status: 'disconnected' }) }));
vi.mock('../useActorRole', () => ({ useActorRole: () => 'leitung' }));

import type { Match, Tournament } from '../../types/tournament';
import type { MatchRules } from '../../core/match';
import { RULES } from '../../core/match/client/__tests__/fixtures';
import { LocalStorageRepository } from '../../core/repositories/LocalStorageRepository';
import { pendingSlot, slotTeamId, teamSlot } from '../../core/models/matchSlot';
import { MatchEngineContext } from '../../features/match-engine/matchEngineContextInstance';
import { sharedMatchCommands } from '../../features/match-engine/sharedMatchCommands';
import { buildValidMatches } from '../engineMatchModel';
import { readKoQueue } from '../koResolutionQueue';
import { useTournamentManager } from '../useTournamentManager';
import { createMockMatch } from '../../test/factories';
import { testUuid, vs } from '../../test/matchSlotFixtures';
import { FC_NORD, GAST, HEIM, SV_SUED, makeScheduleEngine, scheduleTournament, settle, type ScheduleEngine } from '../../test/scheduleEngineHarness';

const KO: MatchRules = { ...RULES, sections: 1, knockout: true, tiebreak: 'shootout', overtimeSeconds: 300 };
const idsFuer = (nummer: number) => ({ vf1: testUuid(nummer * 10 + 1), vf2: testUuid(nummer * 10 + 2), hf: testUuid(nummer * 10 + 3) });

/** Zwei Viertelfinals, deren Sieger im Halbfinale aufeinandertreffen. */
function turnier(id: string, nummer: number): Tournament {
  const k = idsFuer(nummer);
  const sieger = (matchId: string) => pendingSlot({ kind: 'matchResult', matchId, role: 'winner' });
  const ko = (matchId: string, matchNumber: number, phase: Match['phase'], seiten: Partial<Match>): Match =>
    createMockMatch({ id: matchId, matchNumber, group: undefined, phase, isFinal: true, matchStatus: 'scheduled', ...seiten });
  const matches = [
    ko(k.vf1, 20, 'quarterfinal', vs(HEIM, GAST)),
    ko(k.vf2, 21, 'quarterfinal', vs(FC_NORD, SV_SUED)),
    ko(k.hf, 24, 'semifinal', { slotA: sieger(k.vf1), slotB: sieger(k.vf2) }),
  ];
  return { ...scheduleTournament(), id, ownerId: 'guest', sportId: 'football-indoor', matches };
}

let lauf = 100;

describe('Weiterrücken ohne Konto: Wettläufe beim Speichern', () => {
  let h: ScheduleEngine;
  let repo: LocalStorageRepository;
  let id: string;
  let k: ReturnType<typeof idsFuer>;

  beforeEach(async () => {
    localStorage.clear();
    vi.stubGlobal('indexedDB', new IDBFactory());
    lauf += 10;
    id = `WL-${lauf}`;
    k = idsFuer(lauf);
    repo = new LocalStorageRepository({ viewer: 'guest' });
    env.repository = repo;
    await repo.save(turnier(id, lauf));
    h = await makeScheduleEngine('guest');
  });
  afterEach(() => {
    h.engine.stop();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  const wrapper = ({ children }: { children: ReactNode }) => createElement(MatchEngineContext.Provider, { value: h.value }, children);
  const ruhe = async () => { for (let i = 0; i < 3; i++) { await act(async () => { await settle(); }); } };
  async function mount() {
    const view = renderHook(({ turnierId }: { turnierId: string }) => useTournamentManager(turnierId), { wrapper, initialProps: { turnierId: id } });
    await ruhe();
    return view;
  }

  /** Abpfiff wie im Cockpit: Anpfiff, ein Heimtor, Spielende. */
  async function abpfiff(matchId: string, turnierId = id): Promise<void> {
    const gespeichert = await repo.get(turnierId);
    const entry = gespeichert && buildValidMatches(gespeichert).find((candidate) => candidate.externalId === matchId);
    if (!entry) { throw new Error(`Spiel ${matchId} ohne Paarung`); }
    const cmd = sharedMatchCommands(h.value);
    await act(async () => {
      await h.engine.ensureMatch(entry.matchId, entry.ctx, turnierId);
      await cmd.start(entry.matchId, entry.ctx, 'leitung', KO);
      await cmd.goal(entry.matchId, entry.ctx, 'leitung', entry.ctx.teamAId, false);
      await cmd.finish(entry.matchId, entry.ctx, 'leitung');
    });
    await ruhe();
  }

  const spiel = async (matchId: string, turnierId = id) => (await repo.get(turnierId))?.matches.find((m) => m.id === matchId);
  const seiten = async (matchId: string, turnierId = id) => {
    const match = await spiel(matchId, turnierId);
    return [match?.slotA, match?.slotB].map((slot) => (slot ? slotTeamId(slot) : undefined));
  };

  /**
   * Während die Besetzung gespeichert wird, speichert die Oberfläche das ganze Turnier aus dem gezeigten Stand (`aendern`).
   * `einmal: false`: bei jedem Speichern der Besetzung erneut.
   */
  function vollSpeichernDazwischen(view: Awaited<ReturnType<typeof mount>>, aendern: (gezeigt: Tournament) => Tournament, einmal = true) {
    const echt = repo.updateMatches.bind(repo);
    let offen = true;
    return vi.spyOn(repo, 'updateMatches').mockImplementation((turnierId, updates) => {
      const gezeigt = view.result.current.tournament;
      const besetzung = echt(turnierId, updates);
      if (offen && gezeigt) {
        offen = !einmal;
        void view.result.current.saveTournamentOrThrow(aendern(gezeigt));
      }
      return besetzung;
    });
  }

  it('@TM-250 Voll-Speichern während des Speicherns der Besetzung: Team und Änderung bleiben erhalten', async () => {
    const view = await mount();
    const schreiben = vollSpeichernDazwischen(view, (t) => ({ ...t, title: 'neuer Name' }));
    await abpfiff(k.vf1);

    expect(await seiten(k.hf)).toEqual([HEIM, undefined]);
    expect((await repo.get(id))?.title).toBe('neuer Name');
    expect(view.result.current.tournament?.title).toBe('neuer Name');
    expect(view.result.current.tournament?.matches.find((m) => m.id === k.hf)?.slotA).toMatchObject({ kind: 'team', teamId: HEIM });
    expect(readKoQueue('guest', id)).toEqual([]);
    expect(schreiben).toHaveBeenCalledTimes(2);
  });

  it('@TM-250 Gegenbeispiel: dazwischen von Hand gesetzt und angepfiffen – bleibt, kein erneutes Schreiben', async () => {
    const view = await mount();
    const schreiben = vollSpeichernDazwischen(view, (t) => ({
      ...t, matches: t.matches.map((m) => (m.id === k.hf ? { ...m, slotA: teamSlot(SV_SUED), matchStatus: 'running' as const } : m)),
    }));
    await abpfiff(k.vf1);

    expect(await seiten(k.hf)).toEqual([SV_SUED, undefined]);
    expect((await spiel(k.hf))?.matchStatus).toBe('running');
    expect(readKoQueue('guest', id)).toEqual([]);
    expect(schreiben).toHaveBeenCalledTimes(1);
  });

  it('@TM-250 wird immer wieder überschrieben: kein endloses Sofort-Wiederholen, der Eintrag bleibt vorgemerkt', async () => {
    const view = await mount();
    const schreiben = vollSpeichernDazwischen(view, (t) => ({
      ...t, matches: t.matches.map((m) => (m.id === k.hf ? { ...m, slotA: pendingSlot({ kind: 'matchResult', matchId: k.vf1, role: 'winner' }) } : m)),
    }), false);
    await abpfiff(k.vf1);

    const bisher = schreiben.mock.calls.length;
    expect(bisher).toBeGreaterThan(1);
    expect(bisher).toBeLessThanOrEqual(6);
    await ruhe();
    expect(schreiben).toHaveBeenCalledTimes(bisher);
    expect(readKoQueue('guest', id)).toHaveLength(1);
  });

  it('@TM-250 Turnierwechsel während des Speicherns: nichts geht ins andere Turnier, dessen Vormerkung wird dort verarbeitet', async () => {
    const zwei = `${id}-b`;
    const k2 = idsFuer(lauf + 5);
    await repo.save(turnier(zwei, lauf + 5));
    await abpfiff(k2.vf1, zwei); // kein Fenster offen: bleibt vorgemerkt
    expect(readKoQueue('guest', zwei)).toHaveLength(1);
    const view = await mount();
    let freigeben: () => void = () => undefined;
    const sperre = new Promise<void>((resolve) => { freigeben = resolve; });
    const echt = repo.updateMatches.bind(repo);
    const ziele: string[] = [];
    vi.spyOn(repo, 'updateMatches').mockImplementation(async (turnierId, updates) => {
      ziele.push(turnierId);
      if (ziele.length === 1) { await sperre; }
      return echt(turnierId, updates);
    });
    await abpfiff(k.vf1);
    expect(ziele).toEqual([id]);

    view.rerender({ turnierId: zwei });
    await ruhe();
    freigeben();
    await ruhe();
    await ruhe();

    expect(ziele).toEqual([id, zwei]);
    expect(await seiten(k.hf)).toEqual([HEIM, undefined]);
    expect(await seiten(k2.hf, zwei)).toEqual([HEIM, undefined]);
    expect(readKoQueue('guest', zwei)).toEqual([]);
    expect(view.result.current.tournament?.id).toBe(zwei);
  });

  it('@TM-250 Turnierwechsel und Voll-Speichern zugleich: die Vormerkung des ersten Turniers bleibt, nichts davon geht ins andere', async () => {
    const zwei = `${id}-b`;
    await repo.save(turnier(zwei, lauf + 5));
    const view = await mount();
    let freigeben: () => void = () => undefined;
    const sperre = new Promise<void>((resolve) => { freigeben = resolve; });
    const echt = repo.updateMatches.bind(repo);
    const ziele: string[] = [];
    vi.spyOn(repo, 'updateMatches').mockImplementation(async (turnierId, updates) => {
      ziele.push(turnierId);
      const gezeigt = view.result.current.tournament;
      const besetzung = echt(turnierId, updates);
      if (ziele.length === 1 && gezeigt) {
        void view.result.current.saveTournamentOrThrow({ ...gezeigt, title: 'neuer Name' });
        await sperre;
      }
      return besetzung;
    });
    await abpfiff(k.vf1);

    view.rerender({ turnierId: zwei });
    await ruhe();
    freigeben();
    await ruhe();
    await ruhe();

    expect(ziele).toEqual([id]);
    expect(readKoQueue('guest', id)).toHaveLength(1);

    // beim nächsten Öffnen wird nachgeholt
    view.rerender({ turnierId: id });
    await ruhe();
    await ruhe();
    expect(await seiten(k.hf)).toEqual([HEIM, undefined]);
    expect((await repo.get(id))?.title).toBe('neuer Name');
    expect(readKoQueue('guest', id)).toEqual([]);
  });
});
