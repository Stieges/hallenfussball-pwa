// @vitest-environment jsdom
// Der Planer liest Vorgaben, die die Sprachdatei laden; die braucht ein Dokument.
/**
 * @W4-058, @W4-059: Die Zeit-Empfehlung behält Felder und Pause, schlägt die längste passende Spielzeit vor und kürzt
 * die Pause nur, wenn es sonst nicht passt. Mit dem echten Planer.
 */
import { describe, it, expect, vi } from 'vitest';
import type { Tournament } from '../../../types/tournament';
import { calculateRecommendation, type CalculationResult, type LockedConstraints } from '../utils/smartConfigCalculator';
import { createRecommendationPlanner } from '../utils/recommendationPlanner';

// Rechnet mit dem echten Planer; unter Abdeckungsmessung dauert das länger als die Vorgabe von 5 s.
vi.setConfig({ testTimeout: 30_000 });

const turnier = (extra: Partial<Tournament> = {}): Partial<Tournament> => ({
  groupSystem: 'groupsAndFinals', numberOfTeams: 11, numberOfGroups: 2, numberOfFields: 2, finalsConfig: { preset: 'top-4' },
  groupPhaseGameDuration: 10, groupPhaseBreakDuration: 2, finalRoundGameDuration: 10, finalRoundBreakDuration: 2,
  breakBetweenPhases: 5, minRestSlots: 1, ...extra,
});

const rechne = (form: Partial<Tournament>, minuten: number, sperren: LockedConstraints = {}): CalculationResult =>
  calculateRecommendation(minuten / 60, form.numberOfTeams ?? 0, sperren, createRecommendationPlanner(form));

/** Dauer, die der Planer mit diesen Werten braucht. */
const dauer = (form: Partial<Tournament>, spiel: number, pause: number, felder = form.numberOfFields ?? 0, teams = form.numberOfTeams ?? 0): number =>
  createRecommendationPlanner(form)(teams, felder)!.time({ groupPhaseGameDuration: spiel, groupPhaseBreakDuration: pause }).minutes;

const WAEHLBAR = [5, 6, 7, 8, 10, 12, 15];

describe('@W4-058 Felder und Pause bleiben, die Spielzeit ist die längste, die passt', () => {
  it('11 Teams, 2 Felder, 10 + 2 Minuten, 4 Stunden → 2 Felder, 10 Minuten, 2 Minuten Pause', () => {
    const form = turnier();
    expect(dauer(form, 10, 2)).toBeLessThanOrEqual(240);
    const { recommendation } = rechne(form, 240);
    expect(recommendation).toMatchObject({ teams: 11, fields: 2, gameDuration: 10, breakDuration: 2, durationMinutes: 214 });
    expect(recommendation!.durationMinutes).toBeLessThanOrEqual(240);
    // Gegenprobe: keine längere wählbare Spielzeit passt
    for (const laenger of WAEHLBAR.filter((g) => g > recommendation!.gameDuration)) {
      expect(dauer(form, laenger, 2)).toBeGreaterThan(240);
    }
  });

  it('nur die Teamzahl festgehalten: gleiche Werte', () => {
    expect(rechne(turnier(), 240, { teams: 11 }).recommendation).toMatchObject({ fields: 2, gameDuration: 10, breakDuration: 2 });
  });

  it('nur die Felderzahl festgehalten: der festgehaltene Wert geht vor, die Pause bleibt', () => {
    const { recommendation } = rechne(turnier(), 240, { fields: 3 });
    expect(recommendation).toMatchObject({ teams: 11, fields: 3, breakDuration: 2 });
    for (const laenger of WAEHLBAR.filter((g) => g > recommendation!.gameDuration)) {
      expect(dauer(turnier(), laenger, 2, 3)).toBeGreaterThan(240);
    }
  });

  it('6 eingestellte Felder bleiben 6', () => {
    expect(rechne(turnier({ numberOfFields: 6 }), 600).recommendation).toMatchObject({ fields: 6, gameDuration: 15, breakDuration: 2 });
  });

  it('eingestellte Spielzeit außerhalb der Liste (20 Minuten) zählt als Möglichkeit', () => {
    const form = turnier({ groupPhaseGameDuration: 20 });
    expect(rechne(form, dauer(form, 20, 2)).recommendation).toMatchObject({ gameDuration: 20, breakDuration: 2 });
    expect(rechne(form, dauer(form, 20, 2) - 1).recommendation).toMatchObject({ gameDuration: 15, breakDuration: 2 });
  });
});

