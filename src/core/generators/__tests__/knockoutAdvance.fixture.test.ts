/**
 * „Weiterkommen festlegen“ (hf-pt8f, @TM-231, @TM-234, @ET-004): eine Regel für Gerät und Server als Gleichlauf-Fixture
 * `__fixtures__/knockout-advance.json`. Die Zeilen laufen über den Mapper in Sieger-Regel, Besetzung und Endstand;
 * `scripts/weiterkommen-festlegen-check.sh` (Gruppe ZW) prüft dieselbe Datei gegen den Server. Erwartung aus dem
 * Gherkin, nie am Code abgelesen.
 */
import { describe, expect, it } from 'vitest';
import fixtureJson from '../__fixtures__/knockout-advance.json';
import { resolveBracketAfterPlayoffMatch } from '..';
import { isSharedPlacement } from '../../models/advancement';
import { TeamIdSchema } from '../../models/schemas/MatchSlotSchema';
import { mapMatchFromSupabase } from '../../repositories/supabaseMappers';
import { computeFinalStandings } from '../../standings/finalStandings';
import { H, NAMES, finale, hallencup, platz3, platz5, platz7, semi1, semi2 } from '../../standings/finalStandings/__tests__/hallencupKit';
import { calculateFinalsPlacement, getMatchWinner } from '../../../utils/calculations';
import { createMockTournament } from '../../../test/factories';
import { slotTeamId, pendingSlot } from '../../models/matchSlot';
import type { Database } from '../../../types/supabase';
import type { Match, Team } from '../../../types/tournament';

type MatchRow = Database['public']['Tables']['matches']['Row'];
interface FixtureRow { name: string; row: Record<string, unknown>; expect: { winner: 'A' | 'B' | null; shared: boolean } }
interface FixtureStanding { name: string; game: 'final' | 'thirdPlace'; choice: string; order: string[]; places: number[] }
const fx = fixtureJson as unknown as { teams: { A: string; B: string }; rows: FixtureRow[]; standings: FixtureStanding[] };

const teams: Team[] = [{ id: fx.teams.A, name: 'FC Nord' }, { id: fx.teams.B, name: 'DJK Berg' }];
const teamOf = (side: 'A' | 'B'): string => fx.teams[side];
const otherOf = (side: 'A' | 'B'): string => fx.teams[side === 'A' ? 'B' : 'A'];
const toMatch = (columns: Record<string, unknown>): Match =>
  mapMatchFromSupabase({ tournament_id: 't', ...columns } as unknown as MatchRow, '2026-11-28');

describe('Gleichlauf Weiterkommen: Spielzeilen', () => {
  it.each(fx.rows)('@TM-231 @TM-234 Sieger und geteilter Platz: $name', ({ row, expect: expected }) => {
    const match = toMatch(row);
    const result = getMatchWinner(match);
    expect(result?.winner ?? null).toBe(expected.winner === null ? null : teamOf(expected.winner));
    if (expected.winner !== null) {
      expect(result?.loser).toBe(otherOf(expected.winner));
    }
    expect(isSharedPlacement(match)).toBe(expected.shared);
  });

  it.each(fx.rows)('@TM-231 Besetzung der Folgespiele: $name', ({ row, expect: expected }) => {
    const hf = toMatch(row);
    const follow = (id: string, role: 'winner' | 'loser'): Match => ({
      id, round: 3, field: 1, isFinal: true, matchStatus: 'scheduled',
      slotA: pendingSlot({ kind: 'matchResult', matchId: hf.id, role }), slotB: pendingSlot({ kind: 'matchResult', matchId: '00000000-0000-4000-8000-0000000000fe', role }),
    });
    const tournament = createMockTournament({ teams, matches: [hf, follow('f', 'winner'), follow('p', 'loser')], groupSystem: 'groupsAndFinals' });
    resolveBracketAfterPlayoffMatch(tournament);
    const sideA = (id: string): string | undefined => {
      const slot = tournament.matches.find((m) => m.id === id)?.slotA;
      return slot === undefined ? undefined : slotTeamId(slot);
    };
    expect(sideA('f')).toBe(expected.winner === null ? undefined : teamOf(expected.winner));
    expect(sideA('p')).toBe(expected.winner === null ? undefined : otherOf(expected.winner));
  });

  it.each(fx.rows)('@ET-004 Plätze eines Spiels um Platz 3: $name', ({ row, expect: expected }) => {
    const match = { ...toMatch(row), finalType: 'thirdPlace' as const };
    const top = calculateFinalsPlacement(teams, [match], []).placements.map((p) => [p.rank, p.team.id]);
    if (expected.winner !== null) {
      expect(top).toEqual([[3, teamOf(expected.winner)], [4, otherOf(expected.winner)]]);
    } else if (row.advance_shared === true) {
      expect(top).toEqual([[3, fx.teams.A], [3, fx.teams.B]]);
    } else {
      expect(top).toEqual([]);
    }
  });
});

describe('Gleichlauf Weiterkommen: Endstand', () => {
  const idOf = (name: string): string => {
    const key = (Object.keys(NAMES) as (keyof typeof NAMES)[]).find((k) => NAMES[k] === name);
    return key === undefined ? name : H[key];
  };

  it.each(fx.standings)('@ET-004 @ET-006 $name', (entry) => {
    const home = { score: [2, 0] as const };
    const base = hallencup({ ko: [semi1(home), semi2(home), finale(home), platz3(home), platz5(home), platz7(home)] });
    const matches = base.matches.map((m): Match => (m.finalType !== entry.game ? m : {
      ...m, scoreA: 0, scoreB: 0, decidedBy: 'forfeit', forfeitAbsent: 'both',
      ...(entry.choice === 'shared' ? { advanceShared: true as const } : { advanceTeamId: TeamIdSchema.parse(idOf(entry.choice)) }),
    }));
    const computed = computeFinalStandings({ ...base, matches });
    const places = new Map(computed.ranking.map((row) => [row.teamId as string, row.place]));
    expect(entry.order.map((name) => places.get(idOf(name)))).toEqual(entry.places);
    expect(computed.state).toBe('complete');
  });
});
