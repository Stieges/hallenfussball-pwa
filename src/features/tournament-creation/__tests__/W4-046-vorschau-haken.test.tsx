/**
 * @W4-046 „Die Vorschau zeigt immer den Spielplan, der beim Fertigstellen gespeichert wird“ (Befund
 * C-VORSCHAU-FINALRUNDE-GEHT-VERLOREN) und @W4-001 (dieselbe Endzeit): Olli nimmt in der Vorschau den Haken
 * „Halbfinale/Viertelfinale gleichzeitig austragen“ weg oder setzt ihn wieder. Das fertige Turnier hat dieselbe
 * Einstellung, dieselben Anstoßzeiten und Felder und dasselbe Ende wie die Vorschau.
 *
 * Echter Weg: Assistent (neues Turnier, echte Schritte) → Vorschau → Haken → „Turnier fertigstellen“ → gespeichertes
 * Turnier. Echter Spielplan-Erzeuger und echter Assistenten-Zustand; die Spielplan-Liste ist durch einen Mitschreiber
 * ersetzt, der den gezeigten Plan festhält.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import type { Tournament } from '../../../types/tournament';
import type { GeneratedSchedule } from '../../../core/generators';

vi.unmock('i18next');
vi.unmock('react-i18next');

import { initRealDeI18n } from '../../../test/realDeI18n';

await initRealDeI18n();

const spies = vi.hoisted(() => ({
  saved: [] as unknown[],
  shown: null as GeneratedSchedule | null,
  refereeChange: null as null | ((matchId: string, refereeNumber: number | null) => void),
  blocked: vi.fn<() => Promise<boolean>>(),
}));

vi.mock('../../../hooks/useMatchEntryGuard', () => ({
  useMatchEntryGuard: () => ({ blocks: spies.blocked }),
}));

vi.mock('../../../lib/supabase', () => ({ isSupabaseConfigured: false, supabase: null }));

vi.mock('../../../hooks/useRepository', () => {
  const repository = {
    save: (t: unknown) => { spies.saved.push(structuredClone(t)); return Promise.resolve(); },
    get: () => Promise.resolve(null),
    getAll: () => Promise.resolve([]),
    delete: () => Promise.resolve(),
  };
  return { useRepository: () => repository };
});

vi.mock('../../../hooks/useTournaments', () => ({
  useTournaments: () => ({ tournaments: [], saveTournament: vi.fn(() => Promise.resolve()) }),
}));

vi.mock('../../../hooks/useIsMobile', () => ({ useIsMobile: () => false }));

vi.mock('../../../hooks/useTournamentStartState', () => ({
  useTournamentStartState: () => ({ state: 'not-started', recheck: () => Promise.resolve('not-started' as const) }),
}));

vi.mock('../../../core/contexts/RepositoryContext', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../core/contexts/RepositoryContext')>()),
  useRepositories: () => ({ tournamentRepository: {} }),
}));

vi.mock('../../../lib/pdfExporter', () => ({ exportScheduleToPDF: vi.fn() }));

vi.mock('../../../components/ScheduleDisplay', () => ({
  ScheduleDisplay: (props: {
    schedule: GeneratedSchedule;
    onRefereeChange: (matchId: string, refereeNumber: number | null) => void;
  }) => {
    spies.shown = props.schedule;
    spies.refereeChange = props.onRefereeChange;
    return <div data-testid="schedule-display-stub" />;
  },
}));

vi.mock('../../../features/auth/hooks/useAuth', () => ({
  useAuth: () => ({ isAuthenticated: false, user: null, signIn: vi.fn(), signOut: vi.fn() }),
}));

vi.mock('../../../features/auth/hooks/useTournamentMembers', () => ({
  useTournamentMembers: () => ({ myMembership: null, members: [], isLoading: false }),
}));

const SEMIFINALS = 'Halbfinale gleichzeitig austragen';
const QUARTERFINALS = 'Viertelfinale gleichzeitig austragen';

const click = (element: Element): void => { fireEvent.click(element); };
const byTestId = (id: string): HTMLElement => screen.getByTestId(id);
const weiter = (): void => click(screen.getByRole('button', { name: 'Weiter' }));

function stepper(label: string, clicks: number): void {
  const group = screen.getByText(label, { selector: 'label' }).parentElement!;
  for (let i = 0; i < clicks; i++) { click(within(group).getByRole('button', { name: '+' })); }
}

/** Abschnitt „Finalrunde“ im Schritt „Modus“ aufklappen. */
const oeffneFinalrunde = (): void => {
  click(screen.getAllByRole('button', { name: /Finalrunde/ }).filter((b) => b.hasAttribute('aria-expanded')).slice(-1)[0]);
};

