/**
 * B1.5 PR 2b-1 – Schätzung, Zusammenfassung, Vorschau, Neu-Planen und Festlegen rechnen mit derselben abgeleiteten
 * Finalrunde (@TM-229, @TM-004), mit den echten Gruppengrößen ohne entfernte Teams (@TM-247). Die gespeicherte
 * Einstellung bleibt. Schalter der neuen Vorlagen an, sonst wäre „ohne Ableitung“ nicht zu unterscheiden.
 * `:teil`: der sichtbare Hinweis (@TM-229) und die offene Auswahl (@TM-247) folgen mit PR 2b-2.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import type { FinalsConfig, Match, Tournament } from '../../../types/tournament';

vi.mock('../../../core/generators/finalsSwitches', () => ({
  FINALS_ALLOCATION_ENABLED: false, FINALS_ROUND_OF_16_ENABLED: false, FINALS_NEW_TEMPLATES_ENABLED: true,
}));
vi.unmock('i18next');
vi.unmock('react-i18next');
vi.mock('../../../hooks/useMatchEntryGuard', () => ({ useMatchEntryGuard: () => ({ blocks: () => Promise.resolve(false) }) }));
vi.mock('../../../lib/supabase', () => ({ isSupabaseConfigured: false, supabase: null }));
vi.mock('../../../components/ScheduleDisplay', () => ({ ScheduleDisplay: () => <div data-testid="schedule-display-stub" /> }));

import { initRealDeI18n } from '../../../test/realDeI18n';
import { testUuid } from '../../../test/testIds';
import { generateFullSchedule, type GeneratedSchedule } from '../../../core/generators';
import { TournamentCreationService } from '../../../core/services/TournamentCreationService';
import { appTranslator } from '../../../lib/pdf/appTranslator';
import { buildPdfTexts } from '../../../lib/pdf/translations';
import { buildReplanPreview, applyReplan } from '../utils/replan';
import { planForHostSummary } from '../utils/hostOpeningSummary';
import { summaryFacts } from '../utils/summaryFacts';
import { estimateGroupPlan } from '../utils/groupPlanEstimate';
import { hasStructuralChanges } from '../utils/structuralChanges';
import { useGroupPlanEstimate } from '../hooks/useGroupPlanEstimate';
import { useHostSummary } from '../hooks/useHostSummary';
import { plannedGroupSizes } from '../model/finalsChoices';
import { TournamentPreview } from '../TournamentPreview';
import { FinalsPlacementOptions } from '../components/FinalsPlacementOptions';

await initRealDeI18n();

const service = new TournamentCreationService({ get: () => Promise.resolve(null), save: () => Promise.resolve() } as never);

/** Entwurf mit Gruppen zu `sizes` Teams, zwei Felder; `removed` = zusätzlich entfernte Teams in der letzten Gruppe. */
function draft(sizes: number[], finalsConfig: FinalsConfig, removed = 0): Tournament {
  const letters = sizes.flatMap((size, group) => Array<string>(size).fill(String.fromCharCode(65 + group)));
  const lastGroup = String.fromCharCode(64 + sizes.length);
  const teams = [...letters, ...Array<string>(removed).fill(lastGroup)].map((group, i) => ({
    id: testUuid(i + 1), name: `Team ${String(i + 1)}`, group, ...(i >= letters.length ? { isRemoved: true } : {}),
  }));
  return service.createDraft({
    title: 'Hallencup Nord', date: '2030-01-05', timeSlot: '09:00', numberOfFields: 2, groupSystem: 'groupsAndFinals',
    numberOfGroups: sizes.length, numberOfTeams: letters.length, teams, finalsConfig,
    groups: sizes.map((_, group) => ({ id: String.fromCharCode(65 + group) })),
  });
}

/** Gespeicherte Spiele wie nach dem Festlegen mit „Top 4“ (Halbfinale). */
function withStoredSemifinals(tournament: Tournament): Tournament {
  const plan = generateFullSchedule({ ...tournament, finalsConfig: { preset: 'top-4' } });
  const matches: Match[] = plan.allMatches.map((m, i) => ({
    id: m.id, round: i + 1, field: m.field, slot: m.slot, slotA: m.slotA, slotB: m.slotB, originA: m.originA,
    originB: m.originB, group: m.group, phase: m.phase, finalType: m.finalType, label: m.label,
    isFinal: m.phase !== 'groupStage', scheduledTime: m.startTime, matchNumber: m.matchNumber,
  }));
  return { ...tournament, matches };
}

