/**
 * Kapitelwahl des Statistik-Berichts unter „Exporte“ (@DR-065, @DR-067, @DR-070, @DR-073, @BM-058; Endplatzierung aus dem
 * gespeicherten Endstand, @ET-045). Die PDF-Erzeugung ist ersetzt; ihr Inhalt ist in `src/lib/pdf/__tests__` geprüft.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import type { Tournament } from '../../../../../types/tournament';
import { nikolausturnier } from '../../../../../core/statistics/__tests__/nikolausturnier';
import { installiereGeraet } from '../../../../../test/geraetSpeicher';
import { erwarteBedeutungsSymbol } from '../../../../../test/symbolForm';
import { ExportsCategory } from '../index';

const darf = vi.hoisted(() => ({ value: true }));
vi.mock('../../../../auth/hooks/useCan', () => ({ useCan: () => darf.value, useCanState: () => ({ allowed: darf.value, isLoading: false }) }));
vi.mock('../../../../../features/match-engine/loadEngineEventsForExport', () => ({ loadEngineEventsForExport: vi.fn(async () => new Map()) }));
vi.mock('../../../../../features/match-engine/useMatchEngineContext', () => ({ useMatchEngineContextOptional: () => ({}) }));
vi.mock('../../../../../lib/sentry', () => ({ captureFeatureError: vi.fn() }));
const pdf = vi.hoisted(() => vi.fn());
vi.mock('../../../../../lib/pdf/statisticsPdf', () => ({ exportStatisticsToPDF: pdf }));
const readStandings = vi.hoisted(() => vi.fn());
vi.mock('../../../../../core/repositories/storedFinalStandingsRead', () => ({ readStoredFinalStandings: readStandings }));

const RANKING = [{ place: 1, teamId: 'x', teamName: 'FC Nord', origin: { kind: 'groupPlace', group: 'A', place: 1 } }];
const ALL = ['numbers', 'placement', 'scorers', 'fairPlay', 'records', 'cleanSheets', 'shootouts'];
const DEFAULT = ['numbers', 'placement', 'scorers', 'fairPlay'];
const finishedCup = (extra: Partial<Tournament> = {}): Tournament =>
  nikolausturnier({ lifecycleStatus: 'finished', finishedAt: '2026-12-06T17:00:00.000Z', ...extra });

function Adresse() {
  const { pathname, search } = useLocation();
  return <output data-testid="adresse">{`${pathname}${search}`}</output>;
}

const adresse = () => screen.getByTestId('adresse').textContent;

function view(tournament: Tournament, start = '/tournament/t/admin/exports?bericht=statistik') {
  return render(
    <MemoryRouter initialEntries={[start]}>
      <Adresse />
      <Routes>
        <Route path="/tournament/:id/admin/exports" element={
          <ExportsCategory tournamentId={tournament.id} tournament={tournament} onTournamentUpdate={vi.fn()} onMatchesUpdate={vi.fn()} />
        } />
      </Routes>
    </MemoryRouter>,
  );
}

const box = (chapter: string) => screen.getByTestId(`statistik-kapitel-${chapter}`);
const create = () => screen.getByTestId('statistik-pdf-erstellen');
const checked = () => ALL.filter(chapter => (box(chapter) as HTMLInputElement).checked);
const sentChapters = () => (pdf.mock.calls[0]?.[3] as { chapters: string[]; placement: unknown[] });
const ready = () => waitFor(() => expect(create()).toHaveAttribute('aria-busy', 'false'));

afterEach(() => { vi.restoreAllMocks(); });

beforeEach(() => {
  vi.clearAllMocks();
  installiereGeraet();
  darf.value = true;
  pdf.mockResolvedValue('saved');
  readStandings.mockResolvedValue({ status: 'ok', snapshot: { ranking: RANKING }, finishedAt: '2026-12-06T17:00:00.000Z' });
});

describe('@OB-038 Seitenkopf „Statistik-Bericht“', () => {
  it('@OB-038 zeigt ein gezeichnetes Diagramm, nicht die drei Striche eines Menüs', () => {
    view(finishedCup());
    const svg = screen.getByRole('heading', { level: 1 }).querySelector('svg')!;
    erwarteBedeutungsSymbol(svg);
    expect(svg).toHaveAttribute('data-icon', 'chart');
  });
});

describe('@DR-065 Kapitel wählen', () => {
  it('@DR-065 sind vorausgewählt: Turnier in Zahlen, Endplatzierung, Torschützenliste, Fair-Play – nicht: Rekorde, Zu-null, Strafstoßschießen', () => {
    view(finishedCup());
    expect(checked()).toEqual(DEFAULT);
  });

  it('@DR-065 die sieben Kästchen stehen in der festen Reihenfolge', () => {
    view(finishedCup());
    expect(screen.getAllByRole('checkbox').map(input => input.getAttribute('data-testid'))).toEqual(ALL.map(c => `statistik-kapitel-${c}`));
  });

  it.each([
    ['die Vorauswahl unverändert', [], DEFAULT],
    ['zusätzlich Rekorde, ohne Endplatzierung', ['records', 'placement'], ['numbers', 'scorers', 'fairPlay', 'records']],
    ['nur Fair-Play-Tabelle und Strafstoßschießen-Bilanz', ['numbers', 'placement', 'scorers', 'shootouts'], ['fairPlay', 'shootouts']],
  ])('@DR-065 „PDF erstellen“ übergibt genau die gewählten Kapitel: %s', async (_name, clicks, expected) => {
    const user = userEvent.setup();
    view(finishedCup());
    for (const chapter of clicks) { await user.click(box(chapter)); }
    await ready();
    await user.click(create());
    await waitFor(() => expect(pdf).toHaveBeenCalledTimes(1));
    expect(sentChapters().chapters).toEqual(expected);
    expect(await screen.findByText('admin:exports.statistics.success')).toBeInTheDocument();
  });

  it('@DR-065 „Statistik-Bericht öffnen“ setzt ?bericht=statistik, „Zurück“ führt zu den Exporten', async () => {
    const user = userEvent.setup();
    view(finishedCup(), '/tournament/t/admin/exports');
    expect(screen.queryByTestId('statistik-bericht')).toBeNull();
    await user.click(screen.getByText('admin:exports.statistics.title'));
    await user.click(screen.getByTestId('statistik-bericht-oeffnen'));
    expect(adresse()).toBe('/tournament/t/admin/exports?bericht=statistik');
    await user.click(screen.getByTestId('statistik-zurueck'));
    expect(adresse()).toBe('/tournament/t/admin/exports');
    expect(screen.queryByTestId('statistik-bericht')).toBeNull();
  });

  it('@DR-065 direkt über die Adresse geöffnet führt „Zurück“ ebenfalls zu den Exporten', async () => {
    const user = userEvent.setup();
    view(finishedCup());
    await user.click(screen.getByTestId('statistik-zurueck'));
    expect(adresse()).toBe('/tournament/t/admin/exports');
  });
});

describe('@DR-067 die Auswahl bleibt je Turnier gespeichert', () => {
  it('@DR-067 erneut öffnen: Rekorde und Strafstoßschießen-Bilanz sind weiter gewählt', async () => {
    const user = userEvent.setup();
    const first = view(finishedCup());
    await user.click(box('records'));
    await user.click(box('shootouts'));
    await ready();
    await user.click(create());
    await waitFor(() => expect(pdf).toHaveBeenCalled());
    first.unmount();
    view(finishedCup());
    expect(checked()).toEqual([...DEFAULT, 'records', 'shootouts']);
  });

  it('@DR-067 gibt es zu keinem gewählten Kapitel etwas zu zeigen, sagt die Ansicht das', async () => {
    pdf.mockResolvedValue('empty');
    const user = userEvent.setup();
    view(finishedCup());
    await ready();
    await user.click(create());
    expect(await screen.findByText('admin:exports.statistics.nothingToShow')).toBeInTheDocument();
    expect(screen.queryByText('admin:exports.statistics.success')).toBeNull();
  });
});

describe('@DR-070 Kindermodus', () => {
  it('@DR-070 die Torschützenliste ist nicht vorausgewählt, lässt sich aber wählen', async () => {
    const user = userEvent.setup();
    view(finishedCup({ hideScoresForPublic: true }));
    expect(checked()).toEqual(['numbers', 'placement', 'fairPlay']);
    await user.click(box('scorers'));
    expect(checked()).toEqual(DEFAULT);
  });
});

describe('@DR-073 ohne gewähltes Kapitel kein PDF', () => {
  it('@DR-073 alle abgewählt: Taste gesperrt, Hinweis darunter; ein Häkchen gibt sie wieder frei', async () => {
    const user = userEvent.setup();
    view(finishedCup());
    for (const chapter of DEFAULT) { await user.click(box(chapter)); }
    expect(create()).toBeDisabled();
    const hint = screen.getByTestId('statistik-hinweis-leer');
    expect(hint).toHaveTextContent('admin:exports.statistics.chooseOne');
    expect(create().getAttribute('aria-describedby')).toBe(hint.id);
    expect(create().compareDocumentPosition(hint) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await user.click(box('records'));
    expect(create()).toBeEnabled();
    expect(screen.queryByTestId('statistik-hinweis-leer')).toBeNull();
  });
});

describe('@BM-058 nur die Turnierleitung', () => {
  it('@BM-058 Tom wird der Statistik-Bericht nicht angeboten', () => {
    darf.value = false;
    view(finishedCup(), '/tournament/t/admin/exports');
    expect(screen.queryByText('admin:exports.statistics.title')).toBeNull();
  });

  it('@BM-058 Tom bekommt ihn auch über die direkte Adresse nicht', () => {
    darf.value = false;
    view(finishedCup());
    expect(screen.queryByTestId('statistik-bericht')).toBeNull();
    expect(screen.queryByTestId('statistik-pdf-erstellen')).toBeNull();
  });

  it('@BM-058 direkte Adresse: Tom liest, wer den Bericht erstellt, und kommt mit der Taste zurück zu den Exporten', async () => {
    darf.value = false;
    const user = userEvent.setup();
    view(finishedCup());
    expect(screen.getByText('admin:exports.statistics.leadOnly')).toBeInTheDocument();
    expect(screen.queryByText('admin:exports.statistics.description')).toBeNull();
    await user.click(screen.getByTestId('statistik-zurueck'));
    expect(adresse()).toBe('/tournament/t/admin/exports');
  });
});

describe('@DR-066 Endplatzierung aus dem gespeicherten Endstand (@ET-045)', () => {
  it('@DR-066 abgeschlossen: die gespeicherten Plätze gehen ins PDF', async () => {
    const user = userEvent.setup();
    view(finishedCup());
    await ready();
    await user.click(create());
    await waitFor(() => expect(pdf).toHaveBeenCalled());
    expect(sentChapters().placement).toEqual(RANKING);
    expect(screen.queryByText('admin:exports.statistics.placementAfterFinish')).toBeNull();
  });

  it('@DR-066 noch nicht abgeschlossen: Hinweis am Kästchen, keine Plätze im PDF, der Endstand wird nicht gelesen', async () => {
    const user = userEvent.setup();
    view(nikolausturnier());
    expect(screen.getByText('admin:exports.statistics.placementAfterFinish')).toBeInTheDocument();
    await user.click(create());
    await waitFor(() => expect(pdf).toHaveBeenCalled());
    expect(sentChapters().placement).toEqual([]);
    expect(readStandings).not.toHaveBeenCalled();
  });

  it('@DR-066 der Endstand lädt noch: die Taste wartet', async () => {
    readStandings.mockReturnValue(new Promise(() => undefined));
    const user = userEvent.setup();
    view(finishedCup());
    expect(create()).toHaveAttribute('aria-busy', 'true');
    await user.click(create());
    expect(pdf).not.toHaveBeenCalled();
  });

  it.each([
    ['failed', 'placementUnavailable'],
    ['none', 'placementNotStored'],
  ])('@DR-066 Endstand %s und gewählt: keine Datei, Meldung %s; ohne das Kapitel geht es', async (status, key) => {
    readStandings.mockResolvedValue({ status });
    const user = userEvent.setup();
    view(finishedCup());
    await ready();
    const reads = readStandings.mock.calls.length;
    await user.click(create());
    expect(await screen.findByText(`admin:exports.statistics.${key}`)).toBeInTheDocument();
    expect(pdf).not.toHaveBeenCalled();
    // Nur ein gescheitertes Lesen wird wiederholt; ohne gespeicherten Endstand hilft das nicht.
    await ready();
    expect(readStandings.mock.calls.length).toBe(status === 'failed' ? reads + 1 : reads);
    // @ET-045: auch die Torschützen kommen nur aus dem gespeicherten Endstand
    await user.click(box('placement'));
    await ready();
    await user.click(create());
    expect(await screen.findByText(`admin:exports.statistics.${key}`)).toBeInTheDocument();
    expect(pdf).not.toHaveBeenCalled();
    await user.click(box('scorers'));
    await ready();
    await user.click(create());
    await waitFor(() => expect(pdf).toHaveBeenCalled());
    expect(sentChapters().chapters).toEqual(['numbers', 'fairPlay']);
  });

  it('@ET-045 abgeschlossen: die gespeicherte Torschützenliste geht ins PDF, auch ohne Endplatzierung', async () => {
    const scorers = [{ kind: 'player', rank: 1, teamId: 'x', teamName: 'FC Nord', number: 7, goals: 1 }];
    readStandings.mockResolvedValue({ status: 'ok', snapshot: { ranking: RANKING, scorers }, finishedAt: '2026-12-06T17:00:00.000Z' });
    const user = userEvent.setup();
    view(finishedCup());
    await user.click(box('placement'));
    await ready();
    await user.click(create());
    await waitFor(() => expect(pdf).toHaveBeenCalled());
    expect((pdf.mock.calls[0]?.[3] as { scorers: unknown }).scorers).toEqual(scorers);
  });

  it('@ET-045 ohne gespeicherten Endstand meldet nur ein Bericht mit Torschützen oder Platzierung etwas', async () => {
    readStandings.mockResolvedValue({ status: 'none' });
    const user = userEvent.setup();
    view(finishedCup());
    await user.click(box('placement'));
    await user.click(box('scorers'));
    await ready();
    await user.click(create());
    await waitFor(() => expect(pdf).toHaveBeenCalled());
    expect(screen.queryByText('admin:exports.statistics.placementNotStored')).toBeNull();
  });
});
