/**
 * B1.5 PR 2b-2 – Finalrunde für 4 und 8 Gruppen öffnen (Record Turniermodi). Geprüft mit dem ECHTEN Schalter.
 * Frage „Wie viele Teams spielen die Finalrunde?“ (@TM-175, @TM-176), Platzierungsspiele (@TM-004), Voreinstellung
 * (@TM-172, @TM-177, @TM-245, @TM-246), altes „Top 8“ (@TM-229), Grund vor dem Festlegen (@TM-247).
 * „Keine Finalrunde“ bleibt (@TM-248), unmögliches Platzierungsspiel abwählbar (@TM-249).
 * `:teil` – @TM-175/@TM-176 für 3, 5, 6, 7 Gruppen und 16 Teams folgt mit den Zuteilplätzen bzw. dem Achtelfinale.
 */
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import type { FinalsConfig, Match, Tournament } from '../../../types/tournament';

vi.unmock('i18next');
vi.unmock('react-i18next');
vi.mock('../../../lib/supabase', () => ({ isSupabaseConfigured: false, supabase: null }));
vi.mock('../../../hooks/useRepository', () => ({
  useRepository: () => ({
    get: vi.fn(() => Promise.resolve(null)),
    getAll: vi.fn(() => Promise.resolve([])),
    save: vi.fn(() => Promise.resolve()),
    delete: vi.fn(() => Promise.resolve()),
  }),
}));

import en from '../../../i18n/locales/en/wizard.json';
import { initRealDeI18n } from '../../../test/realDeI18n';
import { testUuid } from '../../../test/testIds';
import { useTournamentWizard, type UseTournamentWizardReturn } from '../../../hooks/useTournamentWizard';
import { generateFullSchedule, type GeneratedSchedule } from '../../../core/generators';
import { generateScheduleForReading } from '../../../core/generators/scheduleWithoutFinalsFallback';
import { FinalsTemplateError } from '../../../core/generators/finalsTemplates';
import { withEffectiveFinals } from '../../../core/generators/finalsChoice';
import { TournamentCreationService } from '../../../core/services/TournamentCreationService';
import { countTournamentMatches } from '../utils/smartConfigCalculator';
import { durationFigures } from '../utils/durationEstimate';
import { finalsSuggestionKey } from '../utils/finalsErrorText';
import { FinalsConfiguration } from '../components/FinalsConfiguration';
import { FinalsDefaultNotice, FinalsNoticeProvider } from '../components/FinalsDefaultNotice';

await initRealDeI18n();

const service = new TournamentCreationService({ get: () => Promise.resolve(null), save: () => Promise.resolve() } as never);

function Wizard({ onApi, initial }: { onApi: (api: UseTournamentWizardReturn) => void; initial?: Tournament }) {
  const api = useTournamentWizard(initial, () => Promise.resolve(false));
  onApi(api);
  return (
    <FinalsNoticeProvider value={api.finalsNotice}>
      <FinalsDefaultNotice formData={api.formData} />
      {api.formData.groupSystem === 'groupsAndFinals' && (
        <FinalsConfiguration formData={api.formData} onUpdate={api.updateForm} />
      )}
    </FinalsNoticeProvider>
  );
}

/** Neuer Entwurf „Gruppen + Finalrunde“, danach Teams und Gruppen wie am Stepper. */
function wizard(order: ReadonlyArray<['numberOfTeams' | 'numberOfGroups', number]> = []) {
  const ref: { api?: UseTournamentWizardReturn } = {};
  render(<Wizard onApi={(api) => { ref.api = api; }} />);
  const set = <K extends keyof Tournament>(field: K, value: Tournament[K]) => { act(() => { ref.api!.updateForm(field, value); }); };
  set('groupSystem', 'groupsAndFinals');
  for (const [field, value] of order) { set(field, value); }
  return { set, form: () => ref.api!.formData, config: () => ref.api!.formData.finalsConfig! };
}

const sized = (groups: number, perGroup: number) => wizard([['numberOfTeams', groups * perGroup], ['numberOfGroups', groups]]);
const card = (preset: string) => screen.queryByTestId(`finals-preset-${preset}`);
const offered = () => ['final-only', 'top-4', 'top-8', 'top-16'].filter((preset) => card(preset) !== null);
const checked = () => screen.getAllByRole('radio').filter((el) => el.getAttribute('aria-checked') === 'true').map((el) => el.dataset.testid);
const place = (n: number) => screen.queryByTestId<HTMLInputElement>(`finals-place-${String(n)}`);
const notice = () => screen.queryByTestId('finals-default-notice');
const choose = (preset: string) => { fireEvent.click(screen.getByTestId(`finals-preset-${preset}`)); };