interface Setup { teams: 8; groups: 2; preset: 'top-4' | 'all-places'; schiedsrichter?: boolean }

/** Ein neues Turnier mit Gruppen und Finalrunde auf zwei Feldern, bis zur Vorschau. */
async function oeffneVorschau({ teams, groups, preset, schiedsrichter }: Setup): Promise<void> {
  const { TournamentCreationScreen } = await import('../../../screens/TournamentCreationScreen');
  const { ToastProvider } = await import('../../../components/ui/Toast');
  await (await import('i18next')).default.changeLanguage('de');
  const screenElement = (
    <TournamentCreationScreen
      onBack={() => undefined}
      onSave={() => undefined}
      onNavigateToLogin={() => undefined}
      onNavigateToRegister={() => undefined}
      onNavigateToProfile={() => undefined}
    />
  );
  const { container } = render(
    <MemoryRouter initialEntries={['/tournament/new']}>
      <ToastProvider>
        <Routes><Route path="/tournament/new" element={screenElement} /></Routes>
      </ToastProvider>
    </MemoryRouter>
  );
  const [titel, ort, datum, uhrzeit] = Array.from(container.querySelectorAll('input[required]'));
  fireEvent.change(titel, { target: { value: 'Hallencup Nord' } });
  fireEvent.change(ort, { target: { value: 'Sporthalle Nordheim' } });
  fireEvent.change(datum, { target: { value: '2030-01-05' } });
  fireEvent.change(uhrzeit, { target: { value: '09:00' } });
  weiter();
  click(byTestId('wizard-type-classic'));
  weiter();
  fireEvent.change(screen.getByLabelText('Grundsystem'), { target: { value: 'groupsAndFinals' } });
  stepper('Anzahl Teams', teams - 4);
  stepper('Anzahl Gruppen', groups - 2);
  stepper('Anzahl Felder', 1);
  oeffneFinalrunde();
  if (!screen.queryByTestId(`finals-preset-${preset}`)) { click(byTestId('finals-advanced-options-toggle')); }
  click(byTestId(`finals-preset-${preset}`));
  if (schiedsrichter) {
    click(screen.getAllByRole('button', { name: /Schiedsrichter/ }).find((b) => b.hasAttribute('aria-expanded'))!);
    fireEvent.change(screen.getByLabelText('Schiedsrichter-Modus'), { target: { value: 'organizer' } });
  }
  weiter();
  weiter();
  click(byTestId('wizard-generate-teams'));
  click(screen.getAllByTestId('wizard-auto-assign-groups')[0]);
  weiter();
  click(byTestId('wizard-show-preview'));
  await screen.findByTestId('preview-publish');
}

const shown = (): GeneratedSchedule => spies.shown!;
const haken = (name: string): HTMLInputElement => screen.getByRole<HTMLInputElement>('checkbox', { name });
const ende = (): string => byTestId('preview-end-time').textContent ?? '';

/** Spiel-IDs sind je Erzeugung neu; verglichen wird Anstoß, Feld, Runde, Gruppe und die Besetzung der Plätze. */
type Spiel = Pick<Tournament['matches'][number], 'field' | 'phase' | 'group' | 'finalType' | 'slotA' | 'slotB'> & { time?: Date | string };

