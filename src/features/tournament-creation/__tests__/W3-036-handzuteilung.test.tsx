/**
 * @W3-036 „Eine Hand-Zuteilung in der Vorschau des Assistenten bleibt beim Fertigstellen erhalten“ (Befund
 * C-VORSCHAU-SR-HANDZUORDNUNG-OHNE-WIRKUNG). Echter Weg: Assistent → Vorschau → Block „Manuelle
 * Schiedsrichter-Zuweisung“ → „Turnier fertigstellen“ → gespeichertes Turnier. Echter Spielplan-Erzeuger; nur die
 * Spielplan-Liste ist durch einen Mitschreiber ersetzt. „Am selben Spiel“ heißt: Paarung, Runde, Anstoß und Feld.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act, within, cleanup } from '@testing-library/react';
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
  ScheduleDisplay: (props: { schedule: GeneratedSchedule }) => {
    spies.shown = props.schedule;
    return <div data-testid="schedule-display-stub" />;
  },
}));

vi.mock('../../../features/auth/hooks/useAuth', () => ({
  useAuth: () => ({ isAuthenticated: false, user: null, signIn: vi.fn(), signOut: vi.fn() }),
}));

vi.mock('../../../features/auth/hooks/useTournamentMembers', () => ({
  useTournamentMembers: () => ({ myMembership: null, members: [], isLoading: false }),
}));

const click = (element: Element): void => { fireEvent.click(element); };
const byTestId = (id: string): HTMLElement => screen.getByTestId(id);
const weiter = (): void => click(screen.getByRole('button', { name: 'Weiter' }));

function stepper(label: string, clicks: number, knopf: '+' | '−' = '+'): void {
  const group = screen.getByText(label, { selector: 'label' }).parentElement!;
  for (let i = 0; i < clicks; i++) { click(within(group).getByRole('button', { name: knopf })); }
}

const oeffne = (name: RegExp): void => {
  const taste = screen.getAllByRole('button', { name }).filter((b) => b.hasAttribute('aria-expanded')).slice(-1)[0];
  if (taste.getAttribute('aria-expanded') !== 'true') { click(taste); }
};

type Modus = 'organizer' | 'teams';

async function assistent(existingTournament?: Tournament, quickEditMode = false): Promise<HTMLElement> {
  const { TournamentCreationScreen } = await import('../../../screens/TournamentCreationScreen');
  const { ToastProvider } = await import('../../../components/ui/Toast');
  await (await import('i18next')).default.changeLanguage('de');
  const element = (
    <TournamentCreationScreen
      existingTournament={existingTournament}
      quickEditMode={quickEditMode}
      onBack={() => undefined}
      onSave={() => undefined}
      onNavigateToLogin={() => undefined}
      onNavigateToRegister={() => undefined}
      onNavigateToProfile={() => undefined}
    />
  );
  const { container } = render(
    <MemoryRouter initialEntries={[existingTournament ? '/tournament/x/edit' : '/tournament/new']}>
      <ToastProvider>
        <Routes>
          <Route path="/tournament/new" element={element} />
          <Route path="*" element={element} />
        </Routes>
      </ToastProvider>
    </MemoryRouter>
  );
  return container;
}

/** Ein neues Turnier mit 8 Teams, 2 Gruppen, 2 Feldern, Halbfinale und Schiedsrichtern, bis zur Vorschau. */
async function oeffneVorschau(modus: Modus = 'organizer'): Promise<void> {
  const container = await assistent();
  const [titel, ort, datum, uhrzeit] = Array.from(container.querySelectorAll('input[required]'));
  fireEvent.change(titel, { target: { value: 'Hallencup Nord' } });
  fireEvent.change(ort, { target: { value: 'Sporthalle Nordheim' } });
  fireEvent.change(datum, { target: { value: '2030-01-05' } });
  fireEvent.change(uhrzeit, { target: { value: '09:00' } });
  weiter();
  click(byTestId('wizard-type-classic'));
  weiter();
  fireEvent.change(screen.getByLabelText('Grundsystem'), { target: { value: 'groupsAndFinals' } });
  stepper('Anzahl Teams', 4);
  stepper('Anzahl Felder', 1);
  oeffne(/Finalrunde/);
  if (!screen.queryByTestId('finals-preset-top-4')) { click(byTestId('finals-advanced-options-toggle')); }
  click(byTestId('finals-preset-top-4'));
  oeffne(/Schiedsrichter/);
  fireEvent.change(screen.getByLabelText('Schiedsrichter-Modus'), { target: { value: modus } });
  if (modus === 'organizer') { stepper('Anzahl Schiedsrichter', 2); }
  weiter();
  weiter();
  click(byTestId('wizard-generate-teams'));
  click(screen.getAllByTestId('wizard-auto-assign-groups')[0]);
  weiter();
  await zeigeVorschau();
}

