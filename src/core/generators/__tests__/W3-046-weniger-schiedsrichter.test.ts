/**
 * @W3-046: Gibt es weniger Schiedsrichter als Felder, pfeift niemand zwei Spiele zur selben Zeit; das jeweils andere
 * Spiel bleibt ohne Schiedsrichter. Echter Spielplan-Erzeuger.
 */
import { describe, it, expect } from 'vitest';
import type { Tournament } from '../../../types/tournament';
import { TournamentCreationService } from '../../services/TournamentCreationService';
import { teamSlot } from '../../models/matchSlot';
import type { MatchSlot } from '../../models/schemas/MatchSlotSchema';
import { assignReferees } from '../refereeAssigner';
import { generateFullSchedule, type ScheduledMatch } from '../scheduleGenerator';

const team = (i: number) => ({ id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`, name: `Team ${String(i)}` });
const FINALE: Partial<Tournament> = { groupSystem: 'groupsAndFinals', finalsConfig: { preset: 'top-4' } };

const turnier = (teams: number, felder: number, sr: number, mehr: Partial<Tournament> = {}): Tournament =>
  new TournamentCreationService({} as never).createDraft({
    title: 'Cup', date: '2030-01-05', timeSlot: '09:00', numberOfFields: felder, numberOfTeams: teams, groupSystem: 'roundRobin',
    refereeConfig: { mode: 'organizer', numberOfReferees: sr, maxConsecutiveMatches: 1 },
    teams: Array.from({ length: teams }, (_, i) => ({ ...team(i + 1), ...(mehr.groupSystem === 'groupsAndFinals' ? { group: i % 2 === 0 ? 'A' : 'B' } : {}) })),
    ...mehr,
  });

const gleichzeitig = (a: ScheduledMatch, b: ScheduledMatch): boolean => a.startTime < b.endTime && b.startTime < a.endTime;

/** Je Anstoß: wie viele Spiele, wie viele davon offen, welche Schiedsrichter. */
function fenster(plan: readonly ScheduledMatch[]) {
  return [...new Set(plan.map((m) => m.startTime.getTime()))].map((zeit) => {
    const spiele = plan.filter((m) => m.startTime.getTime() === zeit);
    const sr = spiele.flatMap((m) => (m.referee === undefined ? [] : [m.referee]));
    return { spiele: spiele.length, offen: spiele.length - sr.length, doppelt: sr.length - new Set(sr).size };
  });
}

const doppelt = (plan: readonly ScheduledMatch[]): number =>
  plan.filter((a) => plan.some((b) => a !== b && a.referee !== undefined && a.referee === b.referee && gleichzeitig(a, b))).length;

describe('@W3-046 weniger Schiedsrichter als Felder', () => {
  it.each([
    ['2 Felder, 1 Schiedsrichter', turnier(8, 2, 1), 1],
    ['3 Felder, 2 Schiedsrichter', turnier(9, 3, 2), 2],
    ['Finalrunde, 2 Felder, 1 Schiedsrichter', turnier(8, 2, 1, FINALE), 1],
    ['Finalrunde, 3 Felder, 2 Schiedsrichter', turnier(12, 3, 2, FINALE), 2],
  ])('%s: nie doppelt, je Zeitfenster bleibt genau das Zuviel offen', (_name, t, sr) => {
    const plan = generateFullSchedule(t).allMatches;
    const bild = fenster(plan);
    expect(bild.some((f) => f.spiele > sr)).toBe(true);
    expect(doppelt(plan)).toBe(0);
    expect(bild.map((f) => f.offen)).toEqual(bild.map((f) => Math.max(0, f.spiele - sr)));
  });

  it('Gegenbeispiel: so viele Schiedsrichter wie Felder – kein Spiel bleibt offen', () => {
    const plan = generateFullSchedule(turnier(8, 2, 2)).allMatches;
    expect(plan.filter((m) => m.referee === undefined)).toEqual([]);
  });

  it('@W3-011: Wahlen von Hand bleiben, auch wenn sie doppelt sind', () => {
    const spiele = [1, 2].map((field): { id: string; field: number; slot: number; referee?: number; slotA: MatchSlot; slotB: MatchSlot } => ({ id: `s${String(field)}`, field, slot: 0, slotA: teamSlot(team(field * 2 - 1).id), slotB: teamSlot(team(field * 2).id) }));
    const plan = assignReferees(spiele, [], { mode: 'organizer', numberOfReferees: 1, manualAssignments: { s1: 1, s2: 1 } });
    expect(plan.map((m) => m.referee)).toEqual([1, 1]);
  });
});
