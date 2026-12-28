/**
 * @W4-026 (Record Wizard-Zeitrahmen, ergänzt 2026-12-26): Vor der Finalrunde liegt eine Pause; hätte ein Team zwischen
 * seinem letzten Gruppenspiel und seinem ersten K.-o.-Spiel weniger als die Mindestpause, wird sie so weit länger,
 * dass die Mindestpause eingehalten ist (10 Minuten Spielzeit, 2 Minuten Wechsel, Mindestpause 1 Zeitfenster: 14 statt 5).
 * Dazu @W4-010: die Zeile nennt den Grund nur dort, wo die Pause wirklich von der Mindestpause kommt.
 */
import { describe, expect, it } from 'vitest';

import { generateFullSchedule } from '../scheduleGenerator';
import { formatTime } from '../scheduleHelpers';
import { requiredPhasePauseMs } from '../finalsPhasePause';
import { asStored, cupNord, finalsOf } from './finalsMindestpauseKit';
import { teamsOfGroups } from './finalsSetzregelKit';
import type { GeneratedSchedule } from '../scheduleTypes';
import type { Match, Tournament } from '../../../types/tournament';

const MIN = 60_000;

const sixTeams = (overrides: Partial<Tournament> = {}): Tournament =>
  cupNord({ teams: teamsOfGroups(['A', 'B'], 3), numberOfTeams: 6, ...overrides });

const firstFinal = (schedule: GeneratedSchedule): number =>
  Math.min(...finalsOf(schedule).map((m) => m.startTime.getTime()));

/** Minuten zwischen dem Ende des letzten Gruppenspiels (Anstoß + Gesamtdauer) und dem ersten Anpfiff der Finalrunde. */
function pauseMinutes(tournament: Tournament): number {
  const schedule = generateFullSchedule(tournament);
  const playing = tournament.groupPhaseGameDuration + ((tournament.gamePeriods ?? 1) - 1) * (tournament.halftimeBreak ?? 0);
  const groupEnd = Math.max(...schedule.allMatches.filter((m) => m.phase === 'groupStage').map((m) => m.startTime.getTime())) + playing * MIN;
  return (firstFinal(schedule) - groupEnd) / MIN;
}

const untimed = (stored: Tournament, drop: (m: Match) => boolean = () => true): Tournament => ({
  ...stored, matches: stored.matches.map((m) => (drop(m) ? { ...m, scheduledTime: undefined } : m)),
});

const row = (schedule: GeneratedSchedule): string | null => {
  const pause = schedule.phasePause;
  return pause ? `${formatTime(pause.from)}–${formatTime(pause.to)}${pause.mindestpause ? ' Mindestpause' : ''}` : null;
};

describe('@W4-026 die Pause vor der Finalrunde hält die Mindestpause ein', () => {
  it.each<[string, Partial<Tournament>, number]>([
    ['Mindestpause 1: 14 statt 5 Minuten', {}, 14],
    ['mit 2 Minuten Halbzeitpause: 16', { gamePeriods: 2, halftimeBreak: 2 }, 16],
    ['Mindestpause 2: 26', { minRestSlots: 2 }, 26],
    ['eingestellte 20 Minuten bleiben', { breakBetweenPhases: 20 }, 20],
    ['Mindestpause 0: die eingestellten 5 Minuten', { minRestSlots: 0 }, 5],
  ])('%s', (_name, overrides, expected) => {
    expect(pauseMinutes(sixTeams(overrides))).toBe(expected);
  });

  it('nach Import ohne Anstöße bleiben die 26 Minuten (Zeitfenster im gespeicherten Plan)', () => {
    expect(pauseMinutes(untimed(asStored(sixTeams({ minRestSlots: 2 }))))).toBe(26);
  });

  it('eine Gruppe mit 6 Teams: 14 Minuten vor der Finalrunde', () => {
    expect(pauseMinutes(cupNord({ teams: teamsOfGroups(['A'], 6), numberOfTeams: 6, numberOfGroups: 1 }))).toBe(14);
  });

  it('mit Halbzeitpausen ist die Zeile vor und nach dem Speichern gleich', () => {
    const tournament = sixTeams({ gamePeriods: 2, halftimeBreak: 2 });

    expect(row(generateFullSchedule(tournament))).toMatch(/Mindestpause$/);
    expect(row(generateFullSchedule(asStored(tournament)))).toBe(row(generateFullSchedule(tournament)));
  });

  it('sind nur die Gruppenspiele gespeichert, entsteht die Finalrunde beim Öffnen wie bisher', () => {
    const stored = asStored(sixTeams());
    const groupOnly = { ...stored, matches: stored.matches.filter((m) => !m.isFinal) };

    expect(pauseMinutes(groupOnly)).toBe(5);
  });
});

