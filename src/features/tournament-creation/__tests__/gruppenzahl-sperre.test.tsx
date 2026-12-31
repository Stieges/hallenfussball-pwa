/**
 * @GB-016, @GB-024, @GB-025, @GB-026 am Assistenten: echter useTournamentWizard, echter Service und Spielplan-Erzeuger,
 * deutsche Texte; nur die Ablage schreibt mit.
 *
 * Mutationen: Sperre aus handlePreview -> T5/T8 rot; Speicher-Sperre aus saveAsDraft -> T12 rot; Gruppe aus
 * hasStructuralChanges -> T13 rot; Sperre auch bei vorhandenen Spielen -> T14 rot.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act, within, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { Tournament, Team } from '../../../types/tournament';

vi.unmock('i18next');
vi.unmock('react-i18next');

import { initRealDeI18n } from '../../../test/realDeI18n';

await initRealDeI18n();

const spies = vi.hoisted(() => ({
  saved: [] as unknown[],
  start: 'not-started',
  back: vi.fn<() => void>(),
  onSave: vi.fn<() => Promise<void>>(),
}));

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
  useTournamentStartState: () => ({ state: spies.start, recheck: () => Promise.resolve(spies.start) }),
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
import { hasStructuralChanges } from '../utils/structuralChanges';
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

function assistent(existing: Tournament, search = '', quickEditMode = false): void {
  render(
    <MemoryRouter initialEntries={[`/tournament/t1/edit${search}`]}>
      <ToastProvider>
        <TournamentCreationScreen existingTournament={existing} quickEditMode={quickEditMode} onBack={spies.back} onSave={spies.onSave}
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

const FRAGE = 'Änderungen verwerfen?';
const verwerfen = async (): Promise<void> => klick(screen.getByRole('button', { name: 'Verwerfen' }));
const behalten = async (): Promise<void> => klick(screen.getByRole('button', { name: 'Weiter bearbeiten' }));
const hinweis = (): HTMLElement | null => screen.queryByTestId('wizard-pending-replan');
const zurueckOben = async (): Promise<void> => klick(screen.getAllByRole('button', { name: 'Zurück' })[0]);
const aendere = (alt: string, neu: string): void => { fireEvent.change(screen.getByDisplayValue(alt), { target: { value: neu } }); };
const oeffne = async (name: RegExp): Promise<void> => {
  const taste = screen.getAllByRole('button', { name }).filter((b) => b.hasAttribute('aria-expanded')).slice(-1)[0];
  if (taste.getAttribute('aria-expanded') !== 'true') { await klick(taste); }
};

/** Veröffentlicht, mit eigenen Namen; Spiel 5 von Hand auf 11:30 Uhr verschoben (@GB-027). */
const mitNamen = (): Tournament => {
  const base = published({
    groups: [{ id: 'A', customName: 'Rot' }, { id: 'B' }],
    refereeConfig: { mode: 'organizer', numberOfReferees: 2, refereeNames: { 1: 'Alex', 2: 'Kim' } },
  });
  return { ...base, matches: base.matches.map((m, i) => (i === 4 ? { ...m, scheduledTime: new Date('2030-01-05T11:30:00') } : m)) };
};
const anstoss = (t: Tournament): string => new Date(t.matches[4].scheduledTime!).toISOString();

const umbenennen = async (): Promise<void> => {
  await schritt('Gruppen');
  aendere('Rot', 'Gelb');
  await warte(0);
  await schritt('Modus');
  await oeffne(/Schiedsrichter/);
  aendere('Alex', 'Robin');
  await warte(0);
};

beforeEach(() => {
  vi.useFakeTimers();
  spies.saved.length = 0;
  spies.start = 'not-started';
  spies.back.mockReset();
  spies.onSave.mockReset().mockResolvedValue(undefined);
});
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
    await verwerfen();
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
    await verwerfen();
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