describe('@TM-175:teil Angebot und Voreinstellung je Gruppenzahl und -größe', () => {
  it.each<[number, number, string[], string]>([
    [2, 4, ['final-only', 'top-4'], 'top-4'],
    [2, 5, ['final-only', 'top-4', 'top-8'], 'top-4'],
    [4, 3, ['top-4', 'top-8'], 'top-4'],
    [8, 2, ['top-8'], 'top-8'],
    [8, 3, ['top-8'], 'top-8'],
  ])('%i Gruppen zu je %i: angeboten %j, vorgewählt %s', (groups, perGroup, presets, preset) => {
    sized(groups, perGroup);
    expect(offered()).toEqual(presets);
    expect(card('none')).not.toBeNull();
    expect(checked()).toEqual([`finals-preset-${preset}`]);
  });

  it('jede Wahl nennt Teams und K.-o.-Spiele, die Spielzahl folgt dem Häkchen', () => {
    sized(4, 4);
    expect(card('top-4')).toHaveTextContent('4 Teams');
    expect(card('top-4')).toHaveTextContent('4 K.\u2011o.\u2011Spiele');
    expect(card('top-8')).toHaveTextContent('8 Teams');
    expect(card('top-8')).toHaveTextContent('8 K.\u2011o.\u2011Spiele');
    fireEvent.click(place(3)!);
    expect(card('top-4')).toHaveTextContent('3 K.\u2011o.\u2011Spiele');
    sized(2, 4);
    expect(screen.getAllByTestId('finals-preset-final-only')[0]).toHaveTextContent('1 K.\u2011o.\u2011Spiel');
  });

  it.each([3, 5, 6, 7])('%i Gruppen: keine Finalrunde wählbar, die App sagt, dass es noch nicht geht', (groups) => {
    sized(groups, 3);
    expect(offered()).toEqual([]);
    expect(checked()).toEqual(['finals-preset-none']);
    expect(screen.getByTestId('finals-not-offered')).toHaveTextContent(`Bei ${String(groups)} Gruppen noch nicht möglich.`);
  });
});

describe('@TM-176:teil was nicht aufgeht, wird mit Grund nicht angeboten', () => {
  it.each<[number, number]>([[2, 4], [4, 2], [3, 3]])('%i Gruppen zu je %i: 8 Teams nicht wählbar, Grund genannt', (groups, perGroup) => {
    sized(groups, perGroup);
    expect(card('top-8')).toBeNull();
    expect(screen.getByTestId('finals-not-offered')).toHaveTextContent('8 Teams');
  });

  it('5 Gruppen zu je 2: jede Finalrunde nicht wählbar', () => {
    sized(5, 2);
    expect(offered()).toEqual([]);
    expect(screen.getByTestId('finals-not-offered').textContent).toBeTruthy();
  });
});

describe('@TM-172 4 Gruppen: Halbfinale der Gruppensieger ist voreingestellt', () => {
  it('voreingestellt mit Spiel um Platz 3; 8 Teams gibt ein Viertelfinale und schreibt [3], abgewählt []', () => {
    const w = sized(4, 4);
    expect(w.config().preset).toBe('top-4');
    expect(w.config().placements).toBeUndefined();
    expect(place(3)!.checked).toBe(true);
    expect(place(5)).toBeNull();
    choose('top-8');
    expect(w.config()).toMatchObject({ preset: 'top-8', placements: [3] });
    fireEvent.click(place(3)!);
    expect(w.config().placements).toEqual([]);
  });

  it.each<[string, ReadonlyArray<['numberOfTeams' | 'numberOfGroups', number]>]>([
    ['erst Teams, dann Gruppen', [['numberOfTeams', 16], ['numberOfGroups', 4]]],
    ['erst Gruppen, dann Teams', [['numberOfGroups', 4], ['numberOfTeams', 16]]],
  ])('%s ergibt 4 Teams in der Finalrunde', (_name, order) => {
    expect(wizard(order).config().preset).toBe('top-4');
  });
});

