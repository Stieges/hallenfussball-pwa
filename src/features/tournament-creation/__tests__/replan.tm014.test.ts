/**
 * Bündel B11 (Beads hf-xos.11): @TM-014 „Ein Neu-Erzeugen des Spielplans ändert die Turnierform nur vor dem ersten
 * Anpfiff“ (Record `2026-10-01_turniermodi`, Beispiele-Tabelle). Aus dem Gherkin abgeleitet.
 *
 * Gegeben im Turnier „Hallencup Nord“ <Stand> · Wenn Olli beim Bearbeiten nach dem Anlegen den Spielplan mit 3 statt
 * 2 Gruppen neu erzeugen will · Dann
 *  - noch kein Spiel angepfiffen: Spielplan mit 3 Gruppen, Finalrunde nach der Vorlage für 3 Gruppen vorbelegt;
 *  - erstes Spiel angepfiffen: die App bietet das Neu-Erzeugen nicht an.
 */
import { describe, it, expect } from 'vitest';
import type { Match, Tournament } from '../../../types/tournament';
import { generateFullSchedule } from '../../../core/generators';
import { getReplanAvailability, openReplan } from '../utils/replan';
import { getMatchStartState } from '../../../utils/matchStartState';
import { testUuid } from '../../../test/testIds';

/** Hallencup Nord: 12 Teams, Gruppen zu je 4 bzw. 6 Teams, Halbfinale + Finale, veröffentlicht. */
function hallencup(groups: 2 | 3): Tournament {
  const names = ['A', 'B', 'C'].slice(0, groups);
  const perGroup = 12 / groups;
  const teams = names.flatMap((group, g) =>
    Array.from({ length: perGroup }, (_, n) => ({ id: testUuid(g * 20 + n + 1), name: `Team ${group}${n + 1}`, group })),
  );
  return {
    id: 't-tm014', title: 'Hallencup Nord', sport: 'football', tournamentType: 'classic', mode: 'classic',
    groupSystem: 'groupsAndFinals', finalsConfig: { preset: 'top-4' },
    date: '2030-01-01', timeSlot: '09:00', startDate: '2030-01-01', startTime: '09:00',
    numberOfTeams: 12, numberOfFields: 2, numberOfGroups: groups,
    groupPhaseGameDuration: 10, groupPhaseBreakDuration: 2, finalRoundGameDuration: 10, finalRoundBreakDuration: 2,
    breakBetweenPhases: 5, placementLogic: [], teams, matches: [], status: 'published',
    publishedAt: '2026-10-04T08:00:00Z', hideScoresForPublic: false, hideRankingsForPublic: false,
    pointSystem: { win: 3, draw: 1, loss: 0 }, createdAt: '2026-10-04T08:00:00Z', updatedAt: '2026-10-04T08:00:00Z',
  } as unknown as Tournament;
}

/** Bestehender Plan mit 2 Gruppen, wie nach dem Veröffentlichen. */
function established(status: Match['matchStatus']): Tournament {
  const base = hallencup(2);
  const matches: Match[] = generateFullSchedule(base).allMatches.map((m, index) => ({
    id: m.id, round: index + 1, field: m.field, slotA: m.slotA, slotB: m.slotB,
    ...(m.originA && { originA: m.originA }), ...(m.originB && { originB: m.originB }),
    isFinal: m.phase !== 'groupStage', phase: m.phase, finalType: m.finalType, label: m.label,
    matchStatus: 'scheduled',
  }));
  return { ...base, matches: matches.map((m, i) => (i === 0 && status !== 'scheduled' ? { ...m, matchStatus: status } : m)) };
}

const startStateOf = (t: Tournament) => getMatchStartState(t.matches, undefined, true);

describe('@TM-014 Neu-Erzeugen des Spielplans mit 3 statt 2 Gruppen', () => {
  it('@TM-014 Stand „ist das erste Spiel angepfiffen“: die App bietet das Neu-Erzeugen nicht an, der Spielplan bleibt', () => {
    const before = established('running');
    const updated: Tournament = { ...hallencup(3), matches: before.matches };

    expect(getReplanAvailability(before)).toBe('refused-after-kickoff');
    const session = openReplan(before, updated, startStateOf(before));
    expect(session.preview.status).toBe('refused');
    expect(session.confirm()).toBe(before);
    expect(session.confirm().numberOfGroups).toBe(2);
  });

  it('@TM-014 Gegenbeispiel zum Anpfiff: nur ein beendetes oder pausiertes erstes Spiel sperrt genauso', () => {
    for (const status of ['finished', 'paused'] as const) {
      expect(getReplanAvailability(established(status))).toBe('refused-after-kickoff');
    }
  });

  it('@TM-014 Stand „ist noch kein Spiel angepfiffen“: das Neu-Erzeugen wird angeboten', () => {
    expect(getReplanAvailability(established('scheduled'))).toBe('offered');
  });

  // Gleiche Ursache wie unten: mit Finalrunde („Top 4“) kommt für 3 Gruppen gar kein Plan zustande (`impossible`).
  it.fails('@TM-014 C-FINALS-VORLAGE-3-GRUPPEN Stand „ist noch kein Spiel angepfiffen“: der Spielplan wird mit 3 Gruppen erzeugt', () => {
    const before = established('scheduled');
    const session = openReplan(before, hallencup(3), startStateOf(before));
    expect(session.preview.status).toBe('preview');
    if (session.preview.status !== 'preview') { return; }
    const groups = new Set(session.preview.schedule.allMatches.filter((m) => m.phase === 'groupStage').map((m) => m.group));
    expect([...groups].sort()).toEqual(['A', 'B', 'C']);
    expect(session.confirm().numberOfGroups).toBe(3);
  });

  // Offen: `buildFinalsTemplate` kennt nur Vorlagen für 1 und 2 Gruppen (MAX_TEMPLATE_GROUPS = 2, GROUPS_NOT_SUPPORTED);
  // „Inhalt der Vorlagen je Gruppenzahl“ ist im Record geparkt (Lern-Spur 2026-10-03). Das Gherkin verlangt die Vorlage.
  it.fails('@TM-014 C-FINALS-VORLAGE-3-GRUPPEN Stand „ist noch kein Spiel angepfiffen“: die Finalrunde ist nach der Vorlage für 3 Gruppen vorbelegt', () => {
    const before = established('scheduled');
    const session = openReplan(before, hallencup(3), startStateOf(before));
    expect(session.preview.status).toBe('preview');
    if (session.preview.status !== 'preview') { return; }
    const finals = session.confirm().matches.filter((m) => m.isFinal);
    expect(finals.length).toBeGreaterThan(0);
    const origins = finals.flatMap((m) => [m.originA, m.originB]).map((o) => (o?.kind === 'groupRank' ? o.group : undefined));
    expect(origins).toContain('C');
  });
});