describe('@GB-027 – Namen von Gruppen und Schiedsrichtern ohne neuen Spielplan', () => {
  const erwarteNamen = (t: Tournament): void => {
    expect(t.groups?.[0].customName).toBe('Gelb');
    expect(t.refereeConfig?.refereeNames?.[1]).toBe('Robin');
    expect(anstoss(t)).toBe(new Date('2030-01-05T11:30:00').toISOString());
  };

  it.each(['not-started', 'started'] as const)('automatisch und über „Speichern“ gespeichert, ohne Neuplanung (%s)', async (start) => {
    const turnier = mitNamen();
    assistent(turnier);
    await warte(0);
    spies.start = start; // @GB-027: auch wenn während der Eingabe angepfiffen wird
    await umbenennen();
    await warte(15_000);
    erwarteNamen(saved().at(-1)!);
    spies.saved.length = 0;
    await klick(screen.getByRole('button', { name: /Als Entwurf speichern/ }));
    expect(screen.queryByTestId('replan-panel')).not.toBeInTheDocument();
    erwarteNamen(saved().at(-1)!);
    expect(hinweis()).not.toBeInTheDocument();
  });

  it.each(['not-started', 'started'] as const)('„Speichern & Zurück“ öffnet keine Neuplanung (%s)', async (start) => {
    assistent(mitNamen(), '', true);
    await warte(0);
    spies.start = start;
    await umbenennen();
    await klick(screen.getByTestId('quickedit-save'));
    await warte(0);
    expect(screen.queryByTestId('replan-panel')).not.toBeInTheDocument();
    erwarteNamen(saved().at(-1)!);
  });

  it('die Feldzuordnung einer Gruppe bleibt Struktur, auch neben einem leeren Namen', () => {
    const a = mitNamen();
    const b: Tournament = { ...a, groups: [{ id: 'A', customName: '', allowedFieldIds: ['field-1'] }, { id: 'B' }] };
    expect(hasStructuralChanges(a, b)).toBe(true);
    expect(hasStructuralChanges(a, { ...a, refereeConfig: { ...a.refereeConfig!, numberOfReferees: 3 } })).toBe(true);
    expect(hasStructuralChanges(a, { ...a, refereeConfig: { ...a.refereeConfig!, mode: 'teams' } })).toBe(true);
  });
});

describe('@GB-028 – solange die Neuplanung aussteht, ist nichts gespeichert', () => {
  it('Hinweis erst bei ausstehender Neuplanung, in jedem Schritt, ohne „Gespeichert“ daneben', async () => {
    assistent(published({ lastVisitedStep: 1 }));
    await warte(0);
    expect(hinweis()).not.toBeInTheDocument();
    aendere('Halle Nord', 'Halle Süd');
    await warte(10_000);
    expect(hinweis()).not.toBeInTheDocument();
    expect(screen.getByText('Gespeichert')).toBeInTheDocument();
    await schritt('Modus');
    await gruppenzahl('+');
    expect(hinweis()).toHaveTextContent('Noch nicht gespeichert. Die Änderungen gelten erst nach ‚Neuplanung prüfen‘.');
    expect(screen.queryByText('Gespeichert')).not.toBeInTheDocument();
    for (const name of ['Stammdaten', 'Sportart', 'Gruppen', 'Teams', 'Übersicht']) {
      await schritt(name);
      expect(hinweis(), name).toBeInTheDocument();
    }
  });

  it('„Zurück“ oben ohne ausstehende Neuplanung verlässt ohne Frage', async () => {
    assistent(published());
    await warte(0);
    await zurueckOben();
    expect(screen.queryByText(FRAGE)).not.toBeInTheDocument();
    expect(spies.back).toHaveBeenCalledTimes(1);
  });

  it('„Zurück“ oben fragt; „Weiter bearbeiten“ bleibt, „Verwerfen“ verlässt', async () => {
    assistent(published());
    await gruppenzahl('+');
    await zurueckOben();
    expect(screen.getByText(FRAGE)).toBeInTheDocument();
    await behalten();
    expect(spies.back).not.toHaveBeenCalled();
    expect(hinweis()).toBeInTheDocument();
    await zurueckOben();
    await verwerfen();
    expect(spies.back).toHaveBeenCalledTimes(1);
    expect(saved()).toEqual([]);
  });

  it('„Abbrechen“ in der Neuplanung fragt; „Weiter bearbeiten“ behält die Änderungen, „Verwerfen“ stellt den Stand zurück', async () => {
    assistent(published());
    await gruppenzahl('+');
    await klick(screen.getByRole('button', { name: /Als Entwurf speichern/ }));
    await klick(screen.getByTestId('replan-cancel'));
    expect(screen.getByText(FRAGE)).toBeInTheDocument();
    await behalten();
    expect(screen.queryByTestId('replan-panel')).not.toBeInTheDocument();
    expect(hinweis()).toBeInTheDocument();
    await klick(screen.getByRole('button', { name: /Als Entwurf speichern/ }));
    await klick(screen.getByTestId('replan-cancel'));
    await verwerfen();
    expect(hinweis()).not.toBeInTheDocument();
    expect(screen.getByText('Anzahl Gruppen', { selector: 'label' }).parentElement).toHaveTextContent('2');
    expect(saved()).toEqual([]);
  });
});