const seite = (slot: Spiel['slotA']): string => (slot?.kind === 'team' ? slot.teamId : slot?.kind ?? '-');

const zeiten = (matches: Spiel[]): string[] =>
  matches.map((m) => [
    new Date(m.time as Date).toISOString(), `Feld ${String(m.field)}`, m.phase, m.group, m.finalType, seite(m.slotA), seite(m.slotB),
  ].join(' ')).sort();

const previewZeiten = (): string[] => zeiten(shown().allMatches.map((m) => ({ ...m, time: m.startTime })));

async function fertigstellen(): Promise<Tournament> {
  click(byTestId('preview-publish'));
  await waitFor(() => expect((spies.saved as Tournament[]).some((t) => t.status === 'published')).toBe(true));
  return (spies.saved as Tournament[]).filter((t) => t.status === 'published').slice(-1)[0];
}

const gespeicherteZeiten = (t: Tournament): string[] =>
  zeiten(t.matches.map((m) => ({ ...m, time: m.scheduledTime })));

const HALBFINALE: Setup = { teams: 8, groups: 2, preset: 'top-4' };
// Den Haken „Viertelfinale“ zeigt die Vorschau bei „Alle Plätze“. Heute gibt es Finalrunden nur mit 1 oder 2 Gruppen,
// also ohne Viertelfinalspiele: der Plan ändert sich nicht, die Einstellung muss trotzdem ankommen.
const VIERTELFINALE: Setup = { teams: 8, groups: 2, preset: 'all-places' };

beforeEach(() => {
  spies.saved.length = 0;
  spies.shown = null;
  spies.refereeChange = null;
  spies.blocked.mockReset().mockResolvedValue(false);
  localStorage.clear();
});

describe.each([
  [SEMIFINALS, 'parallelSemifinals' as const, HALBFINALE, true],
  [QUARTERFINALS, 'parallelQuarterfinals' as const, VIERTELFINALE, false],
])('@W4-046 Haken „%s“ aus der Vorschau', (label, key, setup, aendertPlan) => {
  it('weggenommen: das fertige Turnier hat Einstellung, Anstoßzeiten und Ende der Vorschau', async () => {
    await oeffneVorschau(setup);
    const vorher = { zeiten: previewZeiten(), ende: ende() };
    expect(haken(label).checked).toBe(true);

    click(haken(label));

    expect(previewZeiten().join() !== vorher.zeiten.join()).toBe(aendertPlan);
    expect(ende() !== vorher.ende).toBe(aendertPlan);
    const gezeigt = previewZeiten();
    const saved = await fertigstellen();
    expect.soft(saved.finalsConfig?.[key]).toBe(false);
    expect(gespeicherteZeiten(saved)).toEqual(gezeigt);
  }, 30000);

  it('weg und wieder gesetzt: das fertige Turnier spielt gleichzeitig wie die Vorschau', async () => {
    await oeffneVorschau(setup);
    const vorher = previewZeiten();
    click(haken(label));
    click(haken(label));

    expect(previewZeiten()).toEqual(vorher);
    const saved = await fertigstellen();
    expect.soft(saved.finalsConfig?.[key]).toBe(true);
    expect(gespeicherteZeiten(saved)).toEqual(vorher);
  }, 30000);
});

describe('@W4-046 Gegenbeispiele', () => {
  it('ohne Änderung: gespeichert wie vorgeschlagen, ohne neu gesetzte Haken-Einstellung', async () => {
    await oeffneVorschau(HALBFINALE);
    const gezeigt = previewZeiten();
    const saved = await fertigstellen();
    expect(saved.finalsConfig?.preset).toBe('top-4');
    expect(saved.finalsConfig?.parallelSemifinals).toBeUndefined();
    expect(gespeicherteZeiten(saved)).toEqual(gezeigt);
  }, 30000);

  it('die Schiedsrichter-Zuordnung aus der Vorschau bleibt erhalten, auch zusammen mit dem Haken', async () => {
    await oeffneVorschau(HALBFINALE);
    const matchId = shown().allMatches[0].id;
    act(() => { spies.refereeChange?.(matchId, 2); });
    click(haken(SEMIFINALS));

    const saved = await fertigstellen();
    expect(saved.refereeConfig?.manualAssignments).toEqual({ [matchId]: 2 });
    expect(saved.finalsConfig?.parallelSemifinals).toBe(false);
  }, 30000);
});