describe('@W4-026 Rechnung je Gruppe', () => {
  const rank = (group: string) => ({ kind: 'groupRank', group, rank: 1 }) as const;
  /** 1 Feld, 4 Gruppen: Viertelfinale 1 (1A–2B) sofort, Viertelfinale 2 (1C–2D) ein Fenster (12 Min) später. */
  const quarterFinals = [
    { start: 0, originA: rank('A'), originB: rank('B') },
    { start: 12 * MIN, originA: rank('C'), originB: rank('D') },
  ];
  const pause = (lastEnds: Record<string, number>, configured = 5): number => requiredPhasePauseMs(
    Object.entries(lastEnds).map(([group, end]) => ({ group, end: end * MIN })), quarterFinals, 14 * MIN, configured * MIN,
  ) / MIN;

  it('spielt Gruppe D zuletzt und A davor, reichen die eingestellten 5 Minuten', () => {
    expect(pause({ A: -12, B: -24, C: -36, D: 0 })).toBe(5);
  });

  it('spielt Gruppe A zuletzt, braucht sie 14 Minuten', () => {
    expect(pause({ A: 0, B: -12, C: -24, D: -36 })).toBe(14);
  });

  it.each([
    [14, 5, 14], [26, 5, 26], [14, 20, 20],
  ])('2 Gruppen im ersten Finalspiel, Lücke %i, eingestellt %i: %i Minuten', (gap, configured, expected) => {
    const semi = [{ start: 0, originA: rank('A'), originB: rank('B') }];
    const required = (ends: { A: number; B: number }): number => requiredPhasePauseMs(
      [{ group: 'A', end: ends.A * MIN }, { group: 'B', end: ends.B * MIN }], semi, gap * MIN, configured * MIN,
    ) / MIN;

    expect(required({ A: 0, B: -12 })).toBe(expected);
    expect(required({ A: -12, B: -12 - gap })).toBeLessThanOrEqual(Math.max(configured, gap));
  });
});

describe('@W4-010 die Zeile vor der Finalrunde', () => {
  it('erzeugter und gespeicherter Plan: mit Grund', () => {
    expect(row(generateFullSchedule(sixTeams()))).toMatch(/Mindestpause$/);
    expect(row(generateFullSchedule(asStored(sixTeams())))).toMatch(/Mindestpause$/);
  });

  it('altes Turnier mit 5 Minuten: Zeile ohne Grund', () => {
    const old = asStored(sixTeams({ minRestSlots: 0 }));

    expect(row(generateFullSchedule({ ...old, minRestSlots: 1 }))).toMatch(/^\d\d:\d\d–\d\d:\d\d$/);
  });

  it('später geänderte Einstellung: Zeile bleibt, Grund entfällt', () => {
    const stored = asStored(sixTeams());
    const before = row(generateFullSchedule(stored))!.replace(' Mindestpause', '');

    expect(row(generateFullSchedule({ ...stored, minRestSlots: 2 }))).toBe(before);
  });

  it('Import ohne Anstöße: Zeile ohne Grund', () => {
    expect(row(generateFullSchedule(untimed(asStored(sixTeams()))))).toMatch(/^\d\d:\d\d–\d\d:\d\d$/);
  });

  const shiftFinals = (stored: Tournament, minutes: number): Tournament => ({
    ...stored,
    matches: stored.matches.map((m) => (m.isFinal
      ? { ...m, scheduledTime: new Date(new Date(m.scheduledTime!).getTime() + minutes * MIN) }
      : m)),
  });

  it('Finalrunde nach hinten verschoben: neue Uhrzeit, ohne Grund', () => {
    const stored = asStored(sixTeams());
    const moved = generateFullSchedule(shiftFinals(stored, 10));

    expect(moved.phasePause!.to.getTime()).toBe(firstFinal(generateFullSchedule(stored)) + 10 * MIN);
    expect(moved.phasePause!.mindestpause).toBe(false);
  });

  it('Finalrunde bis an das Ende der Gruppenphase gezogen: keine Zeile', () => {
    expect(row(generateFullSchedule(shiftFinals(asStored(sixTeams()), -14)))).toBeNull();
  });
});