describe('Fixrunde 1 – Befunde 3, 4 und der doppelte Hinweis', () => {
  it('@GB-024 „Speichern & Zurück“ beim Entwurf mit unpassender Einteilung führt zum Schritt „Teams“', async () => {
    assistent(entwurf({ numberOfGroups: 3, refereeConfig: undefined }), '', true);
    await warte(0);
    await gruppenzahl('−'); // Struktur geändert: Teams ohne Gruppe
    await klick(screen.getByTestId('quickedit-save'));
    await warte(0);
    expect(screen.getByTestId('wizard-teams-without-group')).toHaveTextContent('12 Teams ohne Gruppe');
  });

  it('@GB-026 scheitert nach dem ersten Veröffentlichen der zweite Speicherschritt, gilt die Sperre sofort', async () => {
    spies.onSave.mockRejectedValue(new Error('Ablage nicht erreichbar'));
    assistent(entwurf({ lastVisitedStep: 6 }));
    await warte(0);
    await klick(screen.getByTestId('wizard-show-preview'));
    await klick(screen.getByTestId('replan-confirm'));
    await warte(0);
    expect(saved().at(-1)?.status).toBe('published');
    spies.saved.length = 0;
    await schritt('Modus');
    await gruppenzahl('+');
    await warte(15_000);
    expect(saved()).toEqual([]);
    expect(hinweis()).toBeInTheDocument();
  });

  it('@GB-024 Schritt „Teams“: solange der Kasten steht, fehlt der zweite Hinweis darunter', async () => {
    assistent(entwurf({ numberOfGroups: 3, lastVisitedStep: 5 }));
    await warte(0);
    expect(screen.getByTestId('wizard-group-assignment')).toBeInTheDocument();
    expect(screen.queryByText(/12 Teams hinzugefügt/)).not.toBeInTheDocument();
    await verteilen();
    expect(screen.getByText(/12 Teams hinzugefügt/)).toBeInTheDocument();
  });
});

/** Die Finalrunden-Karte antippen, wie in Schritt „Modus“. */
const tippeGroesse = async (preset: string): Promise<void> => {
  await oeffne(/Finalrunde/);
  await klick(screen.getByTestId(`finals-preset-${preset}`));
};
const dreiGruppen = (extra: Partial<Tournament> = {}): Partial<Tournament> => ({
  numberOfGroups: 3, numberOfTeams: 9, teams: teams('AAABBBCCC'), groups: [{ id: 'A' }, { id: 'B' }, { id: 'C' }], ...extra,
});
const vier = teams('AAAABBBB');
const fuenf = teams('AAAAABBBBB');