/** Altes „Top 8“ bei 2 Gruppen zu je 5 Teams, gespielt als Halbfinale. */
const OLD_TOP8 = (): Tournament => withStoredSemifinals(draft([5, 5], { preset: 'top-8' }));

const koPhases = (schedule: GeneratedSchedule): string[] =>
  schedule.allMatches.filter((m) => m.phase !== 'groupStage').map((m) => String(m.phase)).sort();
const numbering = (schedule: GeneratedSchedule): string[] =>
  schedule.allMatches.map((m, i) => `${String(m.matchNumber ?? i + 1)} ${String(m.phase)} ${m.finalType ?? '-'}`);
const HALF = ['final', 'final', 'semifinal', 'semifinal'];

function replanSchedule(tournament: Tournament): GeneratedSchedule {
  const result = buildReplanPreview(tournament);
  if (result.status !== 'preview') { throw new Error(`Neu-Planen nicht möglich: ${result.status}`); }
  return result.schedule;
}

const pdfTexts = buildPdfTexts(appTranslator('de'), 'de');

afterEach(() => { vi.useRealTimers(); });

describe('@TM-229:teil altes „Top 8“ mit gespeichertem Halbfinale: überall dieselbe Finalrunde', () => {
  it('Voraussetzung: ohne gespeicherte Spiele plant 2×5 „Top 8“ ein Viertelfinale', () => {
    expect(koPhases(generateFullSchedule(draft([5, 5], { preset: 'top-8' })))).toContain('quarterfinal');
  });

  it('Neu-Planen bleibt Halbfinale, auch nach „Abbrechen“ und erneutem Neu-Planen (c)', () => {
    const stored = OLD_TOP8();
    const first = replanSchedule(stored);
    expect(koPhases(first)).not.toContain('quarterfinal');
    const second = replanSchedule(stored); // Abbrechen ändert nichts: derselbe Stand
    expect(numbering(second)).toEqual(numbering(first));
    const preview = buildReplanPreview(stored);
    if (preview.status !== 'preview') { throw new Error('keine Vorschau'); }
    const confirmed = applyReplan(stored, preview);
    expect(confirmed.finalsConfig?.preset).toBe('top-8'); // die Ableitung wird nie gespeichert
    expect(koPhases(replanSchedule(confirmed))).not.toContain('quarterfinal');
  });

  it('die Zusammenfassung zum Veranstalter plant dieselben Spielnummern wie das Neu-Planen', () => {
    const stored = OLD_TOP8();
    const plan = planForHostSummary(stored);
    expect(plan).not.toBeNull();
    expect(numbering(plan!)).toEqual(numbering(replanSchedule(stored)));
  });

  it('die Schätzung rechnet dieselbe Finalrunde wie das Neu-Planen', () => {
    const stored = OLD_TOP8();
    const finals = replanSchedule(stored).allMatches.filter((m) => m.phase !== 'groupStage');
    expect(estimateGroupPlan(stored)?.finals.matches).toBe(finals.length);
    expect(estimateGroupPlan(stored)?.durationMinutes).toBe(estimateGroupPlan({ ...stored, finalsConfig: { preset: 'top-4' } })?.durationMinutes);
  });

  it('Gegenbeispiel: ausdrücklich 8 Teams (`placements` gesetzt) plant ein Viertelfinale', () => {
    const stored = { ...OLD_TOP8(), finalsConfig: { preset: 'top-8' as const, placements: [3] } };
    expect(koPhases(replanSchedule(stored))).toContain('quarterfinal');
  });

  it('die Schätzung im Schritt rechnet neu, wenn gespeicherte Spiele dazukommen', () => {
    vi.useFakeTimers();
    const fresh = draft([5, 5], { preset: 'top-8' });
    const { result, rerender } = renderHook((data: Tournament) => useGroupPlanEstimate(data), { initialProps: fresh });
    act(() => { vi.advanceTimersByTime(1000); });
    const eight = result.current!.durationMinutes;
    rerender({ ...fresh, matches: OLD_TOP8().matches });
    act(() => { vi.advanceTimersByTime(1000); });
    expect(result.current!.durationMinutes).toBeLessThan(eight);
  });

  it('die Veranstalter-Angaben rechnen neu, wenn Finalrunde oder gespeicherte Spiele wechseln', () => {
    const base = draft([5, 5], { preset: 'top-8' });
    const hosts = { ...base, hostTeamIds: [testUuid(1), testUuid(2)] };
    const expected = (data: Tournament): number | undefined => planForHostSummary(data)?.allMatches.length;
    const { result, rerender } = renderHook((data: Tournament) => {
      const summary = useHostSummary(data);
      return { summary, plan: expected(data) };
    }, { initialProps: hosts });
    const before = result.current.summary;
    rerender({ ...hosts, matches: OLD_TOP8().matches });
    expect(result.current.summary).not.toBe(before);
    const afterMatches = result.current.summary;
    rerender({ ...hosts, matches: hosts.matches, finalsConfig: { preset: 'final-only' } });
    expect(result.current.summary).not.toBe(afterMatches);
  });
});

