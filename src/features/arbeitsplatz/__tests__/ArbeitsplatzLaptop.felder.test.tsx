/**
 * Der Feld-Umschalter und die Hinweise des Laptop-Aufbaus (Ebene „UI“), aus dem Gherkin von @AB-034, @AB-036 und @AB-062
 * (docs/anforderungen/2026-12-03_arbeitsplatz-aufbau-und-wege.md). Spiel-Hook und Tafel sind ersetzt; geprüft wird, was der Aufbau daraus macht.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { createMockTournament } from '../../../test/factories';
import { initRealDeI18n } from '../../../test/realDeI18n';
import type { GeneratedSchedule } from '../../../core/generators';
import type { FeldStand } from '../model/feldStaende';
import { ArbeitsplatzLaptop, type LadeHinweis } from '../ArbeitsplatzLaptop';

vi.unmock('i18next');
vi.unmock('react-i18next');
vi.mock('../../../components/live-cockpit/frame/cockpitFrame', () => ({ useAnnounceCockpitFrame: vi.fn() }));
vi.mock('../../../components/live-cockpit/areas/ScoreboardArea', () => ({ ScoreboardArea: () => <div data-testid="tafel" /> }));
vi.mock('../ArbeitsplatzVerbindung', () => ({ ArbeitsplatzVerbindung: () => <div data-testid="verbindung-stub" /> }));

const spielMock = vi.hoisted((): { feld: number; anzahlFelder: number; feldStaende: unknown[] } => ({ feld: 1, anzahlFelder: 2, feldStaende: [] }));
vi.mock('../hooks/useArbeitsplatzSpiel', () => ({
  useArbeitsplatzSpiel: () => ({ feld: spielMock.feld, anzahlFelder: spielMock.anzahlFelder, feldStaende: spielMock.feldStaende, wechsleFeld: vi.fn(), ansicht: { art: 'tafel', tafel: {} } }),
}));

const turnier = createMockTournament({ id: 't1', matches: [{ id: 'm1' } as never] });
const spielplan = { allMatches: [] } as unknown as GeneratedSchedule;
const laeuft = (feld: number): FeldStand => ({ feld, laeuft: true, tore: { heim: 1, gast: 0 }, rest: '4:10' });
const steht = (feld: number): FeldStand => ({ feld, laeuft: false, tore: null, rest: null });

function zeige(zustand: 'laeuft' | 'abgeschlossen' = 'laeuft', ladeHinweis?: LadeHinweis): void {
  render(
    <MemoryRouter initialEntries={['/tournament/t1/turniertag']}>
      <ArbeitsplatzLaptop tournament={turnier} schedule={spielplan} turnierZustand={zustand} ladeHinweis={ladeHinweis} />
    </MemoryRouter>,
  );
}

beforeAll(async () => { await initRealDeI18n(); });
beforeEach(() => { spielMock.feld = 1; spielMock.anzahlFelder = 2; spielMock.feldStaende = [laeuft(1), steht(2)]; });

describe('@AB-034 Der Feld-Umschalter erscheint nur bei zwei oder mehr Feldern [UI]', () => {
  it('@AB-034 Zeile 1 [UI] ein Feld: oben steht kein Umschalter', () => {
    spielMock.anzahlFelder = 1;
    spielMock.feldStaende = [laeuft(1)];
    zeige();
    expect(screen.queryByTestId('arbeitsplatz-felder')).toBeNull();
    expect(screen.queryByTestId('arbeitsplatz-feldwahl')).toBeNull();
  });

  it('@AB-034 Zeile 2 [UI] zwei Felder: der Umschalter steht über der Mitte, nicht in ihr (in der Mitte steht nur das Spiel)', () => {
    zeige();
    expect(screen.getByTestId('arbeitsplatz-felder')).toBeInTheDocument();
    expect(within(screen.getByTestId('arbeitsplatz-mitte')).queryByTestId('arbeitsplatz-felder')).toBeNull();
  });

  it('Zusatz (ohne Kennung) [UI] zu @AB-034: nach dem Abschluss gibt es nichts zu wählen, der Umschalter entfällt', () => {
    zeige('abgeschlossen');
    expect(screen.queryByTestId('arbeitsplatz-felder')).toBeNull();
  });
});

describe('@AB-045 Zeile 2 Ohne Spielplan steht kein Umschalter mit „zwischen den Spielen“ [UI]', () => {
  it('Zusatz (ohne Kennung) [UI] zu @AB-045 Zeile 2: ein Turnier mit zwei Feldern, aber ohne Spielplan: der Umschalter entfällt (kein leeres Cockpit)', () => {
    render(
      <MemoryRouter initialEntries={['/tournament/t1/turniertag']}>
        <ArbeitsplatzLaptop tournament={createMockTournament({ id: 't1', matches: [] })} schedule={spielplan} turnierZustand="laeuft" />
      </MemoryRouter>,
    );
    expect(screen.queryByTestId('arbeitsplatz-felder')).toBeNull();
    expect(screen.getByTestId('arbeitsplatz-kein-spielplan')).toBeInTheDocument();
  });
});

describe('@AB-036 Beim Öffnen zeigt der Arbeitsplatz das Feld, das Olli am wahrscheinlichsten meint [UI]', () => {
  it.each([
    ['Zeile 1', 'die Adresse nennt Feld 2', 2],
    ['Zeile 2', 'die Adresse nennt kein Feld, auf Feld 2 läuft ein Spiel, auf Feld 1 keins', 2],
    ['Zeile 3', 'die Adresse nennt kein Feld, auf beiden läuft ein Spiel, Olli hat zuletzt Feld 2 gesehen', 2],
    ['Zeile 4', 'die Adresse nennt kein Feld, auf keinem läuft ein Spiel', 1],
  ] as const)('@AB-036 %s [UI] %s: der Umschalter markiert das gewählte Feld %i (die Wahl selbst ist in PR-A und im E2E getestet)', (_zeile, _lage, feld) => {
    spielMock.feld = feld;
    zeige();
    expect(screen.getByTestId(`arbeitsplatz-felder-${String(feld)}`)).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId(`arbeitsplatz-felder-${String(feld === 1 ? 2 : 1)}`)).toHaveAttribute('aria-pressed', 'false');
  });
});

describe('@AB-062 Scheitert das Laden oder dauert es lange, sagt der Arbeitsplatz das [UI]', () => {
  it('@AB-062 Zeile 1 [UI] der Server antwortet nach 10 Sekunden noch nicht, das Gerät kennt das Turnier: der Stand vom Gerät mit dem Hinweis „Laden dauert länger“', () => {
    zeige('laeuft', 'dauertLaenger');
    expect(screen.getByTestId('arbeitsplatz-lade-hinweis')).toHaveTextContent('Laden dauert länger');
    expect(screen.getByTestId('tafel')).toBeInTheDocument();
  });

  it('@AB-062 Zeile 2 [UI] der Server antwortet mit einem Fehler, das Gerät kennt das Turnier: der Stand vom Gerät mit „Der Server antwortet nicht“', () => {
    zeige('laeuft', 'serverAntwortetNicht');
    expect(screen.getByTestId('arbeitsplatz-lade-hinweis')).toHaveTextContent('Der Server antwortet nicht');
    expect(screen.getByTestId('tafel')).toBeInTheDocument();
  });

  it('Zusatz (ohne Kennung) [UI] zu @AB-062: ohne Ladeproblem steht kein Hinweis da', () => {
    zeige();
    expect(screen.queryByTestId('arbeitsplatz-lade-hinweis')).toBeNull();
  });
});