describe('@TM-248 Antippen der schon gewählten Finalrunde ist keine Strukturänderung (@GB-026)', () => {
  it.each<[string, Partial<Tournament>, string]>([
    ['„Keine“, 3 Gruppen ohne Plätze', dreiGruppen(), 'none'],
    ['„Keine“, 3 Gruppen ohne gespeicherte Einstellung', dreiGruppen({ finalsConfig: undefined }), 'none'],
    ['„4 Teams“ ohne Plätze', { numberOfTeams: 8, teams: vier, finalsConfig: { preset: 'top-4' } }, 'top-4'],
    ['„Nur Finale“ ohne Plätze', { numberOfTeams: 8, teams: vier, finalsConfig: { preset: 'final-only' } }, 'final-only'],
    ['„8 Teams“ ohne Plätze', { numberOfTeams: 10, teams: fuenf, finalsConfig: { preset: 'top-8' } }, 'top-8'],
    ['altes „Alle Plätze“, angezeigt als „4 Teams“', { numberOfTeams: 8, teams: vier, finalsConfig: { preset: 'all-places' } }, 'top-4'],
  ])('veröffentlicht, %s: antippen → kein Hinweis, der Ort speichert weiter', async (_name, extra, preset) => {
    assistent(published(extra));
    await tippeGroesse(preset);
    expect(screen.getByTestId(`finals-preset-${preset}`)).toHaveAttribute('aria-checked', 'true');
    expect(hinweis()).not.toBeInTheDocument();
    await schritt('Stammdaten');
    aendere('Halle Nord', 'Halle Süd');
    await warte(15_000);
    expect(saved().at(-1)?.location.name).toBe('Halle Süd');
  });

  it('nach dem Anpfiff: „Keine“ antippen → kein Hinweis, der Ort speichert weiter', async () => {
    spies.start = 'started';
    assistent(published(dreiGruppen()));
    await tippeGroesse('none');
    expect(hinweis()).not.toBeInTheDocument();
    await schritt('Stammdaten');
    aendere('Halle Nord', 'Halle Süd');
    await warte(15_000);
    expect(saved().at(-1)?.location.name).toBe('Halle Süd');
  });

  it('Gegenbeispiel: von „4 Teams“ auf „Keine“ bleibt eine Strukturänderung', async () => {
    const vorher = published({ numberOfTeams: 8, teams: vier, finalsConfig: { preset: 'top-4' } });
    assistent(vorher);
    await tippeGroesse('none');
    expect(hinweis()).toBeInTheDocument();
    expect(hasStructuralChanges(vorher, { ...vorher, finalsConfig: { preset: 'none', placements: [] } })).toBe(true);
  });

  it('Entwurf: die angetippte „Keine“ ist nach Speichern und Wiederöffnen noch die eigene Wahl', async () => {
    assistent(entwurf(dreiGruppen()));
    await tippeGroesse('none');
    await warte(15_000);
    const gespeichert = saved().at(-1)!;
    expect(gespeichert.finalsConfig).toMatchObject({ preset: 'none', placements: [] });
    cleanup();
    assistent(JSON.parse(JSON.stringify(gespeichert)) as Tournament);
    await gruppenzahl('+'); // 3 → 4: ohne eigene Wahl käme hier die Voreinstellung „4 Teams“
    await oeffne(/Finalrunde/);
    expect(screen.getByTestId('finals-preset-none')).toHaveAttribute('aria-checked', 'true');
    expect(screen.queryByTestId('finals-default-notice')).not.toBeInTheDocument();
  });
});

const kasten = async (testId: string): Promise<void> => klick(screen.getByTestId(testId));
const haken = async (name: string): Promise<void> => klick(screen.getByRole('checkbox', { name }));
const stelle = async (testId: string, value: string): Promise<void> => { fireEvent.change(screen.getByTestId(testId), { target: { value } }); await warte(0); };
const HALB = 'Halbfinale gleichzeitig austragen';
const VIERTEL = 'Viertelfinale gleichzeitig austragen';
const vierTeams: Partial<Tournament> = { numberOfTeams: 8, teams: vier, finalsConfig: { preset: 'top-4' } };
const achtTeams: Partial<Tournament> = { numberOfTeams: 10, teams: fuenf, finalsConfig: { preset: 'top-8' } };

/** Je Fall: Ausgangsstand, hin (echte Änderung) und zurück auf denselben Plan. */
const HIN_UND_ZURUECK: Array<[string, Partial<Tournament>, () => Promise<void>, () => Promise<void>]> = [
  ['„4 Teams“ → „Keine“ → „4 Teams“', vierTeams, () => kasten('finals-preset-none'), () => kasten('finals-preset-top-4')],
  ['„8 Teams“ → „Keine“ → „8 Teams“', achtTeams, () => kasten('finals-preset-none'), () => kasten('finals-preset-top-8')],
  ['Platz 3 ab und an („4 Teams“)', vierTeams, () => kasten('finals-place-3'), () => kasten('finals-place-3')],
  ['Platz 3 ab und an („8 Teams“)', achtTeams, () => kasten('finals-place-3'), () => kasten('finals-place-3')],
  ['Platz 3 ab und an (altes „Alle Plätze“)', { ...vierTeams, finalsConfig: { preset: 'all-places' } }, () => kasten('finals-place-3'), () => kasten('finals-place-3')],
  ['Halbfinale gleichzeitig ab und an', vierTeams, () => haken(HALB), () => haken(HALB)],
  ['Viertelfinale gleichzeitig ab und an', achtTeams, () => haken(VIERTEL), () => haken(VIERTEL)],
  ['Regel für alle und zurück', vierTeams, () => stelle('tiebreaker-all', 'shootout'), () => stelle('tiebreaker-all', 'overtime-then-shootout')],
  ['Regel je Runde und zurück', vierTeams,
    async () => { await kasten('tiebreaker-by-round-knopf'); await stelle('tiebreaker-round-final', 'shootout'); },
    () => stelle('tiebreaker-round-final', 'overtime-then-shootout')],
  ['Dauer der Verlängerung und zurück', vierTeams, () => stelle('tiebreaker-duration', '7'), () => stelle('tiebreaker-duration', '5')],
];

