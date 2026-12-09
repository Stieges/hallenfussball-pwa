/**
 * Seite „Arbeitsplatz“ (Ebene „UI“): Zugang vor Inhalt – @AB-061 (kein Recht ohne Turniernamen), @AB-067 (Ü-4: Helfer auf die heutige Ansicht, Leitung nach Abschluss lesend),
 * @AB-068 (nichts verlinkt hierher). Lader, Zugang und Ansicht sind ersetzt; geprüft wird die Entscheidung der Seite.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import type { ReactElement } from 'react';
import { createMockTournament } from '../../test/factories';
import { initRealDeI18n } from '../../test/realDeI18n';
import type { ZugangErgebnis } from '../../features/arbeitsplatz/model/zugang';
import { ArbeitsplatzScreen } from '../ArbeitsplatzScreen';

vi.unmock('i18next');
vi.unmock('react-i18next');

const zustand = vi.hoisted((): { ergebnis: string; turnier: unknown; lade: boolean } => ({ ergebnis: 'offen', turnier: null, lade: false }));
vi.mock('../../hooks/useTournamentManager', () => ({
  useTournamentManager: () => ({ tournament: zustand.turnier, schedule: zustand.turnier === null ? null : { allMatches: [] }, isLoading: zustand.lade, reload: vi.fn() }),
}));
vi.mock('../../hooks/useAutoRecompletion', () => ({ useAutoRecompletion: vi.fn() }));
vi.mock('../../features/arbeitsplatz/hooks/useArbeitsplatzZugang', () => ({
  useArbeitsplatzZugang: () => ({ ergebnis: zustand.ergebnis, turnierZustand: 'laeuft' }),
}));
vi.mock('../../features/arbeitsplatz/ArbeitsplatzAnsicht', () => ({ ArbeitsplatzAnsicht: () => <div data-testid="ansicht" /> }));

function Ort(): ReactElement { const l = useLocation(); return <div data-testid="ort">{l.pathname + l.search}</div>; }

function oeffne(ergebnis: ZugangErgebnis, turnier: boolean = true, lade = false): void {
  zustand.ergebnis = ergebnis;
  zustand.turnier = turnier ? createMockTournament({ id: 't1', title: 'Geheimcup' }) : null;
  zustand.lade = lade;
  render(
    <MemoryRouter initialEntries={['/tournament/t1/turniertag?f=2']}>
      <Routes>
        <Route path="/tournament/t1/turniertag" element={<ArbeitsplatzScreen tournamentId="t1" />} />
        <Route path="*" element={<Ort />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeAll(async () => { await initRealDeI18n(); });
beforeEach(() => { zustand.turnier = null; });

describe('@AB-067 Ü-4 Zugang entscheidet vor dem Inhalt [UI]', () => {
  it('@AB-067 Zeile 1 [UI] Leitung, Turnier läuft: die Ansicht erscheint', () => {
    oeffne('offen');
    expect(screen.getByTestId('ansicht')).toBeInTheDocument();
  });

  it('@AB-067 Zeile 2 [UI] Leitung, Turnier abgeschlossen: die Ansicht erscheint (lesend)', () => {
    oeffne('lesen');
    expect(screen.getByTestId('ansicht')).toBeInTheDocument();
  });

  it('@AB-067 Zeile 6 [UI] Helfer, Turnier läuft: die heutige Ansicht desselben Felds öffnet statt dieser Seite', () => {
    oeffne('heutige');
    expect(screen.getByTestId('ort').textContent).toBe('/tournament/t1/live?f=2');
  });

  it('@AB-067 Zeile 7 [UI] Rolle lädt noch: Ladezustand, nie „kein Recht“', () => {
    oeffne('laedt');
    expect(screen.getByTestId('arbeitsplatz-laedt-turnier')).toBeInTheDocument();
    expect(screen.queryByTestId('arbeitsplatz-kein-recht')).toBeNull();
  });
});

describe('@AB-061 Kein Recht zeigt den Namen des Turniers nicht [UI]', () => {
  it('@AB-061 Zeile 1 [UI] kein Recht: Seite „nicht gefunden“ ohne Turniernamen', () => {
    oeffne('keinRecht');
    expect(screen.getByTestId('arbeitsplatz-kein-recht')).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('Geheimcup');
  });

  it('@AB-061 Zeile 2 [UI] Turnier fehlt nach dem Laden: dieselbe Seite', () => {
    oeffne('offen', false);
    expect(screen.getByTestId('arbeitsplatz-kein-recht')).toBeInTheDocument();
  });

  it('@AB-061 Zeile 3 [UI] Turnier lädt noch: Ladezustand', () => {
    oeffne('offen', false, true);
    expect(screen.getByTestId('arbeitsplatz-laedt-turnier')).toBeInTheDocument();
  });
});
