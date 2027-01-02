/**
 * @W2A-084 „Punkte“ lässt sich bei den Platzierungsregeln nicht ausschalten (Record `2026-09-27_wizard-regelinhalte`,
 * Befund C-WIZ-REGELN-ALLE-AUS). Echter Bedienweg: `useTournamentWizard` → `Step2_ModeAndSystem`; Tabelle über
 * `rankTournamentGroup`. Gegenbeispiel: ein schon festgelegtes Turnier bleibt, wie es ist.
 */
import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, renderHook, screen, within } from '@testing-library/react';
import { useTournamentWizard } from '../../../hooks/useTournamentWizard';
import { Step2_ModeAndSystem } from '../Step2_ModeAndSystem';
import { defaultPlacementLogic } from '../../../core/standings/placementDefaults';
import { rankTournamentGroup } from '../../../core/standings/tournamentTable';
import { createMockMatch, createMockTeam } from '../../../test/factories';
import type { PlacementCriterion, Tournament } from '../../../types/tournament';
import { ToastProvider } from '../../../components/ui/Toast/ToastContext';
import { i18nWrapper } from '../../tournament-management/standings/__tests__/tieTestKit';

vi.unmock('i18next');
vi.unmock('react-i18next');

const save = vi.fn((_t: Tournament) => Promise.resolve());
vi.mock('../../../hooks/useRepository', () => ({
  useRepository: () => ({
    get: vi.fn(() => Promise.resolve(null)),
    getAll: vi.fn(() => Promise.resolve([])),
    save,
    delete: vi.fn(() => Promise.resolve()),
  }),
}));

const pointsOff = (): PlacementCriterion[] => defaultPlacementLogic().map((c) => (c.id === 'points' ? { ...c, enabled: false } : c));
const pointsMissing = (): PlacementCriterion[] => defaultPlacementLogic().filter((c) => c.id !== 'points');

const draft = (over: Partial<Tournament> = {}): Tournament => ({
  id: 'turnier-w2a084',
  title: 'Nikolausturnier',
  date: '2030-01-01',
  location: { name: 'Halle' },
  numberOfTeams: 6,
  numberOfGroups: 1,
  mode: 'classic',
  placementLogic: defaultPlacementLogic(),
  groupSystem: 'roundRobin',
  teams: [],
  matches: [],
  status: 'draft',
  lastVisitedStep: 3,
  ...over,
}) as unknown as Tournament;

async function showStep(tournament: Tournament | undefined, lang: 'de' | 'en' = 'de') {
  const Wrapper = await i18nWrapper(lang);
  const wizard = renderHook(() => useTournamentWizard(tournament, () => Promise.resolve(false)));
  const element = () => (
    <Wrapper><ToastProvider><Step2_ModeAndSystem
      formData={wizard.result.current.formData}
      onUpdate={wizard.result.current.updateForm}
      onMovePlacementLogic={wizard.result.current.movePlacementLogic}
      onTogglePlacementLogic={wizard.result.current.togglePlacementLogic}
      onReorderPlacementLogic={wizard.result.current.reorderPlacementLogic}
    /></ToastProvider></Wrapper>
  );
  const view = render(element());
  const sync = () => view.rerender(element());
  fireEvent.click(screen.getByRole('button', { name: lang === 'de' ? /Tabellenregeln/ : /Table rules/i }));
  return { wizard, sync };
}

const pointsRow = () => within(screen.getByRole('list', { name: /Platzierungskriterien|Placement criteria/ })).getByRole('listitem', { name: /^(Punkte|Points),/ });
const toggleNames = /Kriterium (de)?aktivieren|(Activate|Deactivate) criterion/i;
const enabledIds = (logic: PlacementCriterion[] | undefined) => (logic ?? []).filter((c) => c.enabled).map((c) => c.id);

