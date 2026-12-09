/**
 * Fensterschranke der ersten Scheibe (Ebene „UI“): @AB-002 Zeilen 4 bis 7, @AB-064 (Ü-1), @AB-069.
 * Laptop-Aufbau nur ab Breite 1024; alles andere zeigt den Hinweis mit Knopf zur heutigen Ansicht (Feld bleibt).
 * Die Zeilen 768 × 540 und 844 × 390 verlangen den Laptop-Aufbau mit eingeklappten Leisten (PR-B) und stehen als `it.todo`.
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
vi.mock('../ArbeitsplatzLaptop', () => ({ ArbeitsplatzLaptop: () => <div data-testid="laptop-aufbau" /> }));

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

describe('@AB-002 / @AB-069 Aufbau nach Fenster [UI]', () => {
  it('@AB-002 Zeile 7 [UI] Laptop 1440 × 900: Laptop-Aufbau', () => {
    mitFenster(1440, 900);
    expect(screen.getByTestId('laptop-aufbau')).toBeInTheDocument();
  });

  it('@AB-002 Zeile 4 [UI] Tablet quer 1024 × 768: Laptop-Aufbau', () => {
    mitFenster(1024, 768);
    expect(screen.getByTestId('laptop-aufbau')).toBeInTheDocument();
  });

  it('@AB-069 Zeile 1 [UI] iPad Pro hoch 1024 × 1366: Laptop-Aufbau', () => {
    mitFenster(1024, 1366);
    expect(screen.getByTestId('laptop-aufbau')).toBeInTheDocument();
  });

  it('@AB-069 Zeile 2 [UI] Tablet hoch 768 × 1024: Hinweis statt Laptop-Aufbau (Handy-Aufbau folgt in Scheibe 3)', () => {
    mitFenster(768, 1024);
    expect(screen.queryByTestId('laptop-aufbau')).toBeNull();
    expect(screen.getByTestId('arbeitsplatz-hinweis-fenster')).toBeInTheDocument();
  });

  it.todo('@AB-002 Zeile 5 [UI] Tablet quer 768 × 540: Laptop-Aufbau mit eingeklappten Leisten (PR-B)');
  it.todo('@AB-002 Zeile 6 [UI] Handy quer 844 × 390: Laptop-Aufbau mit eingeklappten Leisten (PR-B)');
});

describe('@AB-064 Ü-1 Fenster ohne Aufbau [UI]', () => {
  it('@AB-064 Zeile 1 [UI] Handy hoch 390 × 844: Hinweis mit Knopf, der die heutige Ansicht desselben Felds öffnet', () => {
    mitFenster(390, 844);
    expect(screen.getByTestId('arbeitsplatz-hinweis-fenster')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('arbeitsplatz-hinweis-zur-heutigen-ansicht'));
    expect(screen.getByTestId('ort').textContent).toBe('/tournament/t1/live?f=2');
  });

  it('@AB-064 Zeile 2 [UI] Der Hinweis bietet keine Eintragstaste an', () => {
    mitFenster(390, 844);
    expect(screen.getAllByRole('button')).toHaveLength(1);
  });
});