describe('@TM-004 Platzierungsspiele je Platz', () => {
  it('2 Gruppen, 4 Teams: Platz 3 vorgewählt, 5 und 7 wählbar; alles abwählbar', () => {
    const w = sized(2, 4);
    expect([place(3)!.checked, place(5)!.checked, place(7)!.checked]).toEqual([true, false, false]);
    fireEvent.click(place(7)!);
    fireEvent.click(place(5)!);
    expect(w.config()).toMatchObject({ preset: 'top-4', placements: [3, 5, 7] });
    for (const n of [3, 5, 7]) { fireEvent.click(place(n)!); }
    expect(w.config().placements).toEqual([]);
  });

  it('Gegenbeispiel: mit 3 Teams je Gruppe gibt es kein Spiel um Platz 7', () => {
    sized(2, 3);
    expect(place(5)).not.toBeNull();
    expect(place(7)).toBeNull();
  });

  it('2×4 mit Platz 7, dann 2×3: nur Platz 7 entfällt, mit Meldung', () => {
    const w = sized(2, 4);
    fireEvent.click(place(5)!);
    fireEvent.click(place(7)!);
    w.set('numberOfTeams', 6);
    expect(w.config()).toMatchObject({ preset: 'top-4', placements: [3, 5] });
    expect(notice()).toHaveTextContent('Platz 7');
  });
});

describe('@TM-177 geänderte Gruppenzahl: Voreinstellung mit Meldung', () => {
  it('20 Teams, 2 Gruppen, 8 Teams → 4 Gruppen: 4 Teams, Meldung, placements entfernt', () => {
    const w = sized(2, 10);
    choose('top-8');
    w.set('numberOfGroups', 4);
    expect(w.config().preset).toBe('top-4');
    expect(w.config().placements).toBeUndefined();
    expect(notice()).toHaveTextContent('4 Gruppen');
    expect(notice()).toHaveTextContent('4 Teams');
  });

  it('2 Gruppen mit Platz 3, 5 und 7 → 4 Gruppen: placements entfernt', () => {
    const w = sized(2, 4);
    fireEvent.click(place(5)!);
    fireEvent.click(place(7)!);
    w.set('numberOfGroups', 4);
    expect(w.config().placements).toBeUndefined();
  });

  it('Gegenbeispiel: ändert sich die Wahl nicht, gibt es keine Meldung', () => {
    const w = sized(4, 4);
    w.set('numberOfGroups', 2);
    expect(w.config().preset).toBe('top-4');
    expect(notice()).toBeNull();
  });

  it('die Meldung verschwindet, sobald Olli selbst wählt', () => {
    const w = sized(2, 10);
    choose('top-8');
    w.set('numberOfGroups', 4);
    choose('top-8');
    expect(notice()).toBeNull();
  });

  it('die Regel bei Unentschieden bleibt (@W2A-008)', () => {
    const w = sized(2, 10);
    act(() => { fireEvent.change(screen.getByTestId('tiebreaker-all'), { target: { value: 'goldenGoal' } }); });
    w.set('numberOfGroups', 3);
    w.set('numberOfGroups', 4);
    expect(w.config().tiebreaker).toBe('goldenGoal');
  });
});

describe('@TM-245 unmöglich gewordene Wahl', () => {
  it('10 Teams, 2 Gruppen, selbst 8 Teams → 8 Teams: 4 Teams, mit Meldung', () => {
    const w = sized(2, 5);
    choose('top-8');
    w.set('numberOfTeams', 8);
    expect(w.config().preset).toBe('top-4');
    expect(w.config().placements).toBeUndefined();
    expect(notice()).toHaveTextContent('Voreinstellung');
  });

  it('Gegenbeispiel: die eigene Wahl bleibt, solange sie aufgeht', () => {
    const w = sized(2, 6);
    choose('final-only');
    w.set('numberOfTeams', 8);
    expect(w.config().preset).toBe('final-only');
    expect(notice()).toBeNull();
  });
});

