/**
 * Seitenleisten einklappen und „Vollbild“ am Laptop-Aufbau (Ebene „UI“), aus dem Gherkin von @AB-010, @AB-011, @AB-012, @AB-031
 * (docs/anforderungen/2026-12-03_arbeitsplatz-aufbau-und-wege.md) und der Zugänglichkeit des Plans (4.5, 4.9): `aria-expanded`/`aria-controls`,
 * Fokus bleibt auf dem Knopf, kein `inert`, Tippflächen mindestens 44 Bildpunkte, Bedienung mit Enter und Leertaste.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import type { ReactElement } from 'react';
import { createMockTournament } from '../../../test/factories';
import { initRealDeI18n } from '../../../test/realDeI18n';
import type { GeneratedSchedule } from '../../../core/generators';
import type { SpielAnsicht } from '../hooks/useArbeitsplatzSpiel';
import { ArbeitsplatzLaptop } from '../ArbeitsplatzLaptop';
import { ArbeitsplatzAnsicht } from '../ArbeitsplatzAnsicht';

vi.unmock('i18next');
vi.unmock('react-i18next');
vi.mock('../../../components/live-cockpit/frame/cockpitFrame', () => ({ useAnnounceCockpitFrame: vi.fn() }));
vi.mock('../ArbeitsplatzVerbindung', () => ({ ArbeitsplatzVerbindung: () => <div data-testid="verbindung-stub" /> }));
vi.mock('../../../components/live-cockpit/areas/ScoreboardArea', () => ({ ScoreboardArea: () => <div data-testid="tafel" /> }));
const spielMock = vi.hoisted((): { ansicht: unknown } => ({ ansicht: { art: 'tafel', tafel: {} } }));
vi.mock('../hooks/useArbeitsplatzSpiel', () => ({
  useArbeitsplatzSpiel: () => ({ feld: 1, anzahlFelder: 2, feldStaende: [], wechsleFeld: vi.fn(), ansicht: spielMock.ansicht }),
}));

const turnier = createMockTournament({ id: 't1', matches: [{ id: 'm1' } as never] });
const spielplan = { allMatches: [] } as unknown as GeneratedSchedule;
const beideOffen = { links: true, rechts: true };
const beideZu = { links: false, rechts: false };

// Das DOM-Setup ersetzt `localStorage` durch Mocks ohne Speicher; hier bekommt das „Gerät“ einen echten Speicher.
let geraetespeicher = new Map<string, string>();

function Ort(): ReactElement { const l = useLocation(); return <div data-testid="ort">{l.pathname + l.search + l.hash}</div>; }

function Seite({ start }: { start: { links: boolean; rechts: boolean } }): ReactElement {
  return (
    <MemoryRouter initialEntries={['/tournament/t1/turniertag?f=1']}>
      <Routes>
        <Route path="/tournament/t1/turniertag" element={<><ArbeitsplatzLaptop tournament={turnier} schedule={spielplan} turnierZustand="laeuft" seitenleistenStart={start} /><Ort /></>} />
        <Route path="*" element={<Ort />} />
      </Routes>
    </MemoryRouter>
  );
}

function zeige(start = beideOffen): ReturnType<typeof render> {
  return render(<Seite start={start} />);
}

const links = (): HTMLElement => screen.getByTestId('arbeitsplatz-links');
const rechts = (): HTMLElement => screen.getByTestId('arbeitsplatz-rechts');
const linkeSymbole = (): string[] => within(screen.getByTestId('schmale-leiste')).getAllByRole('listitem').map((li) => li.textContent ?? '');

beforeAll(async () => { await initRealDeI18n(); });
beforeEach(() => {
  geraetespeicher = new Map<string, string>();
  vi.mocked(window.localStorage.getItem).mockImplementation((k) => geraetespeicher.get(k) ?? null);
  vi.mocked(window.localStorage.setItem).mockImplementation((k, v) => { geraetespeicher.set(k, v); });
  spielMock.ansicht = { art: 'tafel', tafel: {} };
});
afterEach(() => { vi.restoreAllMocks(); });

describe('@AB-010 Eine eingeklappte Seitenleiste bleibt als schmale Leiste mit Symbolen [UI]', () => {
  it('@AB-010 Schritt 2 [UI] die linke Seitenleiste eingeklappt: eine schmale Leiste mit je einem Symbol für die acht Bereiche, jedes mit einem Namen für Bildschirmleser', async () => {
    zeige();
    await userEvent.click(screen.getByTestId('arbeitsplatz-links-aufklapper'));
    expect(screen.queryByTestId('phasenleiste')).toBeNull();
    expect(linkeSymbole()).toEqual(['Vorbereiten', 'Spiel leiten', 'Spielplan bearbeiten', 'Helfer', 'Bildschirme', 'Hallenton einrichten', 'Leibchen', 'Abschluss']);
  });

  it('@AB-010 Schritt 2 [UI] ein Symbol führt wie in der offenen Leiste in die heutige Ansicht', async () => {
    zeige(beideZu);
    await userEvent.click(screen.getByTestId('schmal-punkt-bildschirme'));
    expect(screen.getByTestId('ort').textContent).toMatch(/^\/tournament\/t1\/(?!turniertag)/);
  });
});

describe('@AB-011 Eine Seitenleiste klappt nie von selbst auf [UI]', () => {
  it('@AB-011 Zeile 4 [UI] Spiel 11 abgepfiffen (die Mitte wechselt ihren Inhalt): die rechte Spalte bleibt eingeklappt', () => {
    const { rerender } = zeige({ links: true, rechts: false });
    expect(rechts()).toHaveAttribute('data-offen', 'false');
    spielMock.ansicht = { art: 'nichtGespielt' } satisfies SpielAnsicht;
    rerender(<Seite start={{ links: true, rechts: false }} />);
    expect(rechts()).toHaveAttribute('data-offen', 'false');
    expect(screen.queryByTestId('arbeitsplatz-rechts-folgt')).toBeNull();
  });

  it('@AB-011 [UI] ändert sich der Start nach Fenstergröße (zu → offen), bleibt eine vom Gerät gemerkte Spalte, wie Olli sie gelassen hat', async () => {
    const { rerender } = zeige(beideZu);
    await userEvent.click(screen.getByTestId('arbeitsplatz-links-aufklapper'));
    rerender(<Seite start={beideOffen} />);
    expect(links()).toHaveAttribute('data-offen', 'true');
    expect(rechts()).toHaveAttribute('data-offen', 'false');
  });
});

describe('@AB-012 „Vollbild“ klappt beide Seitenleisten weg und wieder auf [UI]', () => {
  it('@AB-012 Schritt 1 [UI] „Vollbild“ tippen: beide Seitenleisten sind eingeklappt, der Knopf ist gedrückt', async () => {
    zeige();
    await userEvent.click(screen.getByTestId('arbeitsplatz-vollbild'));
    expect(links()).toHaveAttribute('data-offen', 'false');
    expect(rechts()).toHaveAttribute('data-offen', 'false');
    expect(screen.getByTestId('arbeitsplatz-vollbild')).toHaveAttribute('aria-pressed', 'true');
  });

  it('@AB-012 Schritt 2 [UI] Seite neu laden: beide bleiben eingeklappt', async () => {
    const erste = zeige();
    await userEvent.click(screen.getByTestId('arbeitsplatz-vollbild'));
    erste.unmount();
    zeige();
    expect(links()).toHaveAttribute('data-offen', 'false');
    expect(rechts()).toHaveAttribute('data-offen', 'false');
  });

  it('@AB-012 Schritt 3 [UI] ein anderes Gerät (eigener Speicher) bleibt unberührt: beide Seitenleisten offen', async () => {
    const erste = zeige();
    await userEvent.click(screen.getByTestId('arbeitsplatz-vollbild'));
    erste.unmount();
    geraetespeicher = new Map<string, string>();
    zeige();
    expect(links()).toHaveAttribute('data-offen', 'true');
    expect(rechts()).toHaveAttribute('data-offen', 'true');
  });

  it('@AB-012 Schritt 4 [UI] ein zweiter Tipp auf „Vollbild“ klappt beide wieder auf', async () => {
    zeige();
    await userEvent.click(screen.getByTestId('arbeitsplatz-vollbild'));
    await userEvent.click(screen.getByTestId('arbeitsplatz-vollbild'));
    expect(links()).toHaveAttribute('data-offen', 'true');
    expect(rechts()).toHaveAttribute('data-offen', 'true');
    expect(screen.getByTestId('arbeitsplatz-vollbild')).toHaveAttribute('aria-pressed', 'false');
  });
});

describe('@AB-013 Eine aufgeklappte Seitenleiste bleibt offen, bis Olli sie einklappt [UI]', () => {
  it('@AB-013 Schritt 5 [UI] klappt Olli eine Seitenleiste auf, bleibt sie offen (auch nach dem Neuladen), bis er sie wieder einklappt', async () => {
    const erste = zeige(beideZu);
    await userEvent.click(screen.getByTestId('arbeitsplatz-links-aufklapper'));
    expect(links()).toHaveAttribute('data-offen', 'true');
    erste.unmount();
    zeige(beideZu);
    expect(links()).toHaveAttribute('data-offen', 'true');
    expect(rechts()).toHaveAttribute('data-offen', 'false');
    await userEvent.click(screen.getByTestId('arbeitsplatz-links-aufklapper'));
    expect(links()).toHaveAttribute('data-offen', 'false');
  });
});

function setzeFenster(breite: number, hoehe: number): void {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: breite });
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: hoehe });
  act(() => { window.dispatchEvent(new Event('resize')); });
}

describe('@AB-013 Der Start der Seitenleisten bleibt stehen, bis Olli tippt [UI]', () => {
  it.each([
    ['Zeile 1', '1440 × 900, dann 1024 × 500', 'true', [1440, 900], [1024, 500]],
    ['Zeile 2', '1024 × 768, dann 1024 × 400', 'true', [1024, 768], [1024, 400]],
    ['Zeile 3', '768 × 540 quer, dann 1440 × 900', 'false', [768, 540], [1440, 900]],
    ['Zeile 4', '1200 × 560, dann 1440 × 900', 'false', [1200, 560], [1440, 900]],
  ] as const)('@AB-013 %s Schritt 3 [UI] %s ohne Tipp: beide Seitenleisten bleiben, wie sie gestartet sind (offen = %s)', (_zeile, _fenster, offen, start, danach) => {
    setzeFenster(start[0], start[1]);
    render(
      <MemoryRouter initialEntries={['/tournament/t1/turniertag?f=1']}>
        <ArbeitsplatzAnsicht tournament={turnier} schedule={spielplan} turnierZustand="laeuft" />
      </MemoryRouter>,
    );
    expect(links()).toHaveAttribute('data-offen', offen);
    setzeFenster(danach[0], danach[1]);
    expect(links()).toHaveAttribute('data-offen', offen);
    expect(rechts()).toHaveAttribute('data-offen', offen);
  });
});

describe('@AB-013 Der Start gilt ab dem ersten Laptop-Aufbau, der Hinweis setzt ihn nicht neu [UI]', () => {
  it.each([
    ['Zeile 1', '1440 × 900, dann Hinweis, dann 1200 × 560', 'true', [1440, 900], [1200, 560]],
    ['Zeile 2', '1024 × 768, dann Hinweis, dann 1024 × 500', 'true', [1024, 768], [1024, 500]],
    ['Zeile 3', '768 × 540 quer, dann Hinweis (540 × 768), dann 1440 × 900', 'false', [768, 540], [1440, 900]],
    ['Zeile 4', '1200 × 560, dann Hinweis, dann 1440 × 900', 'false', [1200, 560], [1440, 900]],
  ] as const)('@AB-013 %s Schritt 4 [UI] %s ohne Tipp: beide Seitenleisten stehen wieder, wie sie gestartet sind (offen = %s)', (_zeile, _fenster, offen, start, danach) => {
    setzeFenster(start[0], start[1]);
    render(
      <MemoryRouter initialEntries={['/tournament/t1/turniertag?f=1']}>
        <ArbeitsplatzAnsicht tournament={turnier} schedule={spielplan} turnierZustand="laeuft" />
      </MemoryRouter>,
    );
    expect(links()).toHaveAttribute('data-offen', offen);
    setzeFenster(540, 768);
    expect(screen.getByTestId('arbeitsplatz-hinweis-fenster')).toBeInTheDocument();
    setzeFenster(danach[0], danach[1]);
    expect(links()).toHaveAttribute('data-offen', offen);
    expect(rechts()).toHaveAttribute('data-offen', offen);
  });

  it('Festlegung ohne Kennung zu @AB-013 (Kommentar: Start ab dem ersten Laptop-Aufbau) [UI] zuerst 540 × 768 (Hinweis), dann 1440 × 900: beide Seitenleisten offen', () => {
    setzeFenster(540, 768);
    render(
      <MemoryRouter initialEntries={['/tournament/t1/turniertag?f=1']}>
        <ArbeitsplatzAnsicht tournament={turnier} schedule={spielplan} turnierZustand="laeuft" />
      </MemoryRouter>,
    );
    expect(screen.getByTestId('arbeitsplatz-hinweis-fenster')).toBeInTheDocument();
    setzeFenster(1440, 900);
    expect(links()).toHaveAttribute('data-offen', 'true');
    expect(rechts()).toHaveAttribute('data-offen', 'true');
  });
});

describe('@AB-031 Eingeklappte Seitenleisten stehen nicht in der Adresse [UI]', () => {
  it('@AB-031 Schritt 2 [UI] die rechte Spalte einklappen und „Vollbild“ ändern die Adresse nicht', async () => {
    zeige();
    const vorher = screen.getByTestId('ort').textContent;
    await userEvent.click(screen.getByTestId('arbeitsplatz-rechts-aufklapper'));
    await userEvent.click(screen.getByTestId('arbeitsplatz-vollbild'));
    expect(screen.getByTestId('ort').textContent).toBe(vorher);
    expect(vorher).toBe('/tournament/t1/turniertag?f=1');
  });
});

describe('Zugänglichkeit der Seitenleisten (Plan 4.5 und 4.9) [UI]', () => {
  it('Zusatz (ohne Kennung) [UI] der Aufklapper trägt aria-expanded und aria-controls auf eine vorhandene Leiste', async () => {
    zeige();
    const knopf = screen.getByTestId('arbeitsplatz-links-aufklapper');
    expect(knopf).toHaveAttribute('aria-expanded', 'true');
    expect(document.getElementById(knopf.getAttribute('aria-controls') ?? '')).toBe(links());
    await userEvent.click(knopf);
    expect(knopf).toHaveAttribute('aria-expanded', 'false');
    expect(document.getElementById(knopf.getAttribute('aria-controls') ?? '')).toBe(links());
  });

  it('Zusatz (ohne Kennung) [UI] nach dem Einklappen ist kein Element der offenen Leiste per Tab erreichbar, der Fokus bleibt auf dem Knopf, kein inert', async () => {
    zeige();
    const knopf = screen.getByTestId('arbeitsplatz-links-aufklapper');
    knopf.focus();
    await userEvent.keyboard('{Enter}');
    expect(links()).toHaveAttribute('data-offen', 'false');
    expect(document.activeElement).toBe(knopf);
    expect(screen.queryByTestId('phasenleiste')).toBeNull();
    expect(links()).not.toHaveAttribute('inert');
    expect(rechts()).not.toHaveAttribute('inert');
    expect(document.querySelector('[inert]')).toBeNull();
  });

  it('Zusatz (ohne Kennung) [UI] die Leertaste klappt die rechte Spalte ein, der Fokus bleibt auf dem Knopf', async () => {
    zeige();
    const knopf = screen.getByTestId('arbeitsplatz-rechts-aufklapper');
    knopf.focus();
    await userEvent.keyboard(' ');
    expect(rechts()).toHaveAttribute('data-offen', 'false');
    expect(document.activeElement).toBe(knopf);
  });

  it('Zusatz (ohne Kennung) [UI] Tippflächen mindestens 44 Bildpunkte: Aufklapper, Vollbild-Knopf und Symbole der schmalen Leiste', () => {
    zeige(beideZu);
    for (const id of ['arbeitsplatz-links-aufklapper', 'arbeitsplatz-rechts-aufklapper', 'schmal-punkt-helfer', 'schmal-punkt-abschluss']) {
      expect(screen.getByTestId(id).className).toContain('min-h-(--touch-target-minimum)');
      expect(screen.getByTestId(id).className).toContain('min-w-(--touch-target-minimum)');
    }
  });

  it('Zusatz (ohne Kennung) [UI] ohne Gedächtnis gilt der Start nach Fenstergröße (beide zu)', () => {
    zeige(beideZu);
    expect(links()).toHaveAttribute('data-offen', 'false');
    expect(rechts()).toHaveAttribute('data-offen', 'false');
  });
});
