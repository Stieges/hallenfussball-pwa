/**
 * @GB-016, @GB-024, @GB-025, @GB-026 am Assistenten: echter useTournamentWizard, echter Service und Spielplan-Erzeuger,
 * deutsche Texte; nur die Ablage schreibt mit.
 *
 * Mutationen: Sperre aus handlePreview -> T5/T8 rot; Speicher-Sperre aus saveAsDraft -> T12 rot; Gruppe aus
 * hasStructuralChanges -> T13 rot; Sperre auch bei vorhandenen Spielen -> T14 rot.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { Tournament, Team } from '../../../types/tournament';

vi.unmock('i18next');
vi.unmock('react-i18next');

import { initRealDeI18n } from '../../../test/realDeI18n';

await initRealDeI18n();

const spies = vi.hoisted(() => ({ saved: [] as unknown[] }));

vi.mock('../../../hooks/useMatchEntryGuard', () => ({
  useMatchEntryGuard: () => ({ blocks: () => Promise.resolve(false), read: () => Promise.resolve({ matches: [], unreadable: false }), notify: () => undefined, isGuest: false }),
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
vi.mock('../../../components/ScheduleDisplay', () => ({ ScheduleDisplay: () => <div data-testid="schedule-display-stub" /> }));
vi.mock('../../../features/auth/hooks/useAuth', () => ({
  useAuth: () => ({ isAuthenticated: false, user: null, signIn: vi.fn(), signOut: vi.fn() }),
}));
vi.mock('../../../features/auth/hooks/useTournamentMembers', () => ({
  useTournamentMembers: () => ({ myMembership: null, members: [], isLoading: false }),
}));

import { TournamentCreationScreen } from '../../../screens/TournamentCreationScreen';
import { ToastProvider } from '../../../components/ui/Toast';
import { generateFullSchedule } from '../../../core/generators';
import { testUuid } from '../../../test/testIds';
import { GroupAssignmentNotice } from '../components/GroupAssignmentNotice';

const teams = (groups: string): Team[] =>
  groups.split('').map((group, i) => ({ id: testUuid(i + 1), name: `Team ${String(i + 1)}`, group }));

const entwurf = (extra: Partial<Tournament> = {}): Tournament => ({
  id: 't1', title: 'Hallencup Nord', date: '2030-01-05', timeSlot: '09:00', location: { name: 'Halle Nord' },
  ageClass: 'U13', sport: 'football', tournamentType: 'classic', mode: 'classic', groupSystem: 'groupsAndFinals',
  numberOfFields: 2, numberOfTeams: 12, numberOfGroups: 2, teams: teams('AAAAAABBBBBB'), matches: [],
  groups: [{ id: 'A' }, { id: 'B' }], groupPhaseGameDuration: 10, groupPhaseBreakDuration: 2, pointSystem: { win: 3, draw: 1, loss: 0 },
  finals: { final: false, thirdPlace: false, fifthSixth: false, seventhEighth: false }, finalsConfig: { preset: 'none' },
  placementLogic: [], status: 'draft', lastVisitedStep: 3, createdAt: '2029-12-01T10:00:00.000Z', updatedAt: '2029-12-01T10:00:00.000Z',
  ...extra,
}) as Tournament;

const published = (extra: Partial<Tournament> = {}): Tournament => {
  const base = entwurf({ status: 'published', publishedAt: '2029-12-02T10:00:00.000Z', ...extra });
  const plan = generateFullSchedule({ ...base, numberOfGroups: 2 });
  return {
    ...base,
    matches: plan.allMatches.map((m, i) => ({
      id: m.id, round: i + 1, field: m.field, slot: m.slot, slotA: m.slotA, slotB: m.slotB, group: m.group,
      phase: m.phase, scheduledTime: m.startTime,
    })),
  };
};

function assistent(existing: Tournament, search = ''): void {
  render(
    <MemoryRouter initialEntries={[`/tournament/t1/edit${search}`]}>
      <ToastProvider>
        <TournamentCreationScreen existingTournament={existing} onBack={() => undefined} onSave={() => undefined}
          onNavigateToLogin={() => undefined} onNavigateToRegister={() => undefined} onNavigateToProfile={() => undefined} />
      </ToastProvider>
    </MemoryRouter>
  );
}

const saved = (): Tournament[] => spies.saved as Tournament[];
const warte = async (ms: number): Promise<void> => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };
const klick = async (element: Element): Promise<void> => { fireEvent.click(element); await warte(0); };
const schritt = async (label: string): Promise<void> => klick(screen.getByRole('tab', { name: new RegExp(label) }));
const weiter = async (): Promise<void> => klick(screen.getByRole('button', { name: 'Weiter' }));
const gruppenzahl = async (knopf: '+' | '−'): Promise<void> => {
  const group = screen.getByText('Anzahl Gruppen', { selector: 'label' }).parentElement!;
  await klick(within(group).getByRole('button', { name: knopf }));
};
const verteilen = async (): Promise<void> => klick(screen.getAllByTestId('wizard-auto-assign-groups')[0]);

beforeEach(() => { vi.useFakeTimers(); spies.saved.length = 0; });
afterEach(() => { vi.useRealTimers(); });

describe('@GB-016 – Entwurf: nach dem Wechsel entsteht ohne neue Einteilung kein Plan', () => {
  it('T5 Hinweis im Modus; Übersicht meldet den Grund, veröffentlicht nichts, führt zu „Teams“', async () => {
    assistent(entwurf());
    await gruppenzahl('+');
    expect(screen.getByTestId('wizard-group-assignment-hint')).toHaveTextContent('Die Teams haben noch keine Gruppe.');
    await schritt('Übersicht');
    await klick(screen.getByTestId('wizard-show-preview'));
    expect(screen.queryByTestId('replan-panel')).not.toBeInTheDocument();
    expect(screen.getByTestId('wizard-schedule-error')).toHaveTextContent('12 Teams ohne Gruppe');
    expect(saved().filter((t) => t.status === 'published')).toEqual([]);
    await klick(screen.getByRole('button', { name: 'Zurück zur Bearbeitung' }));
    expect(screen.getByTestId('wizard-teams-without-group')).toHaveTextContent('12 Teams ohne Gruppe');
  });

  it('T8 @GB-025: gespeicherter Entwurf „3 Gruppen“ mit Teams nur in A und B – Öffnen ändert nichts, Plan gesperrt, Verteilen hilft', async () => {
    assistent(entwurf({ numberOfGroups: 3, lastVisitedStep: 6 }));
    await warte(15_000);
    expect(saved()).toEqual([]);
    await klick(screen.getByTestId('wizard-show-preview'));
    expect(screen.getByTestId('wizard-schedule-error')).toHaveTextContent('Gruppe C hat keine Teams');
    await klick(screen.getByRole('button', { name: 'Zurück zur Bearbeitung' }));
    const box = screen.getByTestId('wizard-group-assignment');
    expect(box).toHaveTextContent('Gruppe C hat keine Teams');
    await verteilen();
    expect(screen.queryByTestId('wizard-group-assignment')).not.toBeInTheDocument();
    await weiter();
    await klick(screen.getByTestId('wizard-show-preview'));
    expect(screen.queryByTestId('wizard-schedule-error')).not.toBeInTheDocument();
    expect(screen.getByTestId('replan-panel')).toBeInTheDocument();
    expect(screen.getByTestId('replan-confirm')).toBeEnabled();
  });
});

describe('@GB-024 – Kasten im Schritt „Teams“ und Vorrang vor der Finalrunden-Meldung', () => {
  it('T10 zu wenige Teams: Grund ohne Taste zum Verteilen', () => {
    render(<GroupAssignmentNotice formData={entwurf({ numberOfGroups: 3, teams: teams('AABBC') })} onDistribute={() => undefined} />);
    expect(screen.getByTestId('wizard-group-assignment')).toHaveTextContent('Zu wenige Teams: Jede Gruppe braucht mindestens 2.');
    expect(screen.queryByTestId('wizard-auto-assign-groups')).not.toBeInTheDocument();
  });

  const finalrunde: Partial<Tournament> = {
    numberOfGroups: 3, finalsConfig: { preset: 'top-4' }, finals: { final: true, thirdPlace: true, fifthSixth: false, seventhEighth: false },
  };

  it.each([
    ['Entwurf', entwurf({ ...finalrunde, lastVisitedStep: 6 }), 'wizard-schedule-error'],
    ['veröffentlicht', { ...published(), ...finalrunde, lastVisitedStep: 6 }, 'replan-reason'],
  ])('T17 mit Finalrunde (%s): genau eine Meldung, die zur Einteilung', async (_name, turnier, ort) => {
    assistent(turnier);
    await warte(0);
    await klick(screen.getByTestId('wizard-show-preview'));
    expect(screen.getByTestId(ort)).toHaveTextContent('Gruppe C hat keine Teams');
    expect(screen.getByTestId(ort)).not.toHaveTextContent('Gruppenzahl (');
  });
});

describe('@GB-026 – veröffentlichtes Turnier: nichts Halbfertiges', () => {
  it('„Abbrechen“ geht auf den zuletzt gespeicherten Stand zurück: die gespeicherte Ortsangabe bleibt', async () => {
    assistent(published({ lastVisitedStep: 1 }));
    fireEvent.change(screen.getByDisplayValue('Halle Nord'), { target: { value: 'Halle Süd' } });
    await warte(15_000);
    await schritt('Modus');
    await gruppenzahl('+');
    await klick(screen.getByRole('button', { name: /Als Entwurf speichern/ }));
    await klick(screen.getByTestId('replan-cancel'));
    await warte(15_000);
    await schritt('Stammdaten');
    expect(screen.getByDisplayValue('Halle Süd')).toBeInTheDocument();
    expect(saved().at(-1)).toMatchObject({ numberOfGroups: 2, location: { name: 'Halle Süd' } });
  });

  it('ohne gespeicherte Gruppenliste: ein Besuch von „Gruppen & Felder“ ist keine Strukturänderung', async () => {
    assistent(published({ groups: undefined }));
    await schritt('Gruppen');
    await warte(0);
    await schritt('Stammdaten');
    fireEvent.change(screen.getByDisplayValue('Halle Nord'), { target: { value: 'Halle Süd' } });
    await warte(15_000);
    expect(saved().at(-1)?.location.name).toBe('Halle Süd');
  });

  it('T12 2→3: weder Autosave noch „Weiter“ schreiben; „Speichern“ öffnet „Neuplanung prüfen“; Abbrechen; Ort wird gespeichert', async () => {
    assistent(published());
    await gruppenzahl('+');
    await warte(30_000);
    await weiter();
    expect(saved()).toEqual([]);
    await klick(screen.getByRole('button', { name: /Als Entwurf speichern/ }));
    expect(screen.getByTestId('replan-reason')).toHaveTextContent('12 Teams ohne Gruppe');
    expect(screen.getByTestId('replan-confirm')).toBeDisabled();
    await klick(screen.getByTestId('replan-cancel'));
    await warte(15_000);
    expect(saved()).toEqual([]);
    await schritt('Stammdaten');
    fireEvent.change(screen.getByDisplayValue('Halle Nord'), { target: { value: 'Halle Süd' } });
    await warte(15_000);
    expect(saved().length).toBeGreaterThan(0);
    expect(saved().at(-1)).toMatchObject({ numberOfGroups: 2, location: { name: 'Halle Süd' } });
  });

  it('T13 2→3→2 neu verteilt: andere Gruppenzusammensetzung öffnet „Neuplanung prüfen“, gespeichert wird nichts', async () => {
    assistent(published());
    await gruppenzahl('+');
    await gruppenzahl('−');
    await schritt('Teams');
    await verteilen();
    await warte(15_000);
    expect(saved()).toEqual([]);
    await klick(screen.getByRole('button', { name: /Als Entwurf speichern/ }));
    expect(screen.getByTestId('replan-panel')).toBeInTheDocument();
    expect(saved()).toEqual([]);
  });

  it.each(['scheduled', 'running'])('T14 Altbestand mit unpassender Einteilung (%s): nur der Name ändert sich – gespeichert, Spiele gleich', async (status) => {
    const base = published();
    const alt: Tournament = { ...base, numberOfGroups: 3, matches: base.matches.map((m, i) => (i === 0 ? { ...m, matchStatus: status as 'running' } : m)) };
    assistent(alt, '?step=1');
    await warte(0);
    fireEvent.change(screen.getByDisplayValue('Hallencup Nord'), { target: { value: 'Hallencup Süd' } });
    await warte(15_000);
    expect(saved().at(-1)?.title).toBe('Hallencup Süd');
    expect(saved().at(-1)?.matches.map((m) => m.id)).toEqual(alt.matches.map((m) => m.id));
  });
});
