/**
 * SupabaseRepository.updateMatches() — Fixrunde 1 (A4 Review, Risiko 4,
 * `.superpowers/sdd/2026-09-25-oktober-fundament-helfer/task-A4-review.md`)
 *
 * Root cause: `.update(...).eq('id').eq('tournament_id')` ran WITHOUT `.select()` and only
 * evaluated `error`. If RLS (`matches_update_v3`, `has_tournament_permission(...,
 * 'writeMatchData')`) filters the row away, PostgREST returns `error: null` with 0 affected
 * rows -- NOT a Postgres error. The mutation was therefore silently treated as successful even
 * though nothing was written, and never reached the MutationQueue's retry/dead-letter path (so
 * the user never saw it as failed either, defeating the whole point of A4/C-SYNC's failed-list).
 *
 * Fix: same pattern already used by `save()`'s per-match update loop (A2 Fixrunde 1, M3) and by
 * the teams/matches delete-count check (R5-H1) -- add `.select('id')` and treat 0 returned rows
 * as an error. Deliberately ONLY for the `matches` update, NOT for the `tournaments` timestamp
 * update in the same method: a collaborator/helper has `writeMatchData` but not necessarily any
 * write right on `tournaments`, so a 0-row check there would misclassify every helper edit as
 * failed.
 *
 * Both directions, each test RED first (against the pre-fix code, which only checked `error`):
 * a mock that updates 0 match rows must throw; a mock that updates 1 row must succeed.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { MatchUpdate } from '../../models/types';
import { teamSlot, pendingSlot } from '../../models/matchSlot';
import { testUuid } from '../../../test/testIds';

// ============================================================================
// MOCKS
// ============================================================================

const hoisted = vi.hoisted(() => {
  // teams: select(id, name).eq(tournament_id) -- team-name -> id mapping, empty is fine here.
  const teamsSelectEqMock = vi.fn().mockResolvedValue({ data: [], error: null });
  const teamsSelectMock = vi.fn(() => ({ eq: teamsSelectEqMock }));

  // matches: update(...).eq('id').eq('tournament_id').select('id') -- the new `.select()`.
  const matchesUpdateSelectMock = vi.fn();
  const matchesUpdateEqTournamentMock = vi.fn(() => ({ select: matchesUpdateSelectMock }));
  const matchesUpdateEqIdMock = vi.fn((_col: string, _val: string) => ({ eq: matchesUpdateEqTournamentMock }));
  const matchesUpdateMock = vi.fn(() => ({ eq: matchesUpdateEqIdMock }));

  // matches: select('id, team_a_id, team_b_id').eq('tournament_id').in('id', ids) -- A-03 (M3): Cloud-Besetzung lesen
  const matchesSelectInMock = vi.fn();
  const matchesSelectEqMock = vi.fn(() => ({ in: matchesSelectInMock }));
  const matchesSelectMock = vi.fn((_cols: string) => ({ eq: matchesSelectEqMock }));

  // tournaments: update(...).eq('id').select('id') -- unchanged, no .select()-based row check
  // added here (deliberately, see file doc).
  const tournamentsUpdateSelectMock = vi.fn().mockResolvedValue({ data: [], error: null });
  const tournamentsUpdateEqMock = vi.fn(() => ({ select: tournamentsUpdateSelectMock }));
  const tournamentsUpdateMock = vi.fn(() => ({ eq: tournamentsUpdateEqMock }));

  const fromMock = vi.fn((table: string) => {
    if (table === 'teams') {
      return { select: teamsSelectMock };
    }
    if (table === 'matches') {
      return { update: matchesUpdateMock, select: matchesSelectMock };
    }
    if (table === 'tournaments') {
      return { update: tournamentsUpdateMock };
    }
    throw new Error(`unexpected table in test mock: ${table}`);
  });

  const supabaseMock = { from: fromMock };

  return {
    teamsSelectEqMock,
    teamsSelectMock,
    matchesUpdateSelectMock,
    matchesSelectMock,
    matchesSelectInMock,
    matchesUpdateMock,
    matchesUpdateEqIdMock,
    tournamentsUpdateSelectMock,
    tournamentsUpdateMock,
    supabaseMock,
  };
});

vi.mock('../../../lib/supabase', () => ({
  supabase: hoisted.supabaseMock,
  isSupabaseConfigured: true,
}));

import { SupabaseRepository } from '../SupabaseRepository';
import { withStaleSides } from '../../../test/matchSlotFixtures';

describe('SupabaseRepository.updateMatches — 0-Zeilen-Update (Risiko 4)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    hoisted.teamsSelectEqMock.mockResolvedValue({ data: [], error: null });
    hoisted.tournamentsUpdateSelectMock.mockResolvedValue({ data: [], error: null });
  });

  // Ersatz-Assertion für den 0-Zeilen-/RLS-Guard: eine reine Ergebnis-Änderung ist seit
  // V4 nur noch { updated_at } und wird gar nicht erst gesendet (F6) — der Guard-Test braucht
  // deshalb ein Update mit echten Nicht-V4-Spalten (A-02: slotA mappt auf team_a_id/slot_a_source).
  const update: MatchUpdate = { id: 'match-1', slotA: teamSlot(testUuid(1)) };

  it('throws when the match update affects 0 rows (RLS filtered it away, no Postgres error)', async () => {
    hoisted.matchesUpdateSelectMock.mockResolvedValue({ data: [], error: null });

    const repo = new SupabaseRepository();
    await expect(repo.updateMatches('tour-1', [update])).rejects.toThrow(/0 rows updated/);
  });

  it('succeeds when the match update affects exactly 1 row', async () => {
    hoisted.matchesUpdateSelectMock.mockResolvedValue({ data: [{ id: 'match-1' }], error: null });

    const repo = new SupabaseRepository();
    await expect(repo.updateMatches('tour-1', [update])).resolves.toBeUndefined();
  });

  it('still throws (unchanged) on a real Postgres error from the match update', async () => {
    hoisted.matchesUpdateSelectMock.mockResolvedValue({
      data: null,
      error: { message: 'new row for relation "matches" violates check constraint "x"' },
    });

    const repo = new SupabaseRepository();
    await expect(repo.updateMatches('tour-1', [update])).rejects.toThrow(/violates check constraint/);
  });

  it('does NOT treat a 0-row tournaments timestamp update as an error (no baseVersion given)', async () => {
    hoisted.matchesUpdateSelectMock.mockResolvedValue({ data: [{ id: 'match-1' }], error: null });
    hoisted.tournamentsUpdateSelectMock.mockResolvedValue({ data: [], error: null });

    const repo = new SupabaseRepository();
    // A helper without a `tournaments` write right also gets 0 rows there -- must NOT fail the
    // whole mutation, only the `matches` row count is checked (see file doc).
    await expect(repo.updateMatches('tour-1', [update])).resolves.toBeUndefined();
  });

  it('calls .select("id") on the matches update (new call, proves the fix is wired up)', async () => {
    hoisted.matchesUpdateSelectMock.mockResolvedValue({ data: [{ id: 'match-1' }], error: null });

    const repo = new SupabaseRepository();
    await repo.updateMatches('tour-1', [update]);

    expect(hoisted.matchesUpdateSelectMock).toHaveBeenCalledWith('id');
  });

  // V4 (C3a-2b): mapMatchUpdateToSupabase liefert für reine Ergebnis-/Status-/Uhr-Updates
  // nur noch { updated_at } — solche Updates dürfen weder matches touchen noch die
  // tournaments-Version bumpen (sonst meldet syncDown dauerhaft "remote is newer", F6).
  it('nur-updated_at-Update (z.B. nur Ergebnis): weder matches-UPDATE noch tournaments-Bump', async () => {
    const resultOnly: MatchUpdate = { id: 'match-1', matchStatus: 'running' };

    const repo = new SupabaseRepository();
    await repo.updateMatches('tour-1', [resultOnly]);

    expect(hoisted.matchesUpdateMock).not.toHaveBeenCalled();
    expect(hoisted.tournamentsUpdateMock).not.toHaveBeenCalled();
  });

  it('gemischtes Batch: nur das Update mit echten Spalten wird gesendet, tournaments-Bump genau einmal', async () => {
    hoisted.matchesUpdateSelectMock.mockResolvedValue({ data: [{ id: 'match-2' }], error: null });
    const resultOnly: MatchUpdate = { id: 'match-1', matchStatus: 'running' };
    const teamChange: MatchUpdate = { id: 'match-2', slotA: teamSlot(testUuid(1)) };

    const repo = new SupabaseRepository();
    await repo.updateMatches('tour-1', [resultOnly, teamChange]);

    expect(hoisted.matchesUpdateMock).toHaveBeenCalledTimes(1);
    // Genau match-2 (das Update mit echten Spalten) wurde gesendet, nicht match-1.
    expect(hoisted.matchesUpdateEqIdMock).toHaveBeenCalledTimes(1);
    expect(hoisted.matchesUpdateEqIdMock).toHaveBeenCalledWith('id', 'match-2');
    expect(hoisted.tournamentsUpdateMock).toHaveBeenCalledTimes(1);
  });

  // A-02 (MVP-Bauplan Spur A): Spielseiten kommen aus dem Slot, nie über eine Namens-Suche.
  it('Teamtausch erreicht die Cloud: getauschte Slots erreichen die Cloud als getauschte Team-IDs, ohne Teams-Abfrage', async () => {
    hoisted.matchesUpdateSelectMock.mockResolvedValue({ data: [{ id: 'match-1' }], error: null });
    const nord = testUuid(1);
    const sued = testUuid(2);

    const repo = new SupabaseRepository();
    await repo.updateMatches('tour-1', [{ id: 'match-1', slotA: teamSlot(sued), slotB: teamSlot(nord) }]);

    expect(hoisted.matchesUpdateMock).toHaveBeenCalledWith(
      expect.objectContaining({ team_a_id: sued, team_b_id: nord })
    );
    expect(hoisted.teamsSelectMock).not.toHaveBeenCalled();
  });

  it('Gegenbeispiel: ein Teamname im Übergangsfeld teamA erreicht die Cloud nicht', async () => {
    const repo = new SupabaseRepository();
    await repo.updateMatches('tour-1', [withStaleSides({ id: 'match-1' }, 'FC Alpha', 'FC Beta')]);

    expect(hoisted.matchesUpdateMock).not.toHaveBeenCalled();
  });

  // A-03 (M3, @TM-027): C2-Schutz auch im Delta-Weg
  describe('@TM-027 offene Seite im Update setzt eine in der Cloud aufgelöste Seite nicht zurück', () => {
    const nord = testUuid(1);
    const pendingA = pendingSlot({ kind: 'groupRank', group: 'A', rank: 1 });

    it('@TM-027 Gegenbeispiel: Update mit offenem Slot lässt die aufgelöste team_a_id stehen', async () => {
      hoisted.matchesSelectInMock.mockResolvedValue({
        data: [{ id: 'match-1', team_a_id: nord, team_b_id: null }],
        error: null,
      });
      hoisted.matchesUpdateSelectMock.mockResolvedValue({ data: [{ id: 'match-1' }], error: null });

      const repo = new SupabaseRepository();
      // gleichzeitig ändert das Update die Feldzuordnung der anderen Seite, damit das Update gesendet wird
      await repo.updateMatches('tour-1', [{ id: 'match-1', slotA: pendingA, slotB: teamSlot(testUuid(2)) }]);

      const sent = (hoisted.matchesUpdateMock.mock.calls[0] as unknown[])[0] as Record<string, unknown>;
      expect(sent).not.toHaveProperty('team_a_id');
      expect(sent).not.toHaveProperty('slot_a_source');
      expect(sent).toMatchObject({ team_b_id: testUuid(2) });
      expect(hoisted.matchesSelectMock).toHaveBeenCalledWith('id, team_a_id, team_b_id');
      expect(hoisted.matchesSelectInMock).toHaveBeenCalledWith('id', ['match-1']);
    });

    it('@TM-027 offene Seite, Cloud ebenfalls offen: Herkunft wird geschrieben', async () => {
      hoisted.matchesSelectInMock.mockResolvedValue({ data: [{ id: 'match-1', team_a_id: null, team_b_id: null }], error: null });
      hoisted.matchesUpdateSelectMock.mockResolvedValue({ data: [{ id: 'match-1' }], error: null });

      const repo = new SupabaseRepository();
      await repo.updateMatches('tour-1', [{ id: 'match-1', slotA: pendingA }]);

      expect(hoisted.matchesUpdateMock).toHaveBeenCalledWith(
        expect.objectContaining({ team_a_id: null, slot_a_source: { kind: 'groupRank', group: 'A', rank: 1 } })
      );
    });

    it('@TM-027 Gegenbeispiel: besetzte lokale Seite überschreibt die Cloud-Seite (Teamtausch) und braucht keine Cloud-Abfrage', async () => {
      hoisted.matchesUpdateSelectMock.mockResolvedValue({ data: [{ id: 'match-1' }], error: null });

      const repo = new SupabaseRepository();
      await repo.updateMatches('tour-1', [{ id: 'match-1', slotA: teamSlot(testUuid(2)) }]);

      expect(hoisted.matchesSelectMock).not.toHaveBeenCalled();
      expect(hoisted.matchesUpdateMock).toHaveBeenCalledWith(expect.objectContaining({ team_a_id: testUuid(2) }));
    });

    it('@TM-027 Lesefehler der Cloud-Besetzung bricht das Update laut ab, ohne zu schreiben', async () => {
      hoisted.matchesSelectInMock.mockResolvedValue({ data: null, error: { message: 'boom' } });

      const repo = new SupabaseRepository();
      await expect(repo.updateMatches('tour-1', [{ id: 'match-1', slotA: pendingA }])).rejects.toThrow(/boom/);
      expect(hoisted.matchesUpdateMock).not.toHaveBeenCalled();
    });
  });
  // B2 (hf-xos.2, PR B): Rückfall am Gerät nach Daniels Entscheidung A1 (Server zuerst, Gerät nur wenn die Cloud-Seite offen ist)
  describe('B2 Rückfall: eine am Gerät automatisch aufgelöste Seite überschreibt keine besetzte Cloud-Seite', () => {
    const nord = testUuid(1);
    const berg = testUuid(3);
    const siegerHf1 = { kind: 'matchResult', matchId: testUuid(101), role: 'winner' } as const;

    it('@TM-017 Zeile „Heimseite FC Nord“ [Ebene Repository]: die Cloud-Seite ist offen, der Rückfall schreibt die Auflösung', async () => {
      hoisted.matchesSelectInMock.mockResolvedValue({ data: [{ id: 'finale', team_a_id: null, team_b_id: null }], error: null });
      hoisted.matchesUpdateSelectMock.mockResolvedValue({ data: [{ id: 'finale' }], error: null });

      await new SupabaseRepository().updateMatches('tour-1', [{ id: 'finale', slotA: teamSlot(nord, siegerHf1) }]);

      expect(hoisted.matchesSelectInMock).toHaveBeenCalledWith('id', ['finale']);
      expect(hoisted.matchesUpdateMock).toHaveBeenCalledWith(expect.objectContaining({ team_a_id: nord, slot_a_source: siegerHf1 }));
    });

    it('@TM-017 Gegenbeispiel [Ebene Repository]: der Server hat die Heimseite schon mit FC Nord besetzt, das Gerät schreibt nichts und zählt die Turnierversion nicht', async () => {
      hoisted.matchesSelectInMock.mockResolvedValue({ data: [{ id: 'finale', team_a_id: nord, team_b_id: null }], error: null });

      await new SupabaseRepository().updateMatches('tour-1', [{ id: 'finale', slotA: teamSlot(nord, siegerHf1) }]);

      expect(hoisted.matchesUpdateMock).not.toHaveBeenCalled();
      expect(hoisted.tournamentsUpdateMock).not.toHaveBeenCalled();
    });

    it('@TM-070 Zeile „Finale Heimseite DJK Berg“ [Ebene Repository]: der Server hat nach der Korrektur DJK Berg besetzt, die veraltete Auflösung FC Nord des Geräts wird nicht gesendet', async () => {
      hoisted.matchesSelectInMock.mockResolvedValue({ data: [{ id: 'finale', team_a_id: berg, team_b_id: null }], error: null });
      hoisted.matchesUpdateSelectMock.mockResolvedValue({ data: [{ id: 'finale' }], error: null });

      await new SupabaseRepository().updateMatches('tour-1', [{ id: 'finale', slotA: teamSlot(nord, siegerHf1), slotB: teamSlot(testUuid(2)) }]);

      const sent = (hoisted.matchesUpdateMock.mock.calls[0] as unknown[])[0] as Record<string, unknown>;
      expect(sent).not.toHaveProperty('team_a_id');
      expect(sent).not.toHaveProperty('slot_a_source');
      expect(sent).toMatchObject({ team_b_id: testUuid(2) });
    });

    it('@TM-156 Zeile 3 Gegenbeispiel [Ebene Repository]: eine von Hand besetzte Seite braucht keine Cloud-Abfrage und überschreibt weiter', async () => {
      hoisted.matchesUpdateSelectMock.mockResolvedValue({ data: [{ id: 'finale' }], error: null });

      await new SupabaseRepository().updateMatches('tour-1', [{ id: 'finale', slotA: { ...teamSlot(nord), assignedBy: 'reassigned' } }]);

      expect(hoisted.matchesSelectMock).not.toHaveBeenCalled();
      expect(hoisted.matchesUpdateMock).toHaveBeenCalledWith(expect.objectContaining({ team_a_id: nord }));
    });

    it('@TM-156 Zeile 3 [Ebene Repository]: Cloud-Seite von Hand mit SV Süd besetzt, das Gerät hat automatisch FC Nord (veraltet) – die Cloud-Seite bleibt', async () => {
      hoisted.matchesSelectInMock.mockResolvedValue({ data: [{ id: 'finale', team_a_id: testUuid(2), team_b_id: null }], error: null });
      hoisted.matchesUpdateSelectMock.mockResolvedValue({ data: [{ id: 'finale' }], error: null });

      await new SupabaseRepository().updateMatches('tour-1', [{ id: 'finale', slotA: teamSlot(nord, siegerHf1), slotB: teamSlot(berg, siegerHf1) }]);

      const sent = (hoisted.matchesUpdateMock.mock.calls[0] as unknown[])[0] as Record<string, unknown>;
      expect(sent).not.toHaveProperty('team_a_id');
      expect(sent).toMatchObject({ team_b_id: berg });
    });

    it('@TM-027 Zeile „Halbfinale 1 Heimseite FC Nord“ [Ebene Repository]: Gruppe A abgeschlossen, die Cloud-Seite ist mit FC Nord besetzt, die Auflösung aus dem Gruppenrang A1 wird nicht gesendet', async () => {
      hoisted.matchesSelectInMock.mockResolvedValue({ data: [{ id: 'hf1', team_a_id: nord, team_b_id: null }], error: null });

      await new SupabaseRepository().updateMatches('tour-1', [{ id: 'hf1', slotA: teamSlot(nord, { kind: 'groupRank', group: 'A', rank: 1 }) }]);

      expect(hoisted.matchesSelectInMock).toHaveBeenCalledWith('id', ['hf1']);
      expect(hoisted.matchesUpdateMock).not.toHaveBeenCalled();
    });

    it('@TM-027 Zeile „Halbfinale 1 Heimseite FC Nord“ Gegenbeispiel [Ebene Repository]: Cloud-Seite noch offen, die Auflösung aus dem Gruppenrang A1 wird als Rückfall gesendet', async () => {
      hoisted.matchesSelectInMock.mockResolvedValue({ data: [{ id: 'hf1', team_a_id: null, team_b_id: null }], error: null });
      hoisted.matchesUpdateSelectMock.mockResolvedValue({ data: [{ id: 'hf1' }], error: null });

      await new SupabaseRepository().updateMatches('tour-1', [{ id: 'hf1', slotA: teamSlot(nord, { kind: 'groupRank', group: 'A', rank: 1 }) }]);

      expect(hoisted.matchesUpdateMock).toHaveBeenCalledWith(expect.objectContaining({ team_a_id: nord, slot_a_source: { kind: 'groupRank', group: 'A', rank: 1 } }));
    });
  });
});