describe('@TM-246 die nicht selbst gewählte Finalrunde folgt der Teamzahl', () => {
  it('neues Turnier: 4 Teams → „Keine Finalrunde“, 8 Teams → 4 Teams, ohne Meldung', () => {
    const w = wizard();
    expect(w.config().preset).toBe('none');
    w.set('numberOfTeams', 8);
    expect(w.config().preset).toBe('top-4');
    expect(notice()).toBeNull();
  });

  it('Gegenbeispiel: selbst gewählte „Keine Finalrunde“ bleibt', () => {
    const w = sized(2, 4);
    choose('none');
    w.set('numberOfTeams', 10);
    expect(w.config().preset).toBe('none');
  });
});

/** Gespeichertes Turnier mit Gruppen zu `perGroup` Teams. */
function stored(perGroup: number[], finalsConfig: FinalsConfig): Tournament {
  const letters = perGroup.flatMap((size, group) => Array<string>(size).fill(String.fromCharCode(65 + group)));
  return service.createDraft({
    title: 'Hallencup Nord', date: '2030-01-05', timeSlot: '09:00', numberOfFields: 2, groupSystem: 'groupsAndFinals',
    numberOfGroups: perGroup.length, numberOfTeams: letters.length, finalsConfig,
    teams: letters.map((group, i) => ({ id: testUuid(i + 1), name: `Team ${String(i + 1)}`, group })),
    groups: perGroup.map((_, group) => ({ id: String.fromCharCode(65 + group) })),
  });
}

function withSemifinals(tournament: Tournament): Tournament {
  const plan = generateFullSchedule({ ...tournament, finalsConfig: { preset: 'top-4' } });
  const matches: Match[] = plan.allMatches.map((m, i) => ({
    id: m.id, round: i + 1, field: m.field, slot: m.slot, slotA: m.slotA, slotB: m.slotB, originA: m.originA,
    originB: m.originB, group: m.group, phase: m.phase, finalType: m.finalType, label: m.label,
    isFinal: m.phase !== 'groupStage', scheduledTime: m.startTime, matchNumber: m.matchNumber,
  }));
  return { ...tournament, matches };
}

const OLD_TOP8 = () => withSemifinals(stored([5, 5], { preset: 'top-8', tiebreaker: 'shootout' }));

const writes = vi.fn<(config: FinalsConfig) => void>();
function Editor({ initial }: { initial: Tournament }) {
  const [data, setData] = useState(initial);
  return (
    <FinalsConfiguration
      formData={data}
      onUpdate={(field, value) => {
        if (field === 'finalsConfig') { writes(value as FinalsConfig); }
        setData((prev) => ({ ...prev, [field]: value }));
      }}
    />
  );
}
function editor(initial: Tournament) {
  writes.mockClear();
  render(<Editor initial={initial} />);
  return () => writes.mock.calls.at(-1)?.[0];
}
const koPhases = (schedule: GeneratedSchedule) => new Set(schedule.allMatches.map((m) => m.phase).filter((p) => p !== 'groupStage'));

describe('@TM-229 altes „Top 8“ bei 2 Gruppen', () => {
  it('(a) beim Öffnen steht „Bisher kommen 4 Teams“, 4 Teams ist gewählt, nichts wird geschrieben', () => {
    editor(OLD_TOP8());
    expect(screen.getByTestId('finals-four-so-far')).toHaveTextContent('Bisher kommen 4 Teams in die Finalrunde.');
    expect(checked()).toEqual(['finals-preset-top-4']);
    expect(screen.queryByTestId('tiebreaker-round-quarterfinal')).toBeNull();
    choose('top-4');
    expect(writes).not.toHaveBeenCalled();
  });

  it('(d) ausdrücklich 8 Teams gibt ein Viertelfinale', () => {
    const tournament = OLD_TOP8();
    const last = editor(tournament);
    choose('top-8');
    expect(last()).toMatchObject({ preset: 'top-8', placements: [3], tiebreaker: 'shootout' });
    expect(koPhases(generateFullSchedule(withEffectiveFinals({ ...tournament, finalsConfig: last(), matches: [] }, tournament.matches)))).toContain('quarterfinal');
  });

  it('(e) Platz 3 abwählen schreibt „Top 4“ ohne Platzierungsspiele', () => {
    const last = editor(OLD_TOP8());
    fireEvent.click(place(3)!);
    expect(last()).toMatchObject({ preset: 'top-4', placements: [] });
  });

  it('die Entscheidungsregel speichert die abgeleitete Wahl nicht mit', () => {
    const last = editor(OLD_TOP8());
    fireEvent.change(screen.getByTestId('tiebreaker-all'), { target: { value: 'goldenGoal' } });
    expect(last()).toMatchObject({ preset: 'top-8', tiebreaker: 'goldenGoal' });
    expect(last()?.placements).toBeUndefined();
  });

  it('das Parallel-Häkchen speichert die abgeleitete Wahl nicht mit', () => {
    const last = editor(OLD_TOP8());
    fireEvent.click(screen.getByRole('checkbox', { name: 'Halbfinale gleichzeitig austragen' }));
    expect(last()).toMatchObject({ preset: 'top-8', parallelSemifinals: false });
    expect(last()?.placements).toBeUndefined();
  });
});

