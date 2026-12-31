/**
 * @GB-016 „Geänderte Gruppenzahl löst die Einteilung auf“ -- echter Bedienweg über useTournamentWizard (updateForm),
 * Schritt „Teams“ (Gruppen automatisch zuweisen) und echten Spielplan-Erzeuger.
 *
 * T1–T4: ohne Verfall plant die App mit der alten Einteilung weiter (Spiele nur in den alten Gruppen).
 * Mutation: `withGroupCount` aus updateForm entfernen -> rot.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, renderHook, screen, fireEvent, act } from '@testing-library/react';
import { useTournamentWizard } from '../../../hooks/useTournamentWizard';
import { generateFullSchedule } from '../../../core/generators';
import type { Team, Tournament } from '../../../types/tournament';
import { Step4_Teams } from '../Step4_Teams';
import { withHandReferee } from '../../../core/generators/handReferees';
import { testUuid } from '../../../test/testIds';
import { TournamentCreationService } from '../../../core/services/TournamentCreationService';
import { estimateGroupPlan } from '../utils/groupPlanEstimate';
import type { ITournamentRepository } from '../../../core/repositories/ITournamentRepository';

vi.mock('../../../hooks/useRepository', () => ({
  useRepository: () => ({
    get: vi.fn(() => Promise.resolve(null)),
    getAll: vi.fn(() => Promise.resolve([])),
    save: vi.fn(() => Promise.resolve()),
    delete: vi.fn(() => Promise.resolve()),
  }),
}));

/** `sizes[i]` Teams in Gruppe A, B, … */
const teamsIn = (sizes: number[]): Team[] =>
  sizes.flatMap((size, group) => Array.from({ length: size }, () => String.fromCharCode(65 + group)))
    .map((group, index) => ({ id: testUuid(index + 1), name: `Team ${index + 1}`, group }));

const draft = (sizes: number[]): Tournament => ({
  ...baseFields,
  numberOfTeams: sizes.reduce((sum, size) => sum + size, 0),
  numberOfGroups: sizes.length,
  teams: teamsIn(sizes),
}) as unknown as Tournament;

const baseFields = {
  id: 'turnier-1', title: 'Hallencup Nord', date: '2030-01-05', timeSlot: '09:00', location: { name: 'Halle' },
  sport: 'football', tournamentType: 'classic', mode: 'classic', groupSystem: 'groupsAndFinals', numberOfFields: 2,
  groupPhaseGameDuration: 10, groupPhaseBreakDuration: 2, matches: [], status: 'draft', lastVisitedStep: 3,
  finals: { final: false, thirdPlace: false, fifthSixth: false, seventhEighth: false },
  finalsConfig: { preset: 'none' }, placementLogic: [],
};

function setup(sizes: number[]) {
  const wizard = renderHook(() => useTournamentWizard(draft(sizes), () => Promise.resolve(false)));
  const change = (count: number): void => { act(() => wizard.result.current.updateForm('numberOfGroups', count)); };
  const groupsOfTeams = (): Array<string | undefined> => (wizard.result.current.formData.teams ?? []).map((t) => t.group);
  const plan = () => generateFullSchedule(wizard.result.current.createDraftTournament()).allMatches;
  const distributeOnTeamsStep = (): void => {
    const current = wizard.result.current;
    const view = render(
      <Step4_Teams formData={current.formData} onUpdate={current.updateForm} onAddTeam={current.addTeam}
        onRemoveTeam={current.removeTeam} onUpdateTeam={current.updateTeam} />
    );
    fireEvent.click(screen.getAllByTestId('wizard-auto-assign-groups')[0]);
    view.unmount();
  };
  const planText = (): string => { try { return `${String(plan().length)} Spiele`; } catch { return 'kein Plan'; } };
  const sizesNow = (): number[] => {
    const counts = new Map<string, number>();
    groupsOfTeams().forEach((group) => counts.set(group ?? '-', (counts.get(group ?? '-') ?? 0) + 1));
    return [...counts.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, count]) => count);
  };
  return { wizard, change, groupsOfTeams, plan, planText, distributeOnTeamsStep, sizesNow };
}