describe('@W4-046 Gegenbeispiel: gesperrte Änderung (@FU-090)', () => {
  it('mit erfassten Einträgen bleibt der Haken stehen und nichts wird übernommen', async () => {
    const { TournamentPreview } = await import('../TournamentPreview');
    const { generateFullSchedule } = await import('../../../core/generators');
    const { TournamentCreationService } = await import('../../../core/services/TournamentCreationService');
    const ids = Array.from({ length: 8 }, () => crypto.randomUUID());
    const base = new TournamentCreationService({} as never).createDraft({
      title: 'Cup', date: '2030-01-05', timeSlot: '09:00', numberOfFields: 2, numberOfTeams: 8, groupSystem: 'groupsAndFinals',
      finalsConfig: { preset: 'top-4' },
      teams: ids.map((id, i) => ({ id, name: `Team ${String(i)}`, group: i % 2 === 0 ? 'A' : 'B' })),
    });
    const schedule = generateFullSchedule(base);
    const onTournamentChange = vi.fn();
    spies.blocked.mockResolvedValue(true);
    render(
      <TournamentPreview
        tournament={{ ...base, matches: [{ id: 'm1' } as Tournament['matches'][number]] }}
        schedule={schedule}
        onEdit={() => undefined}
        onPublish={() => undefined}
        onTournamentChange={onTournamentChange}
      />
    );

    click(haken(SEMIFINALS));

    await waitFor(() => expect(spies.blocked).toHaveBeenCalled());
    expect(onTournamentChange).not.toHaveBeenCalled();
    expect(haken(SEMIFINALS).checked).toBe(true);
  });
});

describe('@W4-046 Befund: von Hand gesetzter Schiedsrichter', () => {
  // Befund, nicht Teil dieser Behebung: die Zuordnung hängt an der Spiel-ID, und jede Neuerzeugung vergibt neue IDs.
  // Die Einstellung wird gespeichert (Test oben), wirkt aber auf kein Spiel.
  it.fails('der gewählte Schiedsrichter steht am selben Spiel im fertigen Turnier', async () => {
    await oeffneVorschau({ ...HALBFINALE, schiedsrichter: true });
    const spiel = shown().allMatches.find((m) => m.referee === 1);
    expect(spiel).toBeDefined();
    act(() => { spies.refereeChange?.(spiel?.id ?? '', 2); });

    const saved = await fertigstellen();
    const amSelbenPlatz = saved.matches.find((m) => m.field === spiel?.field
      && new Date(m.scheduledTime ?? 0).getTime() === spiel.startTime.getTime());
    expect(amSelbenPlatz?.referee).toBe(2);
  }, 30000);
});

describe('@W4-046 Zurück in den Assistenten', () => {
  it('der Haken steht dort wie in der Vorschau, auch im gespeicherten Entwurf', async () => {
    await oeffneVorschau(HALBFINALE);
    click(haken(SEMIFINALS));
    click(byTestId('preview-edit'));

    await waitFor(() => expect((spies.saved as Tournament[]).slice(-1)[0]?.finalsConfig?.parallelSemifinals).toBe(false));
    click(screen.getByRole('tab', { name: /Modus/ }));
    oeffneFinalrunde();
    expect(screen.getByRole<HTMLInputElement>('checkbox', { name: /Halbfinal/ }).checked).toBe(false);
  }, 30000);
});