describe('@W2A-084 „Punkte“ bleibt immer an', () => {
  it('alles Abschaltbare aus: „Punkte“ bleibt an, ohne Schalter, mit Hinweis „immer an“ (auch im Vorlesetext)', async () => {
    const { wizard, sync } = await showStep(undefined);
    for (;;) {
      const off = screen.queryAllByRole('button', { name: /Kriterium deaktivieren/ });
      if (off.length === 0) { break; }
      fireEvent.click(off[0]);
      sync();
    }
    expect(enabledIds(wizard.result.current.formData.placementLogic)).toEqual(['points']);
    expect(within(pointsRow()).queryByRole('button', { name: toggleNames })).toBeNull();
    expect(within(pointsRow()).getByText('immer an')).toBeVisible();
    expect(pointsRow().getAttribute('aria-label')).toMatch(/^Punkte, Position 1 von 4, immer an$/);
  });

  it('danach steht in der Tabelle das Team mit 6 Punkten vor dem Team mit 3 Punkten', async () => {
    const { wizard, sync } = await showStep(undefined);
    for (const index of [1, 2, 3]) {
      act(() => { wizard.result.current.togglePlacementLogic(index); });
      sync();
    }
    act(() => { wizard.result.current.togglePlacementLogic(0); }); // „Punkte“ lässt sich auch so nicht ausschalten
    const teams = ['x', 'y', 'z'].map((id) => createMockTeam({ id, name: id }));
    const game = (teamA: string, teamB: string) => createMockMatch({ id: `${teamA}${teamB}`, teamA, teamB, scoreA: 1, scoreB: 0, matchStatus: 'finished' });
    // Eingabereihenfolge umgekehrt zur erwarteten: ohne Sortierung stünde z (0 Punkte) vorn
    const table = rankTournamentGroup({
      ...(wizard.result.current.formData as Tournament),
      teams: [...teams].reverse(),
      matches: [game('x', 'y'), game('x', 'z'), game('y', 'z')],
      pointSystem: { win: 3, draw: 1, loss: 0 },
    }, '');
    expect(table.rows.map((r) => [r.team.id, r.points, r.place])).toEqual([['x', 6, 1], ['y', 3, 2], ['z', 0, 3]]);
  });

  it('die Reihenfolge lässt sich weiter ändern, „Punkte“ bleibt an und ohne Schalter', async () => {
    const { wizard, sync } = await showStep(undefined);
    fireEvent.click(within(pointsRow()).getByRole('button', { name: 'Nach unten verschieben' }));
    sync();
    expect(wizard.result.current.formData.placementLogic?.map((c) => c.id)).toEqual(['directComparison', 'points', 'goalDifference', 'goalsFor']);
    expect(enabledIds(wizard.result.current.formData.placementLogic)).toContain('points');
    expect(within(pointsRow()).queryByRole('button', { name: toggleNames })).toBeNull();
    expect(within(pointsRow()).getByText('immer an')).toBeVisible();
  });

  it.each([
    ['ausgeschaltet', pointsOff(), ['points', 'directComparison', 'goalDifference', 'goalsFor']],
    ['fehlt', pointsMissing(), ['points', 'directComparison', 'goalDifference', 'goalsFor']],
    ['ausgeschaltet an dritter Stelle', [pointsOff()[1], pointsOff()[2], pointsOff()[0]], ['directComparison', 'goalDifference', 'points']],
  ])('Entwurf, in dem „Punkte“ %s ist: im Assistenten wieder an', async (_fall, logic, order) => {
    const { wizard } = await showStep(draft({ placementLogic: logic }));
    expect(wizard.result.current.formData.placementLogic?.map((c) => c.id)).toEqual(order);
    expect(wizard.result.current.formData.placementLogic?.find((c) => c.id === 'points')?.enabled).toBe(true);
    expect(within(pointsRow()).getByText('immer an')).toBeVisible();
    // @W5-039: Öffnen allein gilt nicht als Änderung
    expect(wizard.result.current.lastSavedDataRef.current).toBe(JSON.stringify(wizard.result.current.formData));
  });

  it('der wieder eingeschaltete Wert wird mit dem Entwurf gespeichert', async () => {
    save.mockClear();
    const { wizard } = await showStep(draft({ placementLogic: pointsOff() }));
    await act(async () => { await wizard.result.current.saveDraft(); });
    expect(save.mock.calls[0][0].placementLogic.find((c) => c.id === 'points')?.enabled).toBe(true);
  });

  it.each([
    ['festgelegt', { status: 'published' as const, publishedAt: '2030-01-01T08:00:00.000Z' }],
    ['abgeschlossen', { status: 'published' as const, lifecycleStatus: 'finished' as const }],
    ['schon einmal freigegeben', { status: 'draft' as const, publishedAt: '2030-01-01T08:00:00.000Z' }],
  ])('Gegenbeispiel: ein %ses Turnier bleibt unverändert', async (_fall, over) => {
    const { wizard, sync } = await showStep(draft({ ...over, placementLogic: pointsOff() }));
    expect(wizard.result.current.formData.placementLogic).toEqual(pointsOff());
    // Kein „immer an“, solange es nicht stimmt; einschalten geht, danach steht der Hinweis
    expect(within(pointsRow()).queryByText('immer an')).toBeNull();
    fireEvent.click(within(pointsRow()).getByRole('button', { name: /Kriterium aktivieren/ }));
    sync();
    expect(within(pointsRow()).getByText('immer an')).toBeVisible();
    expect(within(pointsRow()).queryByRole('button', { name: toggleNames })).toBeNull();
  });

  it('englisch: „always on“, auch im Vorlesetext', async () => {
    await showStep(undefined, 'en');
    expect(within(pointsRow()).getByText('always on')).toBeVisible();
    expect(pointsRow().getAttribute('aria-label')).toMatch(/^Points, position 1 of 4, always on$/);
  });
});

describe('@W2A-085 Regelzeilen: Beschriftung', () => {
  it.each([
    ['de', 'Aktiv', 'Inaktiv'],
    ['en', 'Active', 'Inactive'],
  ] as const)('%s: der Vorlesename des Schalters beginnt mit dem sichtbaren Text', async (lang, on, off) => {
    const { sync } = await showStep(undefined, lang);
    const toggles = () => screen.getAllByRole('button', { name: toggleNames });
    for (const toggle of toggles()) { expect(toggle.getAttribute('aria-label')?.startsWith(toggle.textContent ?? '?')).toBe(true); }
    expect(toggles()[0].textContent).toBe(on);
    fireEvent.click(toggles()[0]);
    sync();
    expect(toggles()[0].textContent).toBe(off);
    expect(toggles()[0].getAttribute('aria-label')?.startsWith(off)).toBe(true);
  });

  it.each([
    ['de', '1 aktives Kriterium', '4 aktive Kriterien'],
    ['en', '1 active criterion', '4 active criteria'],
  ] as const)('%s: Einzahl im Abschnittskopf', async (lang, one, four) => {
    const { wizard, sync } = await showStep(undefined, lang);
    expect(screen.getByText(four)).toBeVisible();
    for (const index of [1, 2, 3]) {
      act(() => { wizard.result.current.togglePlacementLogic(index); });
      sync();
    }
    expect(screen.getByText(one)).toBeVisible();
  });
});