describe('@W2A-007 die Regelzeilen nennen nur Runden, die der Plan hat', () => {
  it('ohne Platzierungsspiel keine Zeile „Platzierungsspiele“', () => {
    editor(stored([4, 4], { preset: 'top-4', placements: [], tiebreaker: 'shootout' }));
    fireEvent.click(screen.getByTestId('tiebreaker-by-round-knopf'));
    expect(screen.getByTestId('tiebreaker-round-semifinal')).toBeTruthy();
    expect(screen.queryByTestId('tiebreaker-round-placement')).toBeNull();
  });

  it('8 Teams bei 4 Gruppen: Viertelfinale, Halbfinale, Finale, Platzierungsspiele', () => {
    editor(stored([4, 4, 4, 4], { preset: 'top-8', tiebreaker: 'shootout' }));
    fireEvent.click(screen.getByTestId('tiebreaker-by-round-knopf'));
    for (const round of ['quarterfinal', 'semifinal', 'final', 'placement']) {
      expect(screen.getByTestId(`tiebreaker-round-${round}`)).toBeTruthy();
    }
  });
});

describe('@TM-247 Grund vor dem Festlegen', () => {
  const reasonOf = (tournament: Tournament): string => {
    try {
      generateFullSchedule(withEffectiveFinals(tournament));
    } catch (error) {
      if (error instanceof FinalsTemplateError) { return error.textKey; }
      throw error;
    }
    return 'kein Grund';
  };

  it('von Hand 6 und 4 Teams, 8 Teams gewählt: kein Spielplan, Grund „Gruppen zu klein“', async () => {
    const tournament = stored([6, 4], { preset: 'top-8', placements: [3] });
    expect(reasonOf(tournament)).toBe('groupTooSmallForField');
    await expect(service.publish(tournament)).rejects.toBeInstanceOf(FinalsTemplateError);
  });

  it('Platz 7 gewählt, aber eine Gruppe hat nur 3 Teams: Grund vor dem Festlegen', () => {
    expect(reasonOf(stored([5, 3], { preset: 'top-4', placements: [3, 7] }))).toBe('placementGroupTooSmall');
  });

  it('Gegenbeispiel: 5 und 5 mit 8 Teams erzeugt den Plan', () => {
    expect(reasonOf(stored([5, 5], { preset: 'top-8', placements: [3] }))).toBe('kein Grund');
  });
});

describe('@TM-004 altes „Alle Plätze“ ab 3 Gruppen ohne gespeicherte Spiele', () => {
  it('Lesepfad und Ansicht zeigen die abgeleitete Finalrunde', () => {
    const tournament = stored([4, 4, 4, 4], { preset: 'all-places' });
    for (const schedule of [generateScheduleForReading(tournament), generateFullSchedule(tournament)]) {
      expect(koPhases(schedule)).toEqual(new Set(['semifinal', 'final']));
    }
  });
});

describe('@W4-021 Schätzung und Empfehlung nennen keine gesperrte Finalrunde', () => {
  it('abgewähltes Spiel um Platz 3 zählt nicht mit', () => {
    expect(countTournamentMatches(16, { groupCount: 4, finalsPlan: 'top-4', finalsPlacements: [] })).toBe(27);
  });

  it('die Formel der Dauer zählt wie die Empfehlung', () => {
    const figures = (groups: number, preset: FinalsConfig['preset']) => durationFigures(
      { groupSystem: 'groupsAndFinals', numberOfTeams: 16, numberOfGroups: groups, numberOfFields: 2, finalsConfig: { preset } }, null, null,
    )?.finalsMatches;
    expect([figures(4, 'top-8'), figures(4, 'all-places'), figures(5, 'top-8'), figures(8, 'top-16')]).toEqual([8, 4, 0, 8]);
  });

  it('der Rat bei gesperrter Gruppenzahl nennt zuerst „ohne Finalrunde“ (eigener Schlüssel)', () => {
    const key = (textKey: 'followsLater' | 'roundOf16Follows') => finalsSuggestionKey(new FinalsTemplateError('GROUPS_NOT_SUPPORTED', textKey, 'x'));
    expect([key('followsLater'), key('roundOf16Follows')]).toEqual(['replan.suggestionFinals.followsLater', 'replan.suggestionFinals.roundOf16']);
  });
});

