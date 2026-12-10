/**
 * Weiche der ersten Scheibe (Ebene „UI“): @AB-002 Zeilen 4 bis 7, @AB-064 (Ü-1), @AB-069.
 * Laptop-Aufbau ab Breite 1024 und quer ab 768; alles andere zeigt den Hinweis mit Knopf zur heutigen Ansicht (Feld bleibt).
 * Die Zeilen 768 × 540 und 844 × 390 zeigen den Laptop-Aufbau mit eingeklappten Seitenleisten (PR-B; die Schranke „Breite ≥ 1024“ aus PR-A entfällt).
 */
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import type { ReactElement } from 'react';
import { createMockTournament } from '../../../test/factories';
import { initRealDeI18n } from '../../../test/realDeI18n';
import type { GeneratedSchedule } from '../../../core/generators';
import { ArbeitsplatzAnsicht } from '../ArbeitsplatzAnsicht';

vi.unmock('i18next');
vi.unmock('react-i18next');
vi.mock('../ArbeitsplatzLaptop', () => ({
  ArbeitsplatzLaptop: ({ seitenleistenStart }: { seitenleistenStart?: { links: boolean; rechts: boolean } }) => (
    <div data-testid="laptop-aufbau" data-links={String(seitenleistenStart?.links)} data-rechts={String(seitenleistenStart?.rechts)} />
  ),
}));

function Ort(): ReactElement { const l = useLocation(); return <div data-testid="ort">{l.pathname + l.search}</div>; }