describe('@W4-059 die Pause wird nur gekürzt, wenn es sonst nicht passt', () => {
  it('Pause 5 passt mit keiner Spielzeit → längste Pause, mit der es passt, Felder bleiben', () => {
    const form = turnier({ groupPhaseBreakDuration: 5 });
    const zeit = dauer(form, 5, 3);
    expect(dauer(form, 5, 5)).toBeGreaterThan(zeit);
    expect(rechne(form, zeit).recommendation).toMatchObject({ teams: 11, fields: 2, gameDuration: 5, breakDuration: 3 });
  });

  it('Gegenbeispiel: passt die kürzeste Spielzeit mit der eingestellten Pause, bleibt die Pause', () => {
    const form = turnier({ groupPhaseBreakDuration: 5 });
    expect(rechne(form, dauer(form, 5, 5)).recommendation).toMatchObject({ gameDuration: 5, breakDuration: 5 });
  });

  it('eingestellte Pause außerhalb der Liste (4 Minuten) wird zuerst versucht', () => {
    const form = turnier({ groupPhaseBreakDuration: 4 });
    expect(rechne(form, dauer(form, 5, 4)).recommendation).toMatchObject({ gameDuration: 5, breakDuration: 4 });
    expect(rechne(form, dauer(form, 5, 4) - 1).recommendation).toMatchObject({ breakDuration: 3 });
  });

  it('nie eine längere Pause als eingestellt', () => {
    expect(rechne(turnier({ groupPhaseBreakDuration: 0 }), 600).recommendation).toMatchObject({ gameDuration: 15, breakDuration: 0 });
  });

  it('auch Pause 0 reicht nicht → weniger Teams mit denselben Felder- und Pausenregeln (@W4-055)', () => {
    const form = turnier();
    const zeit = dauer(form, 5, 0) - 1;
    const { recommendation, reducedTeamsTimeShort } = rechne(form, zeit);
    expect(recommendation).toMatchObject({ teams: 7, fields: 2, breakDuration: 2 });
    expect(reducedTeamsTimeShort).toBeFalsy();
    for (const laenger of WAEHLBAR.filter((g) => g > recommendation!.gameDuration)) {
      expect(dauer(form, laenger, 2, 2, 7)).toBeGreaterThan(zeit);
    }
  });

  it('auch weniger Teams reichen nicht → kürzeste Einstellung mit den eingestellten Feldern, „reicht nicht“', () => {
    const result = rechne(turnier(), 30);
    expect(result.reducedTeamsTimeShort).toBe(true);
    expect(result.recommendation).toMatchObject({ teams: 7, fields: 2, gameDuration: 5, breakDuration: 0 });
  });

  it('Teamzahl festgehalten und nichts passt → eingestellte Felder, kürzeste Werte (@W4-022)', () => {
    const result = rechne(turnier(), 30, { teams: 11 });
    expect(result.teamsKeptTimeShort).toBe(true);
    expect(result.recommendation).toMatchObject({ teams: 11, fields: 2, gameDuration: 5, breakDuration: 0 });
  });

  it('nur die Felderzahl festgehalten und nichts passt → Hinweis mit Mindestzeit wie bisher', () => {
    const result = rechne(turnier(), 30, { fields: 2 });
    expect(result).toMatchObject({ recommendation: null, constraintsImpossible: true });
    expect(result.minRequiredHours).toBe(dauer(turnier(), 5, 0) / 60);
  });
});