/** Teams von Hand auf die Gruppen verteilt (wie im Schritt „Teams“). */
const handTeams = (perGroup: number[]) => perGroup
  .flatMap((size, group) => Array<string>(size).fill(String.fromCharCode(65 + group)))
  .map((group, i) => ({ id: testUuid(i + 1), name: `Team ${String(i + 1)}`, group }));

describe('@TM-249 ein gewähltes, nicht mehr mögliches Platzierungsspiel lässt sich abwählen', () => {
  it('Platz 7 gewählt, von Hand 5 und 3: bleibt angehakt mit Grund, abwählbar, danach gibt es einen Plan', () => {
    const w = sized(2, 4);
    fireEvent.click(place(7)!);
    w.set('teams', handTeams([5, 3]));
    expect(place(7)?.checked).toBe(true);
    expect(screen.getByTestId('finals-places')).toHaveTextContent('Für das Spiel um Platz 7 braucht jede Gruppe mindestens 4 Teams');
    fireEvent.click(place(7)!);
    expect(place(7)).toBeNull();
    expect(w.config().placements).toEqual([3]);
    expect(() => generateFullSchedule(stored([5, 3], w.config()))).not.toThrow();
  });

  it('Gegenbeispiel: zwei unmögliche Plätze, abgewählt wird nur der angetippte', () => {
    const w = sized(2, 4);
    fireEvent.click(place(5)!);
    fireEvent.click(place(7)!);
    w.set('teams', handTeams([6, 2]));
    expect([place(5)?.checked, place(7)?.checked]).toEqual([true, true]);
    fireEvent.click(place(7)!);
    expect(w.config().placements).toEqual([3, 5]);
    expect(place(5)?.checked).toBe(true);
  });
});

/** Gespeicherter Entwurf, im Assistenten geöffnet. */
function reopened(initial: Tournament) {
  const ref: { api?: UseTournamentWizardReturn } = {};
  render(<Wizard initial={initial} onApi={(api) => { ref.api = api; }} />);
  const set = <K extends keyof Tournament>(field: K, value: Tournament[K]) => { act(() => { ref.api!.updateForm(field, value); }); };
  return { set, config: () => ref.api!.formData.finalsConfig! };
}
const checkedPlaces = () => [3, 5, 7].filter((n) => place(n)?.checked === true);

describe('@TM-229 ein altes „Alle Plätze“ zählt nie als unberührte Voreinstellung', () => {
  const old = () => reopened(stored([4, 4], { preset: 'all-places', tiebreaker: 'shootout' }));

  it.each([9, 10, 11, 12, 16])('8 → %i Teams: Wahl und Plätze bleiben, ohne Meldung', (teams) => {
    const w = old();
    w.set('numberOfTeams', teams);
    expect(w.config()).toMatchObject({ preset: 'all-places' });
    expect(w.config().placements).toBeUndefined();
    expect(checkedPlaces()).toEqual([3, 5, 7]);
    expect(notice()).toBeNull();
  });

  it.each<[number, number[], string[]]>([
    [7, [3, 5], ['Platz 7']],
    [6, [3, 5], ['Platz 7']],
    [4, [3], ['Platz 5', 'Platz 7']],
  ])('8 → %i Teams: die Wahl bleibt gespeichert, es bleiben %j und die Meldung nennt %j', (teams, places, gone) => {
    const w = old();
    w.set('numberOfTeams', teams);
    expect(w.config()).toMatchObject({ preset: 'all-places' });
    expect(checkedPlaces()).toEqual(places);
    for (const text of gone) { expect(notice()).toHaveTextContent(text); }
  });

  it('wieder genug Teams: alle Plätze sind zurück', () => {
    const w = old();
    w.set('numberOfTeams', 6);
    w.set('numberOfTeams', 8);
    expect(checkedPlaces()).toEqual([3, 5, 7]);
  });

  it('geht „4 Teams“ nicht mehr auf, gilt die Voreinstellung mit Meldung', () => {
    const w = old();
    w.set('numberOfTeams', 3);
    expect(w.config().preset).toBe('none');
    expect(notice()).toHaveTextContent('Voreinstellung');
  });

  it('ein altes „Top 8“ bei 2 Gruppen bleibt bei geänderter Teamzahl gespeichert', () => {
    const w = reopened(OLD_TOP8());
    w.set('numberOfTeams', 12);
    expect(w.config().preset).toBe('top-8');
  });
});

