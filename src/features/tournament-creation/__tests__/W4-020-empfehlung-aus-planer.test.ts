// @vitest-environment jsdom
// Der Planer liest Vorgaben, die die Sprachdatei laden; die braucht ein Dokument.
/**
 * @W4-020, @W4-022, @W4-054, @W4-055: Die Zeit-Empfehlung rechnet mit dem Planer, der auch den Spielplan erzeugt.
 *
 * Vorgaben (Bauauftrag B2.3 §1): 10 Minuten Spielzeit, 2 Minuten Wechsel, Finalrunde ebenso, 5 Minuten Pause vor
 * der Finalrunde, Mindestpause 1 Zeitfenster.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useTournamentWizard } from '../../../hooks/useTournamentWizard';
import { generateFullSchedule } from '../../../core/generators';
import { withEffectiveFinals } from '../../../core/generators/finalsChoice';
import { TournamentCreationService } from '../../../core/services/TournamentCreationService';
import { distributeEvenly } from '../../../core/models/groupAssignment';
import type { Tournament } from '../../../types/tournament';
import { testUuid } from '../../../test/testIds';
import { calculateRecommendation, type CalculationResult, type LockedConstraints, type RecommendationPlanner } from '../utils/smartConfigCalculator';
import { createRecommendationPlanner } from '../utils/recommendationPlanner';
import { estimateGroupPlan } from '../utils/groupPlanEstimate';
import { estimateRoundRobinRounds } from '../utils/roundCountEstimate';
import { durationFigures } from '../utils/durationEstimate';

vi.mock('../../../hooks/useRepository', () => ({
  useRepository: () => ({
    get: vi.fn(() => Promise.resolve(null)), getAll: vi.fn(() => Promise.resolve([])),
    save: vi.fn(() => Promise.resolve()), delete: vi.fn(() => Promise.resolve()),
  }),
}));

const zeiten = {
  groupPhaseGameDuration: 10, groupPhaseBreakDuration: 2, finalRoundGameDuration: 10, finalRoundBreakDuration: 2,
  breakBetweenPhases: 5, minRestSlots: 1,
} satisfies Partial<Tournament>;

const gruppen = (extra: Partial<Tournament> = {}): Partial<Tournament> => ({
  ...zeiten, groupSystem: 'groupsAndFinals', numberOfTeams: 8, numberOfGroups: 2, numberOfFields: 1,
  finalsConfig: { preset: 'top-4' }, ...extra,
});
const jederGegenJeden = (extra: Partial<Tournament> = {}): Partial<Tournament> => ({
  ...zeiten, groupSystem: 'roundRobin', numberOfTeams: 6, numberOfFields: 2, ...extra,
});

const rechne = (form: Partial<Tournament>, stunden: number, sperren: LockedConstraints = {}): CalculationResult =>
  calculateRecommendation(stunden, form.numberOfTeams ?? 0, sperren, createRecommendationPlanner(form));

const alles = (form: Partial<Tournament>): LockedConstraints => ({
  teams: form.numberOfTeams, fields: form.numberOfFields,
  gameDuration: form.groupPhaseGameDuration, breakDuration: form.groupPhaseBreakDuration,
});

/** Der Plan, wie ihn die Vorschau zum Formular erzeugt (Teams angelegt und auf die Gruppen verteilt). */
const vorschau = (form: Partial<Tournament>) => {
  const teams = Array.from({ length: form.numberOfTeams ?? 0 }, (_, i) => ({ id: testUuid(i + 1), name: `Team ${String(i + 1)}` }));
  const draft = { ...TournamentCreationService.draftFrom(form), teams, matches: [], date: '2030-01-07' };
  if (form.groupSystem === 'groupsAndFinals') { draft.teams = distributeEvenly(draft); }
  return generateFullSchedule(withEffectiveFinals(draft));
};

/** „Übernehmen“ über den echten Assistenten: dieselben vier Aufrufe wie im Schritt „Modus“. */
const nachUebernehmen = (form: Partial<Tournament>, result: CalculationResult): Partial<Tournament> => {
  const empfehlung = result.recommendation!;
  const start = { ...TournamentCreationService.draftFrom(form), ...form, teams: [], matches: [] };
  const wizard = renderHook(() => useTournamentWizard(start, () => Promise.resolve(false)));
  act(() => {
    wizard.result.current.updateForm('numberOfTeams', empfehlung.teams);
    wizard.result.current.updateForm('numberOfFields', empfehlung.fields);
    wizard.result.current.updateForm('groupPhaseGameDuration', empfehlung.gameDuration);
    wizard.result.current.updateForm('groupPhaseBreakDuration', empfehlung.breakDuration);
  });
  const nachher = wizard.result.current.formData;
  wizard.unmount();
  return nachher;
};