describe('@TM-004:teil altes „Alle Plätze“ ab 4 Gruppen: überall erzeugbar, gespeichert bleibt „Alle Plätze“', () => {
  const ALL_PLACES = (): Tournament => draft([4, 4, 4, 4], { preset: 'all-places' });

  it('Festlegen', async () => {
    const published = await service.publish(ALL_PLACES());
    expect(published.matches.filter((m) => m.phase !== 'groupStage')).toHaveLength(4);
    expect(published.finalsConfig?.preset).toBe('all-places');
  });

  it('Neu-Planen und Veranstalter-Zusammenfassung', () => {
    expect(koPhases(replanSchedule(ALL_PLACES()))).toEqual(HALF);
    expect(koPhases(planForHostSummary(ALL_PLACES())!)).toEqual(HALF);
  });

  it('Zusammenfassung vor dem Festlegen nennt die Spielzahl', () => {
    expect(summaryFacts(ALL_PLACES(), pdfTexts).matchCount).toBe(4 * 6 + 4);
  });

  it('Schätzung', () => {
    expect(estimateGroupPlan(ALL_PLACES())).not.toBeNull();
  });

  it('Vorschau: ein Haken plant ohne Fehler neu, gespeichert bleibt die ursprüngliche Einstellung (H3)', async () => {
    const stored = ALL_PLACES();
    const onTournamentChange = vi.fn<(t: Tournament) => void>();
    render(
      <TournamentPreview
        tournament={stored}
        schedule={generateFullSchedule({ ...stored, finalsConfig: { preset: 'top-4', placements: [3] } })}
        onEdit={() => undefined}
        onPublish={() => undefined}
        onTournamentChange={onTournamentChange}
      />
    );
    fireEvent.click(screen.getByRole('checkbox', { name: 'Halbfinale gleichzeitig austragen' }));
    await waitFor(() => expect(onTournamentChange).toHaveBeenCalled());
    expect(screen.queryByTestId('schedule-error-banner')).toBeNull();
    expect(onTournamentChange.mock.calls[0][0].finalsConfig).toEqual({ ...stored.finalsConfig, parallelSemifinals: false });
  });
});

describe('@TM-247:teil echte Gruppengrößen ohne entfernte Teams', () => {
  it('ein entferntes Team zählt nicht mit: 6 und 4 Teams bleiben 6 und 4', () => {
    expect(plannedGroupSizes(draft([6, 4], { preset: 'top-4' }, 1))).toEqual([6, 4]);
  });

  it('auch wenn die eingestellte Teamzahl das entfernte Team noch mitzählt', () => {
    const data = draft([6, 4], { preset: 'top-4' }, 1);
    expect(plannedGroupSizes({ ...data, numberOfTeams: 11 })).toEqual([6, 4]);
  });

  it('ohne vollständige Zuteilung: gleichmäßig verteilt', () => {
    expect(plannedGroupSizes({ numberOfGroups: 2, numberOfTeams: 10, teams: [] })).toEqual([5, 5]);
  });

  it('die Ableitung sieht die kleinste Gruppe ohne das entfernte Team: kein Spiel um Platz 7', async () => {
    // Gruppe B: 3 aktive + 1 entferntes Team; mit ihm gezählt, würde ein Spiel um Platz 7 verlangt
    const data = draft([4, 3], { preset: 'all-places' }, 1);
    const withoutRemoved = { ...data, teams: data.teams.filter((team) => !team.isRemoved) };
    const { withEffectiveFinals } = await import('../../../core/generators/finalsChoice');
    expect(withEffectiveFinals(data).finalsConfig?.placements).toEqual([3, 5]);
    expect(withEffectiveFinals(data).finalsConfig).toEqual(withEffectiveFinals(withoutRemoved).finalsConfig);
  });
});