function mitFenster(breite: number, hoehe: number): void {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: breite });
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: hoehe });
  render(
    <MemoryRouter initialEntries={['/tournament/t1/turniertag?f=2']}>
      <Routes>
        <Route path="/tournament/t1/turniertag" element={<ArbeitsplatzAnsicht tournament={createMockTournament({ id: 't1' })} schedule={{ allMatches: [] } as unknown as GeneratedSchedule} turnierZustand="laeuft" />} />
        <Route path="*" element={<Ort />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeAll(async () => { await initRealDeI18n(); });
afterEach(() => { act(() => { window.dispatchEvent(new Event('resize')); }); });

describe('@AB-002 Der Aufbau folgt Breite und Drehung des Geräts [UI]', () => {
  it('@AB-002 Zeile 4 [UI] Tablet quer 1024 × 768: Laptop-Aufbau', () => {
    mitFenster(1024, 768);
    expect(screen.getByTestId('laptop-aufbau')).toBeInTheDocument();
  });

  it('@AB-002 Zeile 7 [UI] Laptop 1440 × 900: Laptop-Aufbau', () => {
    mitFenster(1440, 900);
    expect(screen.getByTestId('laptop-aufbau')).toBeInTheDocument();
  });

  it('@AB-002 Zeile 5 [UI] Tablet quer 768 × 540: Laptop-Aufbau, beide Seitenleisten zunächst eingeklappt', () => {
    mitFenster(768, 540);
    expect(screen.getByTestId('laptop-aufbau')).toHaveAttribute('data-links', 'false');
    expect(screen.getByTestId('laptop-aufbau')).toHaveAttribute('data-rechts', 'false');
  });

  it('@AB-002 Zeile 6 [UI] Handy quer 844 × 390: Laptop-Aufbau, beide Seitenleisten zunächst eingeklappt', () => {
    mitFenster(844, 390);
    expect(screen.getByTestId('laptop-aufbau')).toHaveAttribute('data-links', 'false');
    expect(screen.getByTestId('laptop-aufbau')).toHaveAttribute('data-rechts', 'false');
  });
});

describe('@AB-069 Ab 1024 Breite gilt der Laptop-Aufbau, auch hochkant [UI]', () => {
  it.each([
    ['Zeile 1', 'iPad Pro hoch 1024 × 1366', 1024, 1366],
    ['Zeile 2', 'Fenster hoch 1100 × 1200', 1100, 1200],
    ['Zeile 3', 'Bildschirm hochkant 1080 × 1920', 1080, 1920],
    ['Zeile 7', 'Fenster hoch 1024 × 1400 (Grenze: genau 1024)', 1024, 1400],
    ['Zeile 8', 'Tablet quer 1024 × 768', 1024, 768],
  ] as const)('@AB-069 %s [UI] %s: Laptop-Aufbau', (_zeile, _geraet, breite, hoehe) => {
    mitFenster(breite, hoehe);
    expect(screen.getByTestId('laptop-aufbau')).toBeInTheDocument();
  });

  // Der Handy-Aufbau gehört zu Scheibe 3; bis dahin steht der Hinweis (Ü-1, @AB-064) und zählt nicht als Erfüllung
  it.fails.each([
    ['Zeile 4', 'Tablet hoch 820 × 1180', 820, 1180],
    ['Zeile 5', 'Tablet hoch 768 × 1024', 768, 1024],
    ['Zeile 6', 'Fenster hoch 1023 × 1400 (Grenze: 1 Bildpunkt unter 1024)', 1023, 1400],
    ['Zeile 10', 'Handy hoch 390 × 844', 390, 844],
  ] as const)('@AB-069 %s [UI] %s: Handy-Aufbau (it.fails bis Scheibe 3, C-ARBEITSPLATZ-HANDY-AUFBAU-FEHLT)', (_zeile, _geraet, breite, hoehe) => {
    mitFenster(breite, hoehe);
    expect(screen.getByTestId('handy-aufbau')).toBeInTheDocument();
  });

  it('@AB-069 Zeile 9 [UI] Tablet quer 768 × 540: Laptop-Aufbau, beide Seitenleisten zunächst eingeklappt (@AB-002)', () => {
    mitFenster(768, 540);
    expect(screen.getByTestId('laptop-aufbau')).toHaveAttribute('data-links', 'false');
    expect(screen.getByTestId('laptop-aufbau')).toHaveAttribute('data-rechts', 'false');
  });
});

describe('@AB-064 Ü-1: Fenster ohne Aufbau zeigen einen Hinweis mit Knopf zur heutigen Ansicht desselben Felds [UI]', () => {
  it.each([
    ['Handy hoch 390 × 844', 390, 844],
    ['Tablet hoch 768 × 1024', 768, 1024],
  ] as const)('@AB-064 [UI] %s: der Hinweis „Diese Ansicht gibt es für dieses Fenster noch nicht“ mit Knopf, der die heutige Ansicht desselben Felds öffnet; keine Eintragstaste', (_geraet, breite, hoehe) => {
    mitFenster(breite, hoehe);
    expect(screen.getByTestId('arbeitsplatz-hinweis-fenster').textContent).toContain('Diese Ansicht gibt es für dieses Fenster noch nicht');
    expect(screen.queryByTestId('laptop-aufbau')).toBeNull();
    expect(screen.getAllByRole('button')).toHaveLength(1);
    fireEvent.click(screen.getByTestId('arbeitsplatz-hinweis-zur-heutigen-ansicht'));
    expect(screen.getByTestId('ort').textContent).toBe('/tournament/t1/live?f=2');
  });
});

describe('@AB-013 Bei wenig Platz starten beide Seitenleisten eingeklappt, bei viel Platz offen [UI]', () => {
  it.each([
    ['Zeile 1', '1440 × 900', 1440, 900, 'true'],
    ['Zeile 2', '1024 × 768', 1024, 768, 'true'],
    ['Zeile 3', '768 × 540 quer', 768, 540, 'false'],
    ['Zeile 4', '1200 × 560 (niedriger als 600)', 1200, 560, 'false'],
  ] as const)('@AB-013 %s [UI] %s: die Seitenleisten starten mit offen = %s', (_zeile, _fenster, breite, hoehe, offen) => {
    mitFenster(breite, hoehe);
    expect(screen.getByTestId('laptop-aufbau')).toHaveAttribute('data-links', offen);
    expect(screen.getByTestId('laptop-aufbau')).toHaveAttribute('data-rechts', offen);
  });
});