/** Die Zahl der „Geschätzten Turnierdauer“ über der Empfehlung. */
const geschaetzt = (form: Partial<Tournament>): number | null | undefined => {
  const gruppenPlan = form.groupSystem === 'groupsAndFinals' ? estimateGroupPlan(form) : null;
  const geplant = form.groupSystem === 'roundRobin' ? estimateRoundRobinRounds(form).durationMinutes : null;
  return durationFigures(form, geplant, gruppenPlan)?.totalMinutes;
};

beforeEach(() => { localStorage.clear(); });

// Rechnet mit dem echten Planer; unter Abdeckungsmessung dauert das länger als die Vorgabe von 5 s.
vi.setConfig({ testTimeout: 30_000 });

describe('@W4-020 die Empfehlung nennt Spiele und Dauer des Planers', () => {
  it.each([[1, 214], [2, 130], [3, 130]])('8 Teams, 2 Gruppen, HF + Platz 3 + Finale, %i Feld(er) → 16 Spiele, %i Minuten', (felder, minuten) => {
    const form = gruppen({ numberOfFields: felder });
    const { recommendation } = rechne(form, 10, alles(form));
    expect(recommendation?.totalMatches).toBe(16);
    expect(recommendation?.durationMinutes).toBe(minuten);
    expect(recommendation).toMatchObject({ groupCount: 2, finalsPlan: 'top-4' });
  });

  it('6 Teams jeder gegen jeden auf 2 Feldern → 15 Spiele, 130 Minuten, ohne Gruppentext', () => {
    const form = jederGegenJeden();
    const { recommendation } = rechne(form, 10, alles(form));
    expect(recommendation).toMatchObject({ totalMatches: 15, durationMinutes: 130 });
    expect(recommendation?.groupCount).toBeUndefined();
  });

  it('die Finalrunde zählt mit ihrer eigenen Spielzeit (Gruppen 5 + 0, Finalrunde 10 + 2 → 123 Minuten)', () => {
    const form = gruppen({ groupPhaseGameDuration: 5, groupPhaseBreakDuration: 0 });
    const { recommendation } = rechne(form, 10, { teams: 8, fields: 1, gameDuration: 5, breakDuration: 0 });
    expect(recommendation).toMatchObject({ gameDuration: 5, breakDuration: 0, durationMinutes: 123 });
  });
});

describe('@W4-054 / @W4-022 die Zeit reicht nach dem Plan, nicht nach vollen Feldern', () => {
  it('2 Felder, 2:00 h, alles fest → reicht nicht, 130 Minuten', () => {
    const form = gruppen({ numberOfFields: 2 });
    const result = rechne(form, 2, alles(form));
    expect(result.teamsKeptTimeShort).toBe(true);
    expect(result.recommendation).toMatchObject({ teams: 8, fields: 2, durationMinutes: 130 });
  });

  it('Gegenbeispiel: 2:10 h reichen', () => {
    const form = gruppen({ numberOfFields: 2 });
    const result = rechne(form, 130 / 60, alles(form));
    expect(result.teamsKeptTimeShort).toBeFalsy();
    expect(result.recommendation?.durationMinutes).toBe(130);
  });

  it('1 Feld: 3:30 h reichen nicht, 3:45 h reichen', () => {
    const form = gruppen();
    expect(rechne(form, 3.5, alles(form)).teamsKeptTimeShort).toBe(true);
    expect(rechne(form, 3.75, alles(form)).teamsKeptTimeShort).toBeFalsy();
  });
});

describe('@W4-054 nach „Übernehmen“ zeigen Empfehlung, Schätzung und Vorschau dieselbe Dauer', () => {
  const faelle: Array<[string, Partial<Tournament>, number, LockedConstraints]> = [
    ...[1, 2, 3, 4].map((f): [string, Partial<Tournament>, number, LockedConstraints] =>
      [`Gruppen 8/2, ${String(f)} Feld(er), 2 h`, gruppen(), 2, { teams: 8, fields: f }]),
    ...[1, 2, 3, 4].map((f): [string, Partial<Tournament>, number, LockedConstraints] =>
      [`jeder gegen jeden 9, ${String(f)} Feld(er), 3 h`, jederGegenJeden({ numberOfTeams: 9 }), 3, { teams: 9, fields: f }]),
    ['Gruppen 12/2, alles außer Teams frei, 3 h', gruppen({ numberOfTeams: 12 }), 3, { teams: 12 }],
    ['Gruppen 20/4, alles außer Teams frei, 2 h', gruppen({ numberOfTeams: 20, numberOfGroups: 4, finalsConfig: { preset: 'top-8' } }), 2, { teams: 20 }],
    ['Gruppen 20/2, Teamzahl frei, 1 h', gruppen({ numberOfTeams: 20 }), 1, {}],
    ['Gruppen 16/4 mit Viertelfinale, Teamzahl frei, 2 h (weniger Teams)', gruppen({ numberOfTeams: 16, numberOfGroups: 4, finalsConfig: { preset: 'top-8' } }), 2, {}],
    ['jeder gegen jeden 14, Teamzahl frei, 1 h', jederGegenJeden({ numberOfTeams: 14 }), 1, {}],
    ['jeder gegen jeden 6, 2 Runden', jederGegenJeden({ numberOfRounds: 2 }), 5, { teams: 6 }],
    // die Finalrunde folgt der Teamzahl: bei 5 Teams in 2 Gruppen gibt es keine mehr
    ['Gruppen 8/2 mit Halbfinale, Teamzahl frei, 1 h (8 → 5 Teams)', gruppen(), 1, {}],
  ];

  it('der Fall „8 → 5 Teams“ rechnet wirklich mit 5 Teams ohne Finalrunde', () => {
    expect(rechne(gruppen(), 1).recommendation).toMatchObject({ teams: 5, finalsPlan: 'none' });
  });

  it.each(faelle)('%s', (_name, form, stunden, sperren) => {
    const result = rechne(form, stunden, sperren);
    const angezeigt = result.recommendation!.durationMinutes;
    const nachher = nachUebernehmen(form, result);
    const plan = vorschau(nachher);
    expect(plan.totalDuration).toBe(angezeigt);
    expect(plan.allMatches).toHaveLength(result.recommendation!.totalMatches);
    expect(geschaetzt(nachher)).toBe(angezeigt);
  });
});