describe('@TM-229:teil Finalrunde unabhängig von der Reihenfolge vergleichen', () => {
  const base = draft([4, 4], { preset: 'top-4', placements: [3, 5], tiebreaker: 'shootout' });
  const withConfig = (finalsConfig: FinalsConfig): Tournament => ({ ...base, finalsConfig });

  it('`placements` entfernt und gleich wieder gesetzt: keine Änderung', () => {
    const { placements: _placements, preset, ...rest } = base.finalsConfig!;
    expect(hasStructuralChanges(base, withConfig({ ...rest, preset, placements: [5, 3] }))).toBe(false);
  });

  it.each<[string, FinalsConfig]>([
    ['Plätze entfernt', { preset: 'top-4', tiebreaker: 'shootout' }],
    ['leere Liste', { preset: 'top-4', placements: [], tiebreaker: 'shootout' }],
    ['andere Wahl', { preset: 'final-only', placements: [3, 5], tiebreaker: 'shootout' }],
  ])('Gegenbeispiel %s: Änderung', (_name, config) => {
    expect(hasStructuralChanges(base, withConfig(config))).toBe(true);
  });
});

const QUARTER = 'Viertelfinale gleichzeitig austragen';

describe('@W4-046 Haken „Viertelfinale gleichzeitig“ nur, wenn der Plan ein Viertelfinale hat', () => {
  const preview = (tournament: Tournament, onTournamentChange?: (t: Tournament) => void): void => {
    render(
      <TournamentPreview
        tournament={tournament}
        schedule={generateFullSchedule(tournament)}
        onEdit={() => undefined}
        onPublish={() => undefined}
        onTournamentChange={onTournamentChange}
      />
    );
  };

  it('Vorschau mit Viertelfinale: Haken da, weggenommen wird er übernommen und der Plan neu gerechnet', async () => {
    const onTournamentChange = vi.fn<(t: Tournament) => void>();
    preview(draft([4, 4, 4, 4], { preset: 'top-8' }), onTournamentChange);
    const before = screen.getByTestId('preview-end-time').textContent;
    fireEvent.click(screen.getByRole('checkbox', { name: QUARTER }));
    await waitFor(() => expect(onTournamentChange).toHaveBeenCalled());
    expect(onTournamentChange.mock.calls[0][0].finalsConfig?.parallelQuarterfinals).toBe(false);
    expect(screen.getByRole<HTMLInputElement>('checkbox', { name: QUARTER }).checked).toBe(false);
    expect(screen.getByTestId('preview-end-time').textContent).not.toBe(before);
  });

  it('Gegenbeispiel Vorschau: „Alle Plätze“ mit 2 Gruppen ohne Viertelfinale: kein Haken', () => {
    const tournament = draft([4, 4], { preset: 'all-places' });
    preview(tournament);
    expect(screen.queryByRole('checkbox', { name: QUARTER })).toBeNull();
    expect(screen.getByRole('checkbox', { name: 'Halbfinale gleichzeitig austragen' })).toBeTruthy();
  });

  const modus = (tournament: Tournament): void => {
    render(<FinalsPlacementOptions formData={tournament} onUpdate={() => undefined} />);
  };

  it('Schritt „Modus“ mit Viertelfinale: Haken da', () => {
    modus(draft([4, 4, 4, 4], { preset: 'top-8' }));
    expect(screen.getByRole('checkbox', { name: /Viertelfinal/ })).toBeTruthy();
  });

  it.each<[string, Tournament]>([
    ['„Alle Plätze“ 2×4', draft([4, 4], { preset: 'all-places' })],
    ['altes „Top 8“ mit gespeichertem Halbfinale', OLD_TOP8()],
    ['nicht erzeugbar (3 Gruppen)', draft([4, 4, 4], { preset: 'top-8' })],
  ])('Gegenbeispiel Schritt „Modus“, %s: kein Viertelfinal-Haken', (_name, tournament) => {
    modus(tournament);
    expect(screen.queryByRole('checkbox', { name: /Viertelfinal/ })).toBeNull();
    expect(screen.getByRole('checkbox', { name: /Halbfinal/ })).toBeTruthy();
  });
});