describe('@GB-026 Finalrunde ändern und zurückstellen hält kein veröffentlichtes Turnier fest (B5)', () => {
  describe.each(['not-started', 'started'])('Anpfiff: %s', (start) => {
    it.each(HIN_UND_ZURUECK)('%s: danach speichert der Ort', async (_name, extra, hin, zurueck) => {
      spies.start = start;
      assistent(published(extra));
      await oeffne(/Finalrunde/);
      await hin();
      expect(hinweis()).toBeInTheDocument();
      await zurueck();
      expect(hinweis()).not.toBeInTheDocument();
      await schritt('Stammdaten');
      aendere('Halle Nord', 'Halle Süd');
      await warte(15_000);
      expect(saved().at(-1)?.location.name).toBe('Halle Süd');
    });
  });

  it.each<[string, string, () => Promise<void>]>([
    ['Platz 3 ab und an', 'not-started', () => kasten('finals-place-3')],
    ['Halbfinale gleichzeitig ab und an', 'started', () => haken(HALB)],
  ])('altes „Top 8“, als „4 Teams“ gespielt, %s (Anpfiff: %s): danach speichert der Ort', async (_name, start, umschalten) => {
    spies.start = start;
    assistent({ ...published(vierTeams), finalsConfig: { preset: 'top-8' } });
    await oeffne(/Finalrunde/);
    await umschalten();
    expect(hinweis()).toBeInTheDocument();
    await umschalten();
    expect(hinweis()).not.toBeInTheDocument();
    await schritt('Stammdaten');
    aendere('Halle Nord', 'Halle Süd');
    await warte(15_000);
    expect(saved().at(-1)?.location.name).toBe('Halle Süd');
  });

  const stand = (finalsConfig: Tournament['finalsConfig']): Tournament => published({ ...vierTeams, finalsConfig });

  it.each<[string, NonNullable<Tournament['finalsConfig']>]>([
    ['ausdrücklich leere Platzliste', { preset: 'top-4', placements: [] }],
    ['zusätzlich Platz 5', { preset: 'top-4', placements: [3, 5] }],
    ['Halbfinale nacheinander', { preset: 'top-4', parallelSemifinals: false }],
    ['andere Regel für alle', { preset: 'top-4', tiebreaker: 'shootout' }],
    ['andere Regel nur im Finale', { preset: 'top-4', tiebreakerByRound: { final: 'shootout' } }],
    ['andere Regel nur bei Platzierungsspielen', { preset: 'top-4', tiebreakerByRound: { placement: 'shootout' } }],
    ['andere Dauer', { preset: 'top-4', tiebreakerDuration: 7 }],
    ['andere Größe (so speichert sie der Assistent)', { preset: 'top-8', placements: [3] }],
  ])('Gegenprobe, %s: bleibt eine Änderung', (_name, neu) => {
    expect(hasStructuralChanges(stand({ preset: 'top-4' }), { ...stand({ preset: 'top-4' }), finalsConfig: neu })).toBe(true);
  });

  // hf-e2mq: Platz 7 ist bei 3er-Gruppen unmöglich (@TM-249), die Wahl bleibt trotzdem eine Änderung
  it('@TM-249 Gegenprobe, 2×3: zusätzlich der gerade unmögliche Platz 7: bleibt eine Änderung', () => {
    const sechs: Partial<Tournament> = { numberOfTeams: 6, teams: teams('AAABBB') };
    const vorher = published({ ...sechs, finalsConfig: { preset: 'top-4', placements: [3] } });
    const nachher: Tournament = { ...vorher, finalsConfig: { preset: 'top-4', placements: [3, 7] } };
    expect(hasStructuralChanges(vorher, nachher)).toBe(true);
  });

  it('dieselbe Voreinstellung ausdrücklich gespeichert ist keine Änderung', () => {
    const vorher = stand({ preset: 'top-4' });
    const ausdruecklich: Tournament = { ...vorher, finalsConfig: {
      preset: 'top-4', placements: [3], parallelSemifinals: true, parallelQuarterfinals: true, parallelRoundOf16: true,
      tiebreaker: 'overtime-then-shootout', tiebreakerDuration: 5, tiebreakerByRound: { final: 'overtime-then-shootout' },
    } };
    expect(hasStructuralChanges(vorher, ausdruecklich)).toBe(false);
  });
});