describe('@TM-248 selbst gewähltes „Keine Finalrunde“ bleibt bei geänderter Gruppenzahl', () => {
  it('16 Teams, 2 → 3 → 4 Gruppen: weiter „Keine“, ohne Meldung', () => {
    const w = sized(2, 8);
    choose('none');
    w.set('numberOfGroups', 3);
    w.set('numberOfGroups', 4);
    expect(w.config().preset).toBe('none');
    expect(checked()).toEqual(['finals-preset-none']);
    expect(notice()).toBeNull();
  });

  it('auch die bei 3 Gruppen angetippte „Keine“ ist eine Wahl', () => {
    const w = sized(3, 4);
    choose('none');
    w.set('numberOfGroups', 4);
    expect(w.config().preset).toBe('none');
  });

  it('auch nach Speichern und erneutem Öffnen', () => {
    const w = reopened(stored([8, 8], { preset: 'none', placements: [] }));
    w.set('numberOfGroups', 4);
    expect(w.config().preset).toBe('none');
  });

  it('Gegenbeispiel: nie gewählt, 3 → 4 Gruppen: Voreinstellung 4 Teams', () => {
    const w = sized(2, 8);
    w.set('numberOfGroups', 3);
    expect(w.config().preset).toBe('none');
    w.set('numberOfGroups', 4);
    expect(w.config().preset).toBe('top-4');
  });
});

describe('@TM-176 Texte: Gruppenzahl im Grund, Zahl und Wort bleiben zusammen', () => {
  // bei 3 Gruppen sind es 4 Teams, bei 5 bis 7 erst 8 Teams (4 Teams: „Nicht jeder Gruppensieger …“)
  it.each([[3, 4], [5, 8], [6, 8], [7, 8]])('%i Gruppen: „%i Teams: Bei so vielen Gruppen noch nicht möglich.“', (groups, teams) => {
    sized(groups, 3);
    expect(screen.getByTestId('finals-not-offered')).toHaveTextContent(`${String(teams)} Teams: Bei ${String(groups)} Gruppen noch nicht möglich.`);
  });

  it('zwischen Zahl und „K.-o.-Spiele“ wird nicht umgebrochen', () => {
    sized(4, 4);
    expect(card('top-4')!.textContent).toContain('4\u00a0K.\u2011o.\u2011Spiele');
  });

  it('Englisch: ein Begriff „final round“, derselbe Aufbau für den Grund', () => {
    const texts = JSON.stringify([en.finalsQuestion, en.replan.suggestionFinals, en.finalsError]);
    expect(texts).not.toMatch(/(?<![-\w])finals\b/i); // „Semi-finals“ bleibt
    expect(en.finalsError.followsLater).toBe('Not yet possible with {{groups}} groups.');
  });
});

describe('@TM-004 gleichzeitige Spiele sehen aus wie der Rest des Kastens', () => {
  it('Überschrift „Gleichzeitige Spiele“, Häkchen im selben Grün wie die Platzierungsspiele', () => {
    const w = sized(4, 4);
    w.set('numberOfFields', 2);
    expect(screen.getByRole('heading', { name: 'Gleichzeitige Spiele' })).toBeTruthy();
    const box = screen.getByRole<HTMLInputElement>('checkbox', { name: 'Halbfinale gleichzeitig austragen' });
    expect(box.style.accentColor).toBe(place(3)!.style.accentColor);
  });

  it('Englisch: „Simultaneous matches“', () => {
    expect(en.finalsConfig.parallelization.title).toBe('Simultaneous matches');
  });
});
