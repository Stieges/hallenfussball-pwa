/**
 * Ansicht „Arbeitsplatz Laptop“ (Ebene „UI“), aus dem Gherkin von @AB-004, @AB-045, @AB-046, @AB-051, @AB-065, @AB-066, @AB-070 bis @AB-073
 * (docs/anforderungen/2026-12-03_arbeitsplatz-aufbau-und-wege.md). Spiel-Hook und Tafel sind ersetzt; geprüft wird, was die Seite daraus macht.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { useCockpitShortcuts } from '../../../components/live-cockpit/hooks/useCockpitShortcuts';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import type { ReactElement } from 'react';
import { createMockTournament } from '../../../test/factories';
import { initRealDeI18n } from '../../../test/realDeI18n';
import type { GeneratedSchedule } from '../../../core/generators';
import type { SpielAnsicht } from '../hooks/useArbeitsplatzSpiel';
import { ArbeitsplatzLaptop } from '../ArbeitsplatzLaptop';

vi.unmock('i18next');
vi.unmock('react-i18next');
// Spion vor dem echten Kürzel-Hook: der Arbeitsplatz darf ihn nie einhängen (@AB-066); die Gegenprobe benutzt den echten Hook
vi.mock('../../../components/live-cockpit/hooks/useCockpitShortcuts', async (original) => {
  const echt = await original<typeof import('../../../components/live-cockpit/hooks/useCockpitShortcuts')>();
  return { ...echt, useCockpitShortcuts: vi.fn(echt.useCockpitShortcuts) };
});
vi.mock('../../../components/live-cockpit/frame/cockpitFrame', () => ({ useAnnounceCockpitFrame: vi.fn() }));
vi.mock('../../../components/live-cockpit/areas/ScoreboardArea', () => ({ ScoreboardArea: () => <div data-testid="tafel" /> }));

const spielMock = vi.hoisted((): { ansicht: unknown; feld: number; wechsleFeld: ReturnType<typeof vi.fn> } => ({ ansicht: { art: 'laedt' }, feld: 1, wechsleFeld: vi.fn() }));
vi.mock('../ArbeitsplatzVerbindung', () => ({ ArbeitsplatzVerbindung: () => <div data-testid="verbindung-stub" /> }));
vi.mock('../hooks/useArbeitsplatzSpiel', () => ({
  useArbeitsplatzSpiel: () => ({ feld: spielMock.feld, anzahlFelder: 3, feldStaende: [], wechsleFeld: spielMock.wechsleFeld, ansicht: spielMock.ansicht }),
}));

const turnier = createMockTournament({ id: 't1', matches: [{ id: 'm1' } as never] });
const turnierOhnePlan = createMockTournament({ id: 't1', matches: [] });
const spielplan = { allMatches: [] } as unknown as GeneratedSchedule;

function Ort(): ReactElement { return <div data-testid="ort">{useLocation().pathname}</div>; }

function zeige(ansicht: SpielAnsicht, zustand: 'laeuft' | 'abgeschlossen' | 'abgebrochen' = 'laeuft', nurEigenesFeld = false, mitSpielplan = true): void {
  spielMock.ansicht = ansicht;
  render(
    <MemoryRouter initialEntries={['/tournament/t1/turniertag']}>
      <Routes>
        <Route path="/tournament/t1/turniertag" element={<ArbeitsplatzLaptop tournament={mitSpielplan ? turnier : turnierOhnePlan} schedule={spielplan} turnierZustand={zustand} nurEigenesFeld={nurEigenesFeld} />} />
        <Route path="*" element={<Ort />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeAll(async () => { await initRealDeI18n(); });
beforeEach(() => { spielMock.feld = 1; spielMock.wechsleFeld.mockReset(); vi.mocked(useCockpitShortcuts).mockClear(); });
afterEach(() => { vi.restoreAllMocks(); });

describe('@AB-004 / @AB-065 Die feste Phasenleiste [UI]', () => {
  it('@AB-004 Zeile 2 [UI] Turniertag: links stehen die Phasen mit ihren Punkten, „Spiel leiten“ ist die aktuelle Ansicht', () => {
    zeige({ art: 'laedt' });
    expect(screen.getByTestId('phasenleiste')).toBeInTheDocument();
    expect(screen.getByTestId('phase-punkt-turniertag-spielLeiten')).toHaveAttribute('aria-current', 'page');
  });

  it.each([
    ['Zeile 1', 'vorbereiten', ['grunddaten', 'teams', 'spielplan', 'regeln', 'sichtbarkeit', 'sponsoren']],
    ['Zeile 2', 'turniertag', ['spielLeiten', 'spielplanBearbeiten', 'helfer', 'bildschirme', 'hallenton', 'farbenLeibchen']],
    ['Zeile 3', 'abschluss', ['ergebnisse', 'export', 'aktivitaetsprotokoll', 'gefahrenbereich', 'turnierAbschliessen']],
  ] as const)('@AB-004 %s [UI] Phase „%s“: alle Punkte stehen in der Leiste', (_zeile, phase, punkte) => {
    zeige({ art: 'laedt' });
    for (const punkt of punkte) { expect(screen.getByTestId(`phase-punkt-${phase}-${punkt}`)).toBeInTheDocument(); }
  });

  it('@AB-065 Zeile 3 [UI] Vorbereiten › Spielplan öffnet die heutige Ansicht (Spielplan)', () => {
    zeige({ art: 'laedt' });
    fireEvent.click(screen.getByTestId('phase-punkt-vorbereiten-spielplan'));
    expect(screen.getByTestId('ort').textContent).toBe('/tournament/t1/schedule');
  });

  it('@AB-065 Zeile 11 [UI] Turniertag › Farben und Leibchen ist „folgt“: nicht antippbar, kein Link', () => {
    zeige({ art: 'laedt' });
    const punkt = screen.getByTestId('phase-punkt-turniertag-farbenLeibchen');
    expect(punkt).toHaveAttribute('aria-disabled', 'true');
    expect(punkt).not.toHaveAttribute('href');
  });
});

describe('@AB-046 Zustände der Mitte [UI]', () => {
  it('Zusatz (ohne Kennung) [UI] zu @AB-046 Zeile 2: die Mitte des Laptops zeigt, solange das Spiel lädt, die Tafel als Platzhalter, keine Tafel, nie „0 : 0“ oder „00:00“', () => {
    zeige({ art: 'laedt' });
    expect(screen.getByTestId('arbeitsplatz-laedt')).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByTestId('tafel-platzhalter')).toBeInTheDocument();
    expect(screen.queryByTestId('tafel')).toBeNull();
    expect(document.body.textContent).not.toMatch(/0\s*:\s*0|00:00/);
  });

  it('Zusatz (ohne Kennung) [UI] mit einem Spiel erscheint die Tafel', () => {
    zeige({ art: 'tafel', tafel: {} as never });
    expect(screen.getByTestId('tafel')).toBeInTheDocument();
  });

  it('Zusatz (ohne Kennung) [UI] Vorbereitung des Spiels fehlt: Fehlerzustand mit „Erneut“', () => {
    const erneut = vi.fn();
    zeige({ art: 'vorbereitungFehlt', erneut });
    fireEvent.click(screen.getByTestId('arbeitsplatz-erneut'));
    expect(erneut).toHaveBeenCalled();
  });

  it('Zusatz (ohne Kennung) [UI] Spiel nicht leitbar: Hinweis ohne Tafel', () => {
    zeige({ art: 'nichtLeitbar', grund: 'skipped' });
    expect(screen.getByTestId('arbeitsplatz-nicht-leitbar')).toBeInTheDocument();
  });
});

describe('@AB-051 Wo das Turnier nur zu lesen ist, bietet der Arbeitsplatz keine Eintragstaste an [UI]', () => {
  it.each([
    ['Zeile 1', 'abgeschlossen', /Abgeschlossen/],
    ['Zeile 2', 'abgebrochen', /Abgebrochen/],
  ] as const)('@AB-051 %s [UI] %s: der Stand mit dem Hinweis steht da, es gibt keine Taste (keine Eintragstaste, keine Tor-Tasten), und die Taste „1“ ändert nichts', (_zeile, zustand, hinweis) => {
    zeige({ art: 'tafel', tafel: {} as never }, zustand);
    expect(screen.getByTestId('arbeitsplatz-geschlossen-hinweis').textContent).toMatch(hinweis);
    expect(screen.getByTestId('tafel')).toBeInTheDocument();
    // die Mitte trägt keine Eintragstaste; die Knöpfe der Seitenleisten und „Vollbild“ (PR-B) liegen außerhalb der Mitte
    expect(within(screen.getByTestId('arbeitsplatz-mitte')).queryAllByRole('button')).toHaveLength(0);
    fireEvent.keyDown(window, { key: '1' });
    expect(useCockpitShortcuts).not.toHaveBeenCalled();
    expect(screen.queryByTestId('ort')).toBeNull();
  });

  it('Zusatz (ohne Kennung) [UI] abgeschlossen ohne gespieltes Spiel: eigener Zustand', () => {
    zeige({ art: 'nichtGespielt' }, 'abgeschlossen');
    expect(screen.getByTestId('arbeitsplatz-nicht-gespielt')).toBeInTheDocument();
  });
});

describe('@AB-066 Der Arbeitsplatz zeigt das laufende Spiel, bietet aber keine Eintragstaste und keine Tastenkürzel an [UI]', () => {
  it('@AB-066 Zeile 1 [UI] ein fester Hinweis nennt die heutige Ansicht, die Taste führt dorthin (Feld bleibt)', () => {
    spielMock.feld = 2;
    zeige({ art: 'tafel', tafel: {} as never });
    expect(screen.getByTestId('arbeitsplatz-nur-ansehen-hinweis').textContent).toMatch(/heutigen Ansicht/);
    fireEvent.click(screen.getByTestId('arbeitsplatz-zur-heutigen-ansicht'));
    expect(screen.getByTestId('ort').textContent).toBe('/tournament/t1/live');
  });

  it('@AB-066 Zeile 2 [UI] außer dem Hinweis gibt es keine Taste, mit der sich Stand, Uhr oder Spielverlauf ändern lassen', () => {
    zeige({ art: 'tafel', tafel: {} as never });
    expect(within(screen.getByTestId('arbeitsplatz-mitte')).getAllByRole('button').map((b) => b.getAttribute('data-testid'))).toEqual(['arbeitsplatz-zur-heutigen-ansicht']);
  });

  it('@AB-066 Zeile 3 [UI] die Tastenkürzel „1“, V, S, Esc und die Leertaste wirken nicht: der Kürzel-Hook ist nicht eingehängt, die Adresse bleibt', () => {
    zeige({ art: 'tafel', tafel: {} as never });
    for (const key of ['1', 'v', 'V', 's', 'S', 'Escape', ' ']) { fireEvent.keyDown(window, { key }); }
    expect(useCockpitShortcuts).not.toHaveBeenCalled();
    expect(screen.queryByTestId('ort')).toBeNull();
    expect(spielMock.wechsleFeld).not.toHaveBeenCalled();
  });

  it('@AB-066 Zeile 3 [UI] Gegenprobe: mit dem echten Kürzel-Hook löst die Taste „1“ eine Aktion aus (die Prüfung oben wäre sonst blind)', () => {
    const aktion = vi.fn();
    function Probe(): null {
      useCockpitShortcuts({ aktiv: true, darf: () => true, aktionen: { uhr: aktion, torLinks: aktion, torRechts: aktion, foulLinks: aktion, foulRechts: aktion, rueckgaengig: aktion, uebersicht: aktion } });
      return null;
    }
    render(<Probe />);
    fireEvent.keyDown(window, { key: '1' });
    expect(useCockpitShortcuts).toHaveBeenCalled();
    expect(aktion).toHaveBeenCalled();
  });
});

describe('@AB-045 Eine Ansicht ohne Inhalt sagt, warum sie leer ist, und nennt den Weg weiter [UI]', () => {
  it('@AB-045 Zeile 1 [UI] das Cockpit von Feld 2, kein Spiel an: „Auf Feld 2 steht kein Spiel an“ mit der Taste zum Spielplan', () => {
    spielMock.feld = 2;
    zeige({ art: 'leer', hinweis: { art: 'keinSpielAnFeld' } });
    expect(screen.getByTestId('arbeitsplatz-leer-kein-spiel').textContent).toContain('Auf Feld 2 steht kein Spiel an');
    fireEvent.click(screen.getByTestId('arbeitsplatz-zum-spielplan'));
    expect(screen.getByTestId('ort').textContent).toBe('/tournament/t1/schedule');
  });

  it('@AB-045 Zeile 2 [UI] der Turniertag, das Turnier hat noch keinen Spielplan (Entwurf): „Noch kein Spielplan“ mit dem Weg zu „Vorbereiten“, kein leeres Cockpit', () => {
    zeige({ art: 'laedt' }, 'laeuft', false, false);
    expect(screen.getByTestId('arbeitsplatz-kein-spielplan').textContent).toContain('Noch kein Spielplan');
    expect(screen.queryByTestId('arbeitsplatz-laedt')).toBeNull();
    expect(screen.queryByTestId('tafel')).toBeNull();
    fireEvent.click(screen.getByTestId('arbeitsplatz-zu-vorbereiten'));
    expect(screen.getByTestId('ort').textContent).toBe('/tournament/t1/edit');
  });
});

describe('@AB-070 Feld fertig, auf einem anderen läuft noch ein Spiel: Satz und Taste [UI]', () => {
  it.each([
    ['Zeile 1', 2, 1, 24, 'Auf Feld 2 sind alle Spiele beendet. Auf Feld 1 läuft noch Spiel 24'],
    ['Zeile 2', 1, 2, 23, 'Auf Feld 1 sind alle Spiele beendet. Auf Feld 2 läuft noch Spiel 23'],
    ['Zeile 3', 3, 1, 18, 'Auf Feld 3 sind alle Spiele beendet. Auf Feld 1 läuft noch Spiel 18'],
  ] as const)('@AB-070 %s [UI] der ganze Satz steht da, die Taste „Zu Feld %i“ wechselt zum anderen Feld', (_zeile, feld, anderes, nummer, satz) => {
    spielMock.feld = feld;
    zeige({ art: 'leer', hinweis: { art: 'andereLaeuft', haupt: { feld: anderes, nummer }, weitere: [], mitTaste: true } });
    expect(screen.getByTestId('arbeitsplatz-leer-andere-laeuft').textContent).toContain(satz);
    expect(screen.getByTestId('arbeitsplatz-zu-feld').textContent).toBe(`Zu Feld ${String(anderes)}`);
    fireEvent.click(screen.getByTestId('arbeitsplatz-zu-feld'));
    expect(spielMock.wechsleFeld).toHaveBeenCalledWith(anderes);
  });
});

describe('@AB-072 Laufen auf mehreren anderen Feldern Spiele, stehen die übrigen kleiner darunter [UI]', () => {
  it.each([
    ['Zeile 1', 2, { feld: 1, nummer: 24 }, [{ feld: 3, nummer: 25 }], 'Feld 3: Spiel 25'],
    ['Zeile 2', 2, { feld: 3, nummer: 21 }, [{ feld: 1, nummer: 26 }], 'Feld 1: Spiel 26'],
    ['Zeile 3', 3, { feld: 2, nummer: 19 }, [{ feld: 1, nummer: 18 }, { feld: 4, nummer: 20 }], 'Feld 1: Spiel 18Feld 4: Spiel 20'],
  ] as const)('@AB-072 %s [UI] der Hauptsatz nennt das längste Spiel, die Taste führt dorthin, darunter „%s“ in dieser Reihenfolge', (_zeile, feld, haupt, weitere, darunter) => {
    spielMock.feld = feld;
    zeige({ art: 'leer', hinweis: { art: 'andereLaeuft', haupt, weitere, mitTaste: true } });
    const text = screen.getByTestId('arbeitsplatz-leer-andere-laeuft').textContent ?? '';
    expect(text).toContain(`Auf Feld ${String(feld)} sind alle Spiele beendet. Auf Feld ${String(haupt.feld)} läuft noch Spiel ${String(haupt.nummer)}`);
    expect(text).toContain(darunter);
    fireEvent.click(screen.getByTestId('arbeitsplatz-zu-feld'));
    expect(spielMock.wechsleFeld).toHaveBeenCalledWith(haupt.feld);
  });
});

describe('@AB-073 Ein Helfer, der nur seinem Feld zugeteilt ist, sieht nur den Satz, ohne Taste [UI]', () => {
  it('@AB-073 Zeile 1 [UI] Olli (Turnierleitung): der Hinweis und die Taste „Zu Feld 1“, die zum Arbeitsplatz von Feld 1 wechselt', () => {
    spielMock.feld = 2;
    zeige({ art: 'leer', hinweis: { art: 'andereLaeuft', haupt: { feld: 1, nummer: 24 }, weitere: [], mitTaste: true } });
    expect(screen.getByTestId('arbeitsplatz-leer-andere-laeuft').textContent).toContain('Auf Feld 2 sind alle Spiele beendet. Auf Feld 1 läuft noch Spiel 24');
    fireEvent.click(screen.getByTestId('arbeitsplatz-zu-feld'));
    expect(spielMock.wechsleFeld).toHaveBeenCalledWith(1);
  });

  it('@AB-073 Zeile 2 [UI] Tom (Helfer, nur Feld 2): genau der Satz „Auf Feld 1 läuft noch Spiel 24“, ohne erste Satzhälfte, ohne Taste, ohne weitere Felder', () => {
    spielMock.feld = 2;
    zeige({ art: 'leer', hinweis: { art: 'andereLaeuft', haupt: { feld: 1, nummer: 24 }, weitere: [{ feld: 3, nummer: 25 }], mitTaste: false } }, 'laeuft', true);
    const text = screen.getByTestId('arbeitsplatz-leer-andere-laeuft').textContent ?? '';
    expect(text).toBe('Auf Feld 1 läuft noch Spiel 24');
    expect(screen.queryByTestId('arbeitsplatz-zu-feld')).toBeNull();
    expect(within(screen.getByTestId('arbeitsplatz-mitte')).queryByRole('button')).toBeNull();
  });
});

describe('@AB-071 Läuft auf keinem anderen Feld ein Spiel, gilt der schon geregelte Hinweis [UI]', () => {
  it('@AB-071 Zeile 1 [UI] auf Feld 2 alle beendet, auf Feld 1 steht eins an, keins läuft: „Auf Feld 2 steht kein Spiel an“, nicht „läuft noch“', () => {
    spielMock.feld = 2;
    zeige({ art: 'leer', hinweis: { art: 'keinSpielAnFeld' } });
    const text = screen.getByTestId('arbeitsplatz-leer-kein-spiel').textContent ?? '';
    expect(text).toContain('Auf Feld 2 steht kein Spiel an');
    expect(text).not.toMatch(/läuft noch|alle Spiele beendet/);
  });

  it('@AB-071 Zeile 2 [UI] im ganzen Turnier steht kein Spiel mehr an: „Kein Spiel mehr“ mit der Taste zum Abschluss', () => {
    zeige({ art: 'leer', hinweis: { art: 'keinSpielMehr' } });
    expect(screen.getByTestId('arbeitsplatz-leer-kein-spiel-mehr').textContent).toContain('Kein Spiel mehr');
    fireEvent.click(screen.getByTestId('arbeitsplatz-zum-abschluss'));
    expect(screen.getByTestId('ort').textContent).toBe('/tournament/t1/admin');
  });
});