async function zeigeVorschau(): Promise<void> {
  click(byTestId('wizard-show-preview'));
  await screen.findByTestId('preview-publish');
}

const shown = (): GeneratedSchedule => spies.shown!;

interface Spiel { paarung: string; runde: string; anstoss: string; feld: number; sr: number | undefined }

type Seite = Tournament['matches'][number]['slotA'];
const seite = (slot: Seite | undefined): string => (slot?.kind === 'team' ? slot.teamId : slot?.kind ?? '-');

const spielAus = (m: Pick<Tournament['matches'][number], 'slotA' | 'slotB' | 'phase' | 'group' | 'label' | 'field' | 'referee'>, anstoss: Date | string): Spiel => ({
  paarung: `${seite(m.slotA)} ${seite(m.slotB)}`,
  runde: `${m.phase ?? ''} ${m.group ?? ''} ${m.label ?? ''}`,
  anstoss: new Date(anstoss).toISOString(),
  feld: m.field,
  sr: m.referee,
});
const sortiert = (spiele: Spiel[]): Spiel[] => [...spiele].sort((a, b) => a.anstoss.localeCompare(b.anstoss) || a.feld - b.feld);
const gezeigt = (): Spiel[] => sortiert(shown().allMatches.map((m) => spielAus(m, m.startTime)));
const gespeichert = (t: Tournament): Spiel[] => sortiert(t.matches.map((m) => spielAus(m, m.scheduledTime!)));

/** Block „Manuelle Schiedsrichter-Zuweisung“ aufklappen. */
const oeffneEditor = (): void => {
  if (document.querySelector('[data-testid^="referee-select-"]')) { return; }
  click(screen.getByRole('heading', { name: /Manuelle Schiedsrichter-Zuweisung/ }));
};

/** Wählt im Block beim `nr`-ten Spiel (0 = erstes) einen anderen Schiedsrichter und liefert ihn. */
async function waehle(nr: number, wunsch?: number): Promise<number> {
  oeffneEditor();
  const spiel = shown().allMatches[nr];
  const select = byTestId(`referee-select-${spiel.id}`) as HTMLSelectElement;
  // ein anderer als der vorgeschlagene, aus dem, was die Auswahl anbietet
  const neu = wunsch ?? Number(Array.from(select.options).map((o) => o.value).find((v) => v !== '' && v !== String(spiel.referee)));
  await act(async () => { fireEvent.change(select, { target: { value: String(neu) } }); await Promise.resolve(); });
  const trotzdem = screen.queryByRole('button', { name: 'Trotzdem zuweisen' });
  if (trotzdem) { await act(async () => { click(trotzdem); await Promise.resolve(); }); }
  return neu;
}

const finalIndex = (label: RegExp): number => shown().allMatches.findIndex((m) => label.test(m.label ?? ''));
const ohneTote = (t: Tournament): boolean =>
  Object.keys(t.refereeConfig?.manualAssignments ?? {}).every((id) => t.matches.some((m) => m.id === id));

async function fertigstellen(knopf = 'preview-publish'): Promise<Tournament> {
  click(byTestId(knopf));
  await waitFor(() => expect((spies.saved as Tournament[]).some((t) => t.status === 'published')).toBe(true));
  return (spies.saved as Tournament[]).filter((t) => t.status === 'published').slice(-1)[0];
}

const hinweis = (): HTMLElement | null => screen.queryByTestId('referee-hand-stale-hint');

/** Zurück in den Schritt „Modus“, etwas ändern, wieder in die Vorschau. */
async function aendereModus(aendern: () => void): Promise<void> {
  click(byTestId('preview-edit'));
  click(screen.getByRole('tab', { name: /Modus/ }));
  aendern();
  weiter();
  weiter();
  weiter();
  await zeigeVorschau();
}

