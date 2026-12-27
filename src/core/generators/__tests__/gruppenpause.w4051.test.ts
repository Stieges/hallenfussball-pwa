/**
 * @W4-051 – Eine in der Gruppenphase eingeplante Pause bleibt in den Uhrzeiten erhalten
 * (Record 2026-09-27_wizard-zeitrahmen-fairness), dazu @TM-152 (Mindestpause über alle Runden). Gemessen in Minuten am
 * fertigen Plan (`generateFullSchedule`): Ende eines Spiels bis Beginn des nächsten Spiels desselben Teams.
 */
import { describe, it, expect } from 'vitest';
import { generateFullSchedule } from '..';
import type { ScheduledMatch } from '../scheduleTypes';
import type { Tournament, Match } from '../../../types/tournament';
import { createMockTournament, createMockTeams } from '../../../test/factories';

const base = { groupPhaseGameDuration: 10, groupPhaseBreakDuration: 2, minRestSlots: 1, finalsConfig: { preset: 'none' as const }, finals: { final: false, thirdPlace: false, fifthSixth: false, seventhEighth: false } };

const zweiGruppen = (): Tournament => createMockTournament({
  ...base, teams: createMockTeams(6, 2), numberOfTeams: 6, numberOfGroups: 2, numberOfFields: 2, groupSystem: 'groupsAndFinals',
});

/** Kleinste Pause in Minuten zwischen Ende und nächstem Beginn desselben Teams. */
function kleinstePause(matches: ScheduledMatch[]): number {
  const spiele = new Map<string, ScheduledMatch[]>();
  for (const match of matches) {
    for (const team of [match.homeTeam, match.awayTeam]) { spiele.set(team, [...(spiele.get(team) ?? []), match]); }
  }
  let kleinste = Number.POSITIVE_INFINITY;
  spiele.forEach((liste) => {
    liste.sort((a, b) => a.startTime.getTime() - b.startTime.getTime());
    for (let i = 1; i < liste.length; i++) { kleinste = Math.min(kleinste, (liste[i].startTime.getTime() - liste[i - 1].endTime.getTime()) / 60_000); }
  });
  return kleinste;
}

/** Minuten vom ersten Anstoß bis zum letzten Abpfiff. */
function dauer(matches: ScheduledMatch[]): number {
  return (Math.max(...matches.map((m) => m.endTime.getTime())) - Math.min(...matches.map((m) => m.startTime.getTime()))) / 60_000;
}

const anstoesse = (matches: ScheduledMatch[]): string[] => matches.map((m) => `${m.id} ${m.startTime.toISOString()}`).sort();

/** So, wie das Festlegen die Spiele speichert (Zeitfenster und Anstoß). */
const gespeichert = (matches: ScheduledMatch[]): Match[] => matches.map((m) => ({
  id: m.id, round: (m.slot ?? 0) + 1, field: m.field, slot: m.slot, slotA: m.slotA, slotB: m.slotB, group: m.group, phase: 'groupStage', scheduledTime: m.startTime,
}));

describe('@W4-051 eingeplante Pausen der Gruppenphase bleiben in den Uhrzeiten', () => {
  it('@W4-051 zwei Gruppen je 3 Teams, 2 Felder: mindestens 14 Minuten zwischen zwei Spielen desselben Teams', () => {
    const plan = generateFullSchedule(zweiGruppen()).allMatches;
    expect(plan).toHaveLength(6);
    expect(kleinstePause(plan)).toBeGreaterThanOrEqual(14);
  });

  it('@W4-051 das Turnier endet sichtbar später als beim verdichteten Plan (dort 34 Minuten nach dem Beginn)', () => {
    const plan = generateFullSchedule(zweiGruppen());
    expect(dauer(plan.allMatches)).toBeGreaterThan(34);
    expect(plan.endTime.getTime()).toBe(Math.max(...plan.allMatches.map((m) => m.endTime.getTime())));
  });

  it('@W4-051 speichern und öffnen: dieselben Anstöße', () => {
    const t = zweiGruppen();
    const neu = generateFullSchedule(t).allMatches;
    const geoeffnet = generateFullSchedule({ ...t, matches: gespeichert(neu) }).allMatches;
    expect(anstoesse(geoeffnet)).toEqual(anstoesse(neu));
  });

  it('@W4-051 Gegenbeispiel: ein schon gespeicherter verdichteter Plan behält seine Zeiten', () => {
    const t = zweiGruppen();
    // der frühere Plan ohne Lücken: 6 Spiele in 3 aufeinanderfolgenden Zeitfenstern
    const neu = generateFullSchedule(t).allMatches;
    const beginn = Math.min(...neu.map((m) => m.startTime.getTime()));
    const alt = gespeichert(neu).map((m, i) => ({ ...m, slot: Math.floor(i / 2), round: Math.floor(i / 2) + 1, scheduledTime: new Date(beginn + Math.floor(i / 2) * 12 * 60_000) }));
    const geoeffnet = generateFullSchedule({ ...t, matches: alt }).allMatches;
    expect(geoeffnet.map((m) => m.startTime.getTime())).toEqual(alt.map((m) => m.scheduledTime.getTime()));
    expect(dauer(geoeffnet)).toBe(34);
  });

  it.each([3, 4, 6].flatMap((teams) => [2, 3].map((rounds) => ({ teams, rounds }))))(
    '@W4-051 @TM-152 $teams Teams auf 2 Feldern, $rounds Runden: mindestens 14 Minuten in und zwischen allen Runden',
    ({ teams, rounds }) => {
      const plan = generateFullSchedule(createMockTournament({
        ...base, teams: createMockTeams(teams, 1), numberOfTeams: teams, numberOfGroups: 1, numberOfFields: 2, groupSystem: 'roundRobin', numberOfRounds: rounds,
      })).allMatches;
      expect(plan).toHaveLength((teams * (teams - 1) / 2) * rounds);
      expect(kleinstePause(plan)).toBeGreaterThanOrEqual(14);
    },
  );
});