describe('@W4-020 Mindestzeit und „weniger Teams“ kommen aus demselben Planer', () => {
  it('Werte fest, Teamzahl frei, Zeit zu knapp → Mindeststunden aus dem schnellsten Plan', () => {
    const form = gruppen({ numberOfFields: 2 });
    const result = rechne(form, 1, { fields: 2, gameDuration: 10, breakDuration: 2 });
    expect(result).toMatchObject({ recommendation: null, constraintsImpossible: true });
    expect(result.minRequiredHours).toBe(vorschau(form).totalDuration / 60);
  });

  it('nichts fest: die kleinere Teamzahl passt → ihre Werte sind die des Plans', () => {
    // 3 Felder eingestellt: die Suche nimmt keine Felder dazu (@W4-058)
    const form = gruppen({ numberOfTeams: 20, numberOfFields: 3 });
    const result = rechne(form, 2.5);
    const empfehlung = result.recommendation!;
    expect(empfehlung.teams).toBe(14);
    expect(result.teamsKeptTimeShort).toBeFalsy();
    expect(result.reducedTeamsTimeShort).toBeFalsy();
    expect(vorschau(nachUebernehmen(form, result)).totalDuration).toBe(empfehlung.durationMinutes);
    expect(empfehlung.durationMinutes).toBeLessThanOrEqual(150);
  });

  it('@W4-055 auch die kleinere Teamzahl passt nicht → wahre Dauer und „reicht nicht“', () => {
    const form = gruppen({ numberOfTeams: 20 });
    const result = rechne(form, 1);
    expect(result.reducedTeamsTimeShort).toBe(true);
    expect(result.recommendation?.teams).toBe(14);
    const plan = vorschau(nachUebernehmen(form, result));
    expect(result.recommendation?.durationMinutes).toBe(plan.totalDuration);
    expect(plan.totalDuration).toBeGreaterThan(60);
  });
});

describe('@W4-020 Rechenaufwand und nicht erzeugbare Eingaben', () => {
  it('je Teamzahl und Felderzahl höchstens ein Planer-Lauf', () => {
    const echt = createRecommendationPlanner(gruppen({ numberOfTeams: 20 }));
    const laeufe: string[] = [];
    const zaehlend: RecommendationPlanner = Object.assign(
      (teams: number, fields: number) => { laeufe.push(`${String(teams)}/${String(fields)}`); return echt(teams, fields); },
      { entered: echt.entered },
    );
    calculateRecommendation(1, 20, {}, zaehlend);
    // nur die eingestellte Felderzahl (@W4-058): je Teamzahl ein Lauf
    expect(laeufe).toEqual(['20/1', '14/1']);
  });

  it('kein Spielplan erzeugbar (4 Teams in 4 Gruppen) → keine Empfehlung, kein Rückfall', () => {
    const form = gruppen({ numberOfTeams: 4, numberOfGroups: 4 });
    expect(rechne(form, 10, { teams: 4 })).toEqual({ recommendation: null, constraintsImpossible: false, noPlan: true });
  });
});

describe('@TM-153 ohne Beginn rechnet die Schätzung trotzdem mit dem Plan', () => {
  it('6 Teams, 2 Felder, Startzeit leer → 130 Minuten, kein Ende', () => {
    expect(estimateRoundRobinRounds(jederGegenJeden({ startTime: '', timeSlot: '' }))).toEqual({ matches: 15, endTime: null, durationMinutes: 130 });
  });

  it('Gegenbeispiel: mit Beginn 09:00 endet derselbe Plan um 11:10', () => {
    expect(estimateRoundRobinRounds(jederGegenJeden({ startTime: '09:00' }))).toEqual({ matches: 15, endTime: '11:10', durationMinutes: 130 });
  });
});