beforeEach(() => {
  spies.saved.length = 0;
  spies.shown = null;
  spies.blocked.mockReset().mockResolvedValue(false);
  localStorage.clear();
});

describe.each<Modus>(['organizer', 'teams'])('@W3-036 Hand-Zuteilung im Modus %s', (modus) => {
  it('die Vorschau zeigt die Wahl weiter und das fertige Turnier trägt sie am selben Spiel', async () => {
    await oeffneVorschau(modus);
    const vorher = gezeigt()[3].sr;

    const sr = await waehle(3);

    expect(sr).not.toBe(vorher);
    expect(shown().allMatches[3].referee).toBe(sr);
    const plan = gezeigt();
    const saved = await fertigstellen();
    expect(gespeichert(saved)).toEqual(plan);
    const spiel = saved.matches.find((m) => m.matchNumber === shown().allMatches[3].matchNumber)!;
    expect(spiel.referee).toBe(sr);
    expect(saved.refereeConfig?.manualAssignments).toEqual({ [spiel.id]: sr });
    expect(saved.refereeConfig?.handAssignments).toBeUndefined();
    expect(hinweis()).toBeNull();
  }, 30000);
});

describe('@W3-036 mehrere Wahlen', () => {
  it('Gruppenspiel und Halbfinale nacheinander: beide bleiben', async () => {
    await oeffneVorschau();
    const erste = await waehle(3);
    const hf = finalIndex(/Halbfinale/);
    const zweite = await waehle(hf);

    expect([shown().allMatches[3].referee, shown().allMatches[hf].referee]).toEqual([erste, zweite]);
    const plan = gezeigt();
    const saved = await fertigstellen();
    expect(gespeichert(saved)).toEqual(plan);
    expect(Object.keys(saved.refereeConfig?.manualAssignments ?? {})).toHaveLength(2);
    expect(ohneTote(saved)).toBe(true);
  }, 30000);

  it('zurückgenommen: die Verteilung ist wieder die automatische, nichts bleibt liegen', async () => {
    await oeffneVorschau();
    const automatisch = gezeigt();
    await waehle(3);
    expect(gezeigt()).not.toEqual(automatisch);
    click(byTestId('referee-reset'));
    await act(async () => { click(screen.getByRole('button', { name: 'Zurücksetzen' })); await Promise.resolve(); });

    await waitFor(() => expect(gezeigt()).toEqual(automatisch));
    const saved = await fertigstellen();
    expect(gespeichert(saved)).toEqual(automatisch);
    expect(saved.refereeConfig?.manualAssignments ?? {}).toEqual({});
    expect(saved.refereeConfig?.handAssignments).toBeUndefined();
  }, 30000);

  it('Gegenbeispiel: ohne Handwahl wird gespeichert, was vorgeschlagen war, ohne Hand-Einträge', async () => {
    await oeffneVorschau();
    const plan = gezeigt();
    expect(hinweis()).toBeNull();
    const saved = await fertigstellen();
    expect(gespeichert(saved)).toEqual(plan);
    expect(saved.refereeConfig).not.toHaveProperty('manualAssignments');
    expect(saved.refereeConfig).not.toHaveProperty('handAssignments');
  }, 30000);
});

