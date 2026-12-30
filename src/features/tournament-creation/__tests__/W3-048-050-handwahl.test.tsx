/**
 * @W3-048, @W3-050, „Neuplanung prüfen“ nur bei überholter Wahl: echter Weg über den Assistenten (Aufbau wie
 * `W3-036-handzuteilung.test.tsx`), echter Spielplan-Erzeuger.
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
async function oeffneVorschau(schiedsrichter = 4): Promise<void> {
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
  fireEvent.change(screen.getByLabelText('Schiedsrichter-Modus'), { target: { value: 'organizer' } });
  if (schiedsrichter !== 2) { stepper('Anzahl Schiedsrichter', Math.abs(schiedsrichter - 2), schiedsrichter > 2 ? '+' : '−'); }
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

/** Block „Manuelle Schiedsrichter-Zuweisung“ aufklappen. */
const oeffneEditor = (): void => {
  if (document.querySelector('[data-testid^="referee-select-"]')) { return; }
  click(screen.getByRole('heading', { name: /Manuelle Schiedsrichter-Zuweisung/ }));
};

/** Wählt im Block beim `nr`-ten Spiel (0 = erstes); `null` = „Kein Schiedsrichter“, ohne Angabe ein freier anderer. */
async function waehle(nr: number, wunsch?: number | null): Promise<number | null> {
  oeffneEditor();
  const spiel = shown().allMatches[nr];
  const select = byTestId(`referee-select-${spiel.id}`) as HTMLSelectElement;
  const belegt = new Set(shown().allMatches.filter((m) => m.startTime < spiel.endTime && spiel.startTime < m.endTime).map((m) => m.referee));
  const neu = wunsch !== undefined ? wunsch : Number(Array.from(select.options).map((o) => o.value).find((v) => v !== '' && !belegt.has(Number(v))));
  await act(async () => { fireEvent.change(select, { target: { value: neu === null ? '' : String(neu) } }); await Promise.resolve(); });
  return neu;
}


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

const offenHinweis = (): HTMLElement | null => screen.queryByTestId('referee-open-hint');
const srJeSpiel = (): Array<number | undefined> => shown().allMatches.map((m) => m.referee);

/** Entwurf mit einer Wahl beim vierten Spiel, gespeichert über „Bearbeiten“. */
async function entwurfMitWahl(): Promise<{ entwurf: Tournament; sr: number | null }> {
  await oeffneVorschau();
  const sr = await waehle(3);
  click(byTestId('preview-edit'));
  await waitFor(() => expect((spies.saved as Tournament[]).slice(-1)[0]?.refereeConfig?.handAssignments).toHaveLength(1));
  const entwurf = structuredClone((spies.saved as Tournament[]).slice(-1)[0]);
  cleanup();
  spies.saved.length = 0;
  return { entwurf, sr };
}

beforeEach(() => {
  spies.saved.length = 0;
  spies.shown = null;
  spies.blocked.mockReset().mockResolvedValue(false);
  localStorage.clear();
});

describe('@W3-048 „Kein Schiedsrichter“ als Wahl von Hand', () => {
  it('bleibt in der Vorschau und beim Fertigstellen; „Zurücksetzen“ steht da', async () => {
    await oeffneVorschau();
    const vorher = srJeSpiel();

    await waehle(3, null);

    expect(shown().allMatches[3].referee).toBeUndefined();
    expect(screen.getByTestId('referee-reset')).toBeInTheDocument();
    // eine Wahl ist kein offenes Spiel
    expect(offenHinweis()).toBeNull();
    const nummer = shown().allMatches[3].matchNumber;
    const saved = await fertigstellen();
    expect(saved.matches.find((m) => m.matchNumber === nummer)!.referee).toBeUndefined();
    expect(saved.matches.filter((m) => m.referee !== undefined)).toHaveLength(vorher.length - 1);
    expect(saved.refereeConfig?.handAssignments).toBeUndefined();
  }, 40000);

  it('„Zurücksetzen“ stellt die automatische Zuteilung wieder her', async () => {
    await oeffneVorschau();
    const vorher = srJeSpiel();
    await waehle(3, null);
    click(byTestId('referee-reset'));
    await act(async () => { click(screen.getByRole('button', { name: 'Zurücksetzen' })); await Promise.resolve(); });
    await waitFor(() => expect(srJeSpiel()).toEqual(vorher));
  }, 40000);
});

describe('@W3-050 eine freie Wahl ändert nur ihr Spiel', () => {
  it('nach der Wahl beim vierten Spiel ist nur dieses anders', async () => {
    await oeffneVorschau();
    const vorher = srJeSpiel();
    const sr = await waehle(3);
    expect(sr).not.toBe(vorher[3]);
    expect(srJeSpiel()).toEqual(vorher.map((r, i) => (i === 3 ? sr : r)));
  }, 40000);

  it('„Kein Schiedsrichter“ ändert ebenfalls nur dieses Spiel', async () => {
    await oeffneVorschau();
    const vorher = srJeSpiel();
    await waehle(3, null);
    expect(srJeSpiel()).toEqual(vorher.map((r, i) => (i === 3 ? undefined : r)));
  }, 40000);
});

describe('„Speichern & Zurück“ mit Wahl von Hand', () => {
  it('gilt die Wahl noch, kommt kein Fenster, und sie steht im Turnier', async () => {
    const { entwurf, sr } = await entwurfMitWahl();
    await assistent(entwurf, true);
    click(byTestId('quickedit-save'));
    await waitFor(() => expect((spies.saved as Tournament[]).some((t) => t.status === 'published')).toBe(true));
    expect(screen.queryByTestId('replan-confirm')).toBeNull();
    const saved = (spies.saved as Tournament[]).filter((t) => t.status === 'published').slice(-1)[0];
    expect(Object.values(saved.refereeConfig?.manualAssignments ?? {})).toEqual([sr]);
  }, 40000);
});

describe('Hinweis bei überholter Wahl nennt das Spiel', () => {
  it('nennt die Paarung', async () => {
    await oeffneVorschau();
    await waehle(3);
    const spiel = shown().allMatches[3];
    const namen = `${spiel.homeTeam} – ${spiel.awayTeam}`;
    await aendereModus(() => stepper('Anzahl Felder', 1));
    expect(hinweis()?.textContent).toContain(`Betrifft: ${namen}`);
  }, 40000);

  it('bei mehr als drei Spielen: drei Namen und „und n weitere“', async () => {
    await oeffneVorschau();
    for (const nr of [0, 2, 4, 6, 8]) { await waehle(nr); }
    await aendereModus(() => stepper('Anzahl Felder', 1));
    const text = hinweis()!.textContent ?? '';
    expect(text.match(/ – /g)).toHaveLength(3);
    expect(text).toContain('und 2 weitere');
  }, 60000);
});
