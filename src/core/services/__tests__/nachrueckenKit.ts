/**
 * Zufallslagen für „Nachrücken statt doppelt“ (@TM-217 bis @TM-221, Plan Finalrunde § 3.11): ganze Turniere mit 1, 2 und
 * 4 Gruppen mit fester Startzahl. Nur Testumgebung.
 */
import type { Match, Tournament } from '../../../types/tournament';
import type { SlotSource } from '../../models/schemas/MatchSlotSchema';
import { pendingSlot, slotTeamId, teamSlot } from '../../models/matchSlot';
import { createMockMatch, createMockTeam, createMockTournament } from '../../../test/factories';
import { testUuid } from '../../../test/testIds';

export function zufall(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const GRUPPEN = ['A', 'B', 'C', 'D'] as const;
export const TEAMS_JE_GRUPPE = 4;
export const teamsOf = (group: string): string[] =>
  Array.from({ length: TEAMS_JE_GRUPPE }, (_, i) => testUuid(1 + GRUPPEN.indexOf(group as 'A') * 10 + i));

type Platz = readonly [group: string, rank: number];
type Vorlage = readonly { a: Platz; b: Platz; finalType?: Match['finalType'] }[];

export const VORLAGEN: Record<'eine' | 'zwei' | 'zweiMitPlaetzen' | 'vier', { gruppen: string[]; spiele: Vorlage }> = {
  eine: { gruppen: ['A'], spiele: [{ a: ['A', 1], b: ['A', 4] }, { a: ['A', 2], b: ['A', 3] }] },
  zwei: { gruppen: ['A', 'B'], spiele: [{ a: ['A', 1], b: ['B', 2] }, { a: ['B', 1], b: ['A', 2] }] },
  zweiMitPlaetzen: {
    gruppen: ['A', 'B'],
    spiele: [
      { a: ['A', 1], b: ['B', 2] }, { a: ['B', 1], b: ['A', 2] },
      { a: ['A', 3], b: ['B', 3], finalType: 'fifthSixth' }, { a: ['A', 4], b: ['B', 4], finalType: 'seventhEighth' },
    ],
  },
  vier: {
    gruppen: ['A', 'B', 'C', 'D'],
    spiele: [{ a: ['A', 1], b: ['B', 2] }, { a: ['C', 1], b: ['D', 2] }, { a: ['B', 1], b: ['A', 2] }, { a: ['D', 1], b: ['C', 2] }],
  },
};

const source = ([group, rank]: Platz): SlotSource => ({ kind: 'groupRank', group, rank });

export function turnierAus(name: keyof typeof VORLAGEN): Tournament {
  const { gruppen, spiele } = VORLAGEN[name];
  const teams = gruppen.flatMap((group) => teamsOf(group).map((id, i) => createMockTeam({ id, name: `${group}${String(i + 1)}`, group })));
  const matches = spiele.map((s, i) => createMockMatch({
    id: testUuid(100 + i), isFinal: true, finalType: s.finalType, matchStatus: 'scheduled', matchNumber: 100 + i,
    slotA: pendingSlot(source(s.a)), slotB: pendingSlot(source(s.b)), originA: source(s.a), originB: source(s.b),
  }));
  return createMockTournament({ teams, matches });
}

const wahl = <T,>(r: () => number, list: readonly T[]): T => list[Math.floor(r() * list.length)];

export function mischen<T>(r: () => number, list: readonly T[]): T[] {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** Offene Plätze: meist keine, sonst ein zusammenhängender Block (wie ein Gleichstand). */
export function offeneRaenge(r: () => number): number[] {
  if (r() < 0.75) {
    return [];
  }
  const von = 1 + Math.floor(r() * (TEAMS_JE_GRUPPE - 1));
  return r() < 0.7 ? [von, von + 1] : Array.from({ length: TEAMS_JE_GRUPPE - von + 1 }, (_, i) => von + i);
}

/** Ein Eingriff zwischen zwei Abschlüssen: anpfeifen, Anpfiff zurücknehmen, von Hand setzen (eigene oder fremde Gruppe). */
export function eingriff(r: () => number, t: Tournament): Tournament {
  const ziel = wahl(r, t.matches);
  const art = r();
  const next = t.matches.map((m): Match => {
    if (m.id !== ziel.id) {
      return m;
    }
    if (art < 0.45) {
      const besetzt = slotTeamId(m.slotA) !== undefined && slotTeamId(m.slotB) !== undefined;
      return besetzt ? { ...m, matchStatus: wahl(r, ['running', 'paused', 'finished'] as const) } : m;
    }
    if (art < 0.75) {
      return { ...m, matchStatus: 'scheduled' };
    }
    if (m.matchStatus !== 'scheduled') {
      return m;
    }
    const team = wahl(r, t.teams).id;
    return r() < 0.5 ? { ...m, slotA: teamSlot(team) } : { ...m, slotB: teamSlot(team) };
  });
  return { ...t, matches: next };
}
