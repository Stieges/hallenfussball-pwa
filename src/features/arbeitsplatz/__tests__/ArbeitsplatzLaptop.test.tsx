/**
 * Ansicht „Arbeitsplatz Laptop“ (Ebene „UI“), aus dem Gherkin von @AB-001, @AB-004, @AB-045, @AB-046, @AB-051, @AB-066 bis @AB-068, @AB-070 bis @AB-073
 * (docs/anforderungen/2026-12-03_arbeitsplatz-aufbau-und-wege.md). Spiel-Hook und Tafel sind ersetzt; geprüft wird, was die Seite daraus macht.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import type { ReactElement } from 'react';
import { createMockTournament } from '../../../test/factories';
import { initRealDeI18n } from '../../../test/realDeI18n';
import type { GeneratedSchedule } from '../../../core/generators';
import type { SpielAnsicht } from '../hooks/useArbeitsplatzSpiel';
import { ArbeitsplatzLaptop } from '../ArbeitsplatzLaptop';

vi.unmock('i18next');
vi.unmock('react-i18next');
vi.mock('../../../components/live-cockpit/frame/cockpitFrame', () => ({ useAnnounceCockpitFrame: vi.fn() }));
vi.mock('../../../components/live-cockpit/areas/ScoreboardArea', () => ({ ScoreboardArea: () => <div data-testid="tafel" /> }));

const spielMock = vi.hoisted((): { ansicht: unknown; feld: number; wechsleFeld: ReturnType<typeof vi.fn> } => ({ ansicht: { art: 'laedt' }, feld: 1, wechsleFeld: vi.fn() }));
vi.mock('../hooks/useArbeitsplatzSpiel', () => ({
  useArbeitsplatzSpiel: () => ({ feld: spielMock.feld, anzahlFelder: 3, wechsleFeld: spielMock.wechsleFeld, ansicht: spielMock.ansicht }),
}));

const turnier = createMockTournament({ id: 't1' });
const spielplan = { allMatches: [] } as unknown as GeneratedSchedule;

function Ort(): ReactElement { return <div data-testid="ort">{useLocation().pathname}</div>; }

function zeige(ansicht: SpielAnsicht, zustand: 'laeuft' | 'abgeschlossen' | 'abgebrochen' = 'laeuft', nurEigenesFeld = false): void {
  spielMock.ansicht = ansicht;
  render(
    <MemoryRouter initialEntries={['/tournament/t1/turniertag']}>
      <Routes>
        <Route path="/tournament/t1/turniertag" element={<ArbeitsplatzLaptop tournament={turnier} schedule={spielplan} turnierZustand={zustand} nurEigenesFeld={nurEigenesFeld} />} />
        <Route path="*" element={<Ort />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeAll(async () => { await initRealDeI18n(); });
beforeEach(() => { spielMock.feld = 1; spielMock.wechsleFeld.mockReset(); });

describe('@AB-004 Die feste Phasenleiste [UI]', () => {
  it('@AB-004 Zeile 1 [UI] links stehen die drei Phasen mit ihren Punkten, „Spiel leiten“ ist die aktuelle Ansicht', () => {
    zeige({ art: 'laedt' });
    expect(screen.getByTestId('phasenleiste')).toBeInTheDocument();
    expect(screen.getByTestId('phase-punkt-turniertag-spielLeiten')).toHaveAttribute('aria-current', 'page');
    expect(screen.getByTestId('phase-punkt-abschluss-export')).toBeInTheDocument();
  });

  it('@AB-065 Zeile 1 [UI] ein Punkt mit Ziel öffnet die heutige Ansicht (Spielplan)', () => {
    zeige({ art: 'laedt' });
    fireEvent.click(screen.getByTestId('phase-punkt-vorbereiten-spielplan'));
    expect(screen.getByTestId('ort').textContent).toBe('/tournament/t1/schedule');
  });

  it('@AB-065 Zeile 2 [UI] „folgt“-Punkte sind nicht antippbar und haben kein Ziel', () => {
    zeige({ art: 'laedt' });
    const punkt = screen.getByTestId('phase-punkt-turniertag-farbenLeibchen');
    expect(punkt).toHaveAttribute('aria-disabled', 'true');
    expect(punkt).not.toHaveAttribute('href');
  });
});

describe('@AB-046 / @AB-051 Zustände der Mitte [UI]', () => {
  it('@AB-046 Z2 [UI] lädt: Platzhalter, keine Tafel, keine Zahlen', () => {
    zeige({ art: 'laedt' });
    expect(screen.getByTestId('arbeitsplatz-laedt')).toBeInTheDocument();
    expect(screen.queryByTestId('tafel')).toBeNull();
  });

  it('@AB-046 Z3 [UI] mit Spiel: die Tafel erscheint', () => {
    zeige({ art: 'tafel', tafel: {} as never });
    expect(screen.getByTestId('tafel')).toBeInTheDocument();
  });

  it('@AB-051 Z1 [UI] abgeschlossen: Hinweis „abgeschlossen“ steht über dem Stand', () => {
    zeige({ art: 'tafel', tafel: {} as never }, 'abgeschlossen');
    expect(screen.getByTestId('arbeitsplatz-geschlossen-hinweis')).toBeInTheDocument();
    expect(screen.getByTestId('tafel')).toBeInTheDocument();
  });

  it('@AB-051 Z2 [UI] abgebrochen: Hinweis „abgebrochen“', () => {
    zeige({ art: 'tafel', tafel: {} as never }, 'abgebrochen');
    expect(screen.getByTestId('arbeitsplatz-geschlossen-hinweis').textContent).toMatch(/abgebrochen/i);
  });

  it('@AB-051 Z2 [UI] abgeschlossen ohne gespieltes Spiel: eigener Zustand', () => {
    zeige({ art: 'nichtGespielt' }, 'abgeschlossen');
    expect(screen.getByTestId('arbeitsplatz-nicht-gespielt')).toBeInTheDocument();
  });
});

describe('@AB-066 Nur ansehen [UI]', () => {
  it('@AB-066 Zeile 1 [UI] läuft das Turnier, nennt ein fester Hinweis die heutige Ansicht und die Taste führt dorthin (Feld bleibt)', () => {
    spielMock.feld = 2;
    zeige({ art: 'tafel', tafel: {} as never });
    fireEvent.click(screen.getByTestId('arbeitsplatz-zur-heutigen-ansicht'));
    expect(screen.getByTestId('ort').textContent).toBe('/tournament/t1/live');
  });

  it('@AB-066 Zeile 2 [UI] außer Phasenleiste und Hinweis gibt es keine Taste zum Eintragen (Tor, Pause, Abpfiff)', () => {
    zeige({ art: 'tafel', tafel: {} as never });
    const tasten = screen.getAllByRole('button').map((b) => b.getAttribute('data-testid'));
    expect(tasten).toEqual(['arbeitsplatz-zur-heutigen-ansicht']);
  });

  it('@AB-066 Zeile 3 [UI] Tastenkürzel des Cockpits tun nichts (kein Wechsel der Adresse)', () => {
    zeige({ art: 'tafel', tafel: {} as never });
    fireEvent.keyDown(window, { key: 'g' });
    fireEvent.keyDown(window, { key: ' ' });
    expect(screen.queryByTestId('ort')).toBeNull();
  });
});

describe('@AB-045 / @AB-070 bis @AB-073 Leere Mitte [UI]', () => {
  it('@AB-045 Zeile 1 [UI] kein Spiel an diesem Feld: Hinweis mit Taste zum Spielplan', () => {
    zeige({ art: 'leer', hinweis: { art: 'keinSpielAnFeld' } });
    fireEvent.click(screen.getByTestId('arbeitsplatz-zum-spielplan'));
    expect(screen.getByTestId('ort').textContent).toBe('/tournament/t1/schedule');
  });

  it('@AB-071 Zeile 2 [UI] kein Spiel mehr im Turnier: Hinweis mit Taste zum Abschluss', () => {
    zeige({ art: 'leer', hinweis: { art: 'keinSpielMehr' } });
    fireEvent.click(screen.getByTestId('arbeitsplatz-zum-abschluss'));
    expect(screen.getByTestId('ort').textContent).toBe('/tournament/t1/admin');
  });

  it('@AB-070 Zeile 1 [UI] Feld fertig, auf Feld 2 läuft Spiel 24: Satz mit Nummer, Taste „Zu Feld 2“ wechselt das Feld', () => {
    zeige({ art: 'leer', hinweis: { art: 'andereLaeuft', haupt: { feld: 2, nummer: 24 }, weitere: [], mitTaste: true } });
    expect(screen.getByTestId('arbeitsplatz-leer-andere-laeuft').textContent).toMatch(/24/);
    fireEvent.click(screen.getByTestId('arbeitsplatz-zu-feld'));
    expect(spielMock.wechsleFeld).toHaveBeenCalledWith(2);
  });

  it('@AB-072 Zeile 1 [UI] weitere laufende Felder stehen kleiner darunter', () => {
    zeige({ art: 'leer', hinweis: { art: 'andereLaeuft', haupt: { feld: 2, nummer: 24 }, weitere: [{ feld: 3, nummer: 25 }], mitTaste: true } });
    expect(screen.getByTestId('arbeitsplatz-leer-andere-laeuft').textContent).toMatch(/25/);
  });

  it('@AB-073 Zeile 2 [UI] nur ein Feld zugeteilt: nur der Satz, keine Taste, keine weiteren Felder', () => {
    zeige({ art: 'leer', hinweis: { art: 'andereLaeuft', haupt: { feld: 2, nummer: 24 }, weitere: [{ feld: 3, nummer: 25 }], mitTaste: false } }, 'laeuft', true);
    expect(screen.queryByTestId('arbeitsplatz-zu-feld')).toBeNull();
    const text = screen.getByTestId('arbeitsplatz-leer-andere-laeuft').textContent ?? '';
    expect(text).toMatch(/24/);
    expect(text).not.toMatch(/25/);
  });
});

describe('Weitere Zustände der Mitte [UI]', () => {
  it('@AB-046 Zeile 4 [UI] Vorbereitung fehlt: Fehlerzustand mit „Erneut“', () => {
    const erneut = vi.fn();
    zeige({ art: 'vorbereitungFehlt', erneut });
    fireEvent.click(screen.getByTestId('arbeitsplatz-erneut'));
    expect(erneut).toHaveBeenCalled();
  });

  it('@AB-046 Zeile 5 [UI] Spiel nicht leitbar: Hinweis ohne Tafel', () => {
    zeige({ art: 'nichtLeitbar', grund: 'skipped' });
    expect(screen.getByTestId('arbeitsplatz-nicht-leitbar')).toBeInTheDocument();
  });
});
