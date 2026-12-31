/**
 * @W5-008 / @W5-005 / @W5-009: Die Neuplanung rechnet ein behaltenes Spiel mit seiner echten Dauer –
 * Spielzeit (10) + Halbzeitpause (3) = 13 Minuten.
 */
import { describe, it, expect } from 'vitest';
import type { Match, Tournament } from '../../../types/tournament';
import { generateFullSchedule } from '../../../core/generators';
import { buildReplanPreview } from '../utils/replan';
import { testUuid } from '../../../test/testIds';

const at = (hhmm: string): Date => new Date(`2030-01-01T${hhmm}:00`);
const clock = (d: Date): string => d.toTimeString().slice(0, 5);

const base = (periods: number): Tournament =>
  ({
    id: 't1', title: 'Cup', ageClass: 'U13', sport: 'football', tournamentType: 'classic',
    mode: 'roundRobin', groupSystem: 'roundRobin', date: '2030-01-01', timeSlot: '09:00',
    startDate: '2030-01-01', startTime: '09:00', numberOfTeams: 4, numberOfFields: 1, numberOfGroups: 1,
    groupPhaseGameDuration: 10, groupPhaseBreakDuration: 2, gamePeriods: periods, halftimeBreak: 3,
    placementLogic: [], teams: ['A', 'B', 'C', 'D'].map((name, i) => ({ id: testUuid(i + 1), name })),
    matches: [], status: 'published', publishedAt: '2029-12-01T08:00:00Z', isKidsTournament: false,
    resultMode: 'goals', pointSystem: { win: 3, draw: 1, loss: 0 },
    finals: { final: false, thirdPlace: false, fifthSixth: false, seventhEighth: false },
    location: { name: 'Halle' }, createdAt: '2029-12-01T08:00:00Z', updatedAt: '2029-12-01T08:00:00Z',
  }) as unknown as Tournament;

/** Gespeicherter Plan; Spiel `index` hat ein Ergebnis (Status geplant) und die Uhrzeit `time`. */
function mitErgebnis(periods: number, index: number, time: string): Tournament {
  const t = base(periods);
  const plan = generateFullSchedule(t).allMatches;
  const matches: Match[] = plan.map((m, i) => ({
    id: m.id, round: i + 1, field: m.field, slot: m.slot, slotA: m.slotA, slotB: m.slotB,
    phase: 'groupStage', scheduledTime: m.startTime,
    ...(i === index ? { scoreA: 1, scoreB: 0, scheduledTime: at(time) } : {}),
  }));
  return { ...t, matches };
}

describe('@W5-008 Neuplanung mit Halbzeitpause', () => {
  it('Ausgangsplan: Anstöße 09:00, 09:15 … 10:45, Ende 10:58', () => {
    const plan = generateFullSchedule(base(2));
    expect(plan.allMatches.map((m) => clock(m.startTime))).toEqual(['09:00', '09:15', '09:45', '10:00', '10:30', '10:45']);
    expect(clock(plan.endTime)).toBe('10:58');
  });

  it('behaltenes Spiel 09:04–09:17 gegen neues Spiel 09:15 auf Feld 1: Neuplanung nicht möglich', () => {
    const preview = buildReplanPreview(mitErgebnis(2, 0, '09:04'));
    expect(preview.status).toBe('impossible');
  });

  it('Endzeit der Vorschau: letztes Spiel behalten um 11:05 → Ende 11:18', () => {
    const preview = buildReplanPreview(mitErgebnis(2, 5, '11:05'));
    expect(preview.status).toBe('preview');
    if (preview.status !== 'preview') { return; }
    expect(clock(preview.endTime)).toBe('11:18');
  });

  it('angehängtes Spiel ohne Gegenstück (Team abgesagt): 11:05 → Ende 11:18', () => {
    const stored = mitErgebnis(2, 5, '11:05');
    const gone = stored.matches[5].slotA;
    const teams = stored.teams.map((team) =>
      gone.kind === 'team' && team.id === gone.teamId ? { ...team, isRemoved: true } : team);
    const preview = buildReplanPreview({ ...stored, teams });
    expect(preview.status).toBe('preview');
    if (preview.status !== 'preview') { return; }
    expect(preview.conflictMatchIds).toHaveLength(1);
    expect(clock(preview.endTime)).toBe('11:18');
  });

  it('Gegenbeispiel ohne Halbzeiten: 09:04–09:14 gegen 09:12 → nicht möglich', () => {
    expect(buildReplanPreview(mitErgebnis(1, 0, '09:04')).status).toBe('impossible');
  });

  it('Gegenbeispiel ohne Halbzeiten: letztes Spiel um 11:05 → Ende 11:15', () => {
    const preview = buildReplanPreview(mitErgebnis(1, 5, '11:05'));
    expect(preview.status).toBe('preview');
    if (preview.status !== 'preview') { return; }
    expect(clock(preview.endTime)).toBe('11:15');
  });

  it('Gegenbeispiel mit Halbzeiten: behaltenes Spiel 09:00–09:13 lässt 09:15 frei → bestätigbar', () => {
    expect(buildReplanPreview(mitErgebnis(2, 0, '09:00')).status).toBe('preview');
  });
});