describe('@GB-016 – geänderte Gruppenzahl lässt die Einteilung verfallen', () => {
  it.each([
    { name: 'T1 12 Teams 2→3', sizes: [6, 6], count: 3, after: [4, 4, 4], matches: 18, groups: ['A', 'B', 'C'] },
    { name: 'T2 9 Teams 3→2', sizes: [3, 3, 3], count: 2, after: [5, 4], matches: 16, groups: ['A', 'B'] },
    { name: 'T3 8 Teams 2→4', sizes: [4, 4], count: 4, after: [2, 2, 2, 2], matches: 4, groups: ['A', 'B', 'C', 'D'] },
    { name: 'T4 8 Teams 4→2', sizes: [2, 2, 2, 2], count: 2, after: [4, 4], matches: 12, groups: ['A', 'B'] },
  ])('$name: alle Teams ohne Gruppe, nach „automatisch zuweisen“ $after', ({ sizes, count, after, matches, groups }) => {
    const s = setup(sizes);
    const vorher = s.plan().length;
    s.change(count);
    expect(s.groupsOfTeams(), `Plan mit alter Einteilung: ${s.planText()} (vorher ${String(vorher)} Spiele)`)
      .toEqual(s.groupsOfTeams().map(() => undefined));
    s.distributeOnTeamsStep();
    expect(s.sizesNow()).toEqual(after);
    // @TM-177: der Gruppenwechsel setzt zugleich die Voreinstellung der Finalrunde – hier zählen die Gruppenspiele
    const gruppenspiele = s.plan().filter((m) => m.phase === 'groupStage');
    expect(gruppenspiele).toHaveLength(matches);
    expect([...new Set(gruppenspiele.map((m) => m.group))].sort()).toEqual(groups);
  });

  it('T6 dieselbe Zahl noch einmal lässt die Einteilung stehen', () => {
    const s = setup([6, 6]);
    s.change(2);
    expect(s.sizesNow()).toEqual([6, 6]);
  });

  it('T7 2→3: die Gruppenliste hat A, B, C; der eigene Name von A bleibt', () => {
    const wizard = renderHook(() => useTournamentWizard(
      { ...draft([3, 3]), groups: [{ id: 'A', customName: 'Löwen' }, { id: 'B' }] },
      () => Promise.resolve(false),
    ));
    act(() => wizard.result.current.updateForm('numberOfGroups', 3));
    expect(wizard.result.current.formData.groups).toEqual([{ id: 'A', customName: 'Löwen' }, { id: 'B' }, { id: 'C' }]);
    const current = wizard.result.current;
    render(
      <Step4_Teams formData={current.formData} onUpdate={current.updateForm} onAddTeam={current.addTeam}
        onRemoveTeam={current.removeTeam} onUpdateTeam={current.updateTeam} />
    );
    const select = screen.getAllByRole('combobox')[0] as HTMLSelectElement;
    const values = Array.from(select.options).map((o) => o.value).filter(Boolean);
    expect(values).toEqual(['A', 'B', 'C']);
  });

  it('T15 @W3-036: die Hand-Wahl aus der alten Einteilung gilt nach dem Wechsel nicht und wird gezählt', () => {
    const base: Tournament = { ...draft([6, 6]), refereeConfig: { mode: 'organizer', numberOfReferees: 2 } };
    const before = generateFullSchedule(base).allMatches;
    const wahl = before[0].referee === 1 ? 2 : 1;
    const withHand: Tournament = { ...base, refereeConfig: withHandReferee(base, before, before[0].id, wahl) };
    const wizard = renderHook(() => useTournamentWizard(withHand, () => Promise.resolve(false)));
    act(() => wizard.result.current.updateForm('numberOfGroups', 3));
    act(() => wizard.result.current.updateForm('teams',
      (wizard.result.current.formData.teams ?? []).map((t, i) => ({ ...t, group: ['A', 'B', 'C'][i % 3] }))));
    const schedule = generateFullSchedule(wizard.result.current.createDraftTournament());
    expect(schedule.staleHandReferees).toBe(1);
    expect(schedule.refereeConfig?.manualAssignments ?? {}).toEqual({});
  });

  it('T16 @W4-051: die Schätzung direkt nach dem Wechsel gleicht der nach dem Verteilen', () => {
    for (const data of [
      { ...draft([6, 6]), numberOfGroups: 3, teams: teamsIn([6, 6]).map(({ group: _group, ...team }) => team) },
      { ...draft([6, 6]), numberOfGroups: 3 }, // @GB-025: gespeicherter Entwurf mit Teams nur in A und B
    ]) {
      const verteilt = { ...data, teams: data.teams.map((t, i) => ({ ...t, group: ['A', 'B', 'C'][i % 3] })) };
      expect(estimateGroupPlan(data)).toEqual(estimateGroupPlan(verteilt));
      expect(estimateGroupPlan(data)?.group.matches).toBe(18);
    }
  });

  describe('Festlegen ohne Vorschau (Service)', () => {
    const repository = () => {
      const save = vi.fn(() => Promise.resolve());
      return { save, service: new TournamentCreationService({ save, get: () => Promise.resolve(null) } as unknown as ITournamentRepository) };
    };
    const unpassend = { ...draft([6, 6]), numberOfGroups: 3 };

    it('@GB-024: ohne Spiele weist publish() ab, bevor gespeichert oder ein Link erzeugt wird', async () => {
      const { save, service } = repository();
      await expect(service.publish(unpassend)).rejects.toThrow(/countMismatch/);
      expect(save).not.toHaveBeenCalled();
    });

    it('Altbestand mit Spielen bleibt speicherbar', async () => {
      const { save, service } = repository();
      const matches = generateFullSchedule(draft([6, 6])).allMatches.map((m, i) => ({
        id: m.id, round: i + 1, field: m.field, slotA: m.slotA, slotB: m.slotB, group: m.group, phase: m.phase, scheduledTime: m.startTime,
      }));
      await service.publish({ ...unpassend, publishedAt: '2029-12-02T10:00:00.000Z', matches });
      expect(save).toHaveBeenCalled();
    });
  });
});