describe('@W3-036 danach wird geändert', () => {
  it('Felder geändert: die App sagt, dass neu eingeteilt werden muss, und kein Spiel bekommt die alte Wahl', async () => {
    await oeffneVorschau();
    await waehle(3);
    expect(hinweis()).toBeNull();

    await aendereModus(() => stepper('Anzahl Felder', 1));

    expect(hinweis()?.textContent).toContain('1 Schiedsrichter-Wahl von Hand gilt nicht mehr. Bitte teile neu ein.');
    const geaendert = gezeigt();
    const saved = await fertigstellen();
    expect(gespeichert(saved)).toEqual(geaendert);
    expect(saved.refereeConfig?.manualAssignments ?? {}).toEqual({});
    expect(saved.refereeConfig?.handAssignments).toBeUndefined();
  }, 40000);

  it('„Verstanden“ räumt den Hinweis weg', async () => {
    await oeffneVorschau();
    await waehle(3);
    await aendereModus(() => stepper('Anzahl Felder', 1));
    click(within(hinweis()!).getByRole('button', { name: 'Verstanden' }));
    expect(hinweis()).toBeNull();
  }, 40000);

  it('Haken der Finalrunde umgeschaltet: die Wahl im Gruppenspiel bleibt, die am verschobenen Halbfinale wird gemeldet', async () => {
    await oeffneVorschau();
    const gruppe = await waehle(3);
    const hf2 = finalIndex(/2\. Halbfinale|Halbfinale 2/);
    const halbfinale = shown().allMatches[hf2];
    await waehle(hf2);

    click(screen.getByRole('checkbox', { name: 'Halbfinale gleichzeitig austragen' }));

    expect(shown().allMatches[3].referee).toBe(gruppe);
    expect(shown().allMatches.find((m) => m.label === halbfinale.label)!.startTime).not.toEqual(halbfinale.startTime);
    expect(hinweis()).not.toBeNull();
    const plan = gezeigt();
    const saved = await fertigstellen();
    expect(gespeichert(saved)).toEqual(plan);
    expect(Object.keys(saved.refereeConfig?.manualAssignments ?? {})).toHaveLength(1);
    expect(ohneTote(saved)).toBe(true);
  }, 30000);
});

describe('@W3-036 Entwurf speichern und wieder öffnen', () => {
  it('die Wahl steht im gespeicherten Entwurf und gilt nach dem Fertigstellen', async () => {
    await oeffneVorschau();
    const sr = await waehle(3);
    const plan = gezeigt();
    click(byTestId('preview-edit'));
    await waitFor(() => expect((spies.saved as Tournament[]).slice(-1)[0]?.refereeConfig?.handAssignments).toHaveLength(1));
    const entwurf = structuredClone((spies.saved as Tournament[]).slice(-1)[0]);
    cleanup();
    spies.saved.length = 0;

    await assistent(entwurf);
    for (let i = 0; i < 6 && !screen.queryByTestId('wizard-show-preview'); i++) { weiter(); }
    click(byTestId('wizard-show-preview'));
    await screen.findByTestId('replan-confirm');
    expect(hinweis()).toBeNull();
    const saved = await fertigstellen('replan-confirm');

    expect(gespeichert(saved)).toEqual(plan);
    expect(saved.matches.filter((m) => m.referee === sr).length).toBeGreaterThan(0);
    expect(Object.values(saved.refereeConfig?.manualAssignments ?? {})).toEqual([sr]);
    expect(ohneTote(saved)).toBe(true);
    expect(saved.refereeConfig?.handAssignments).toBeUndefined();
  }, 40000);
});

/** Entwurf, in dem eine Wahl schon überholt ist (Felder geändert, noch nicht fertiggestellt). */
async function ueberholterEntwurf(): Promise<Tournament> {
  await oeffneVorschau();
  await waehle(3);
  await aendereModus(() => stepper('Anzahl Felder', 1));
  click(byTestId('preview-edit'));
  await waitFor(() => expect((spies.saved as Tournament[]).slice(-1)[0]?.numberOfFields).toBe(3));
  const entwurf = structuredClone((spies.saved as Tournament[]).slice(-1)[0]);
  cleanup();
  spies.saved.length = 0;
  return entwurf;
}

describe('@W3-036 wieder geöffneter Entwurf mit überholter Wahl', () => {
  it('„Neuplanung prüfen“ sagt, dass nach dem Fertigstellen im Spielplan neu eingeteilt wird', async () => {
    await assistent(await ueberholterEntwurf());
    for (let i = 0; i < 6 && !screen.queryByTestId('wizard-show-preview'); i++) { weiter(); }
    click(byTestId('wizard-show-preview'));
    await screen.findByTestId('replan-confirm');
    expect(hinweis()?.textContent).toContain('1 Schiedsrichter-Wahl von Hand gilt nicht mehr. Bitte teile nach dem Fertigstellen im Spielplan neu ein.');
  }, 40000);

  it('„Speichern & Zurück“ stellt nicht still fertig: erst der Hinweis, dann Bestätigen', async () => {
    await assistent(await ueberholterEntwurf(), true);
    click(byTestId('quickedit-save'));
    await screen.findByTestId('replan-confirm');
    expect(hinweis()).not.toBeNull();
    expect((spies.saved as Tournament[]).some((t) => t.status === 'published')).toBe(false);
  }, 40000);
});
