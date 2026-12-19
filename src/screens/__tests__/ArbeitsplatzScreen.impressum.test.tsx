/**
 * Seite „Arbeitsplatz“ mit dem echten Rahmen der App (Ebene „UI“), aus dem Gherkin von @AB-074
 * (docs/anforderungen/2026-12-03_arbeitsplatz-aufbau-und-wege.md): Zeile 3 (Laden, Fuß springt nicht) und Zeile 4 (im Cockpit keine Fußzeile).
 * Lader, Zugang, Spiel und Tafel sind ersetzt; Seite, Ansicht, Laptop-Aufbau, Rahmen und Fußzeile sind echt.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { createMockTournament } from '../../test/factories';
import { initRealDeI18n } from '../../test/realDeI18n';
import { CockpitFrameProvider } from '../../components/live-cockpit/frame/CockpitFrameContext';
import { AppFooter } from '../../components/layout/AppFooter';
import { ArbeitsplatzScreen } from '../ArbeitsplatzScreen';

vi.unmock('i18next');
vi.unmock('react-i18next');

const zustand = vi.hoisted((): { turnier: unknown; lade: boolean } => ({ turnier: null, lade: false }));
vi.mock('../../hooks/useTournamentManager', () => ({
  useTournamentManager: () => ({ tournament: zustand.turnier, schedule: zustand.turnier === null ? null : { allMatches: [] }, isLoading: zustand.lade, loadingError: null, serverAbruf: 'ok', reload: vi.fn(), nochmalVersuchen: vi.fn() }),
}));
vi.mock('../../hooks/useAutoRecompletion', () => ({ useAutoRecompletion: vi.fn() }));
vi.mock('../../hooks/useOnlineStatus', () => ({ useOnlineStatus: () => ({ isOnline: true, wasOffline: false }) }));
vi.mock('../../features/arbeitsplatz/hooks/useArbeitsplatzZugang', () => ({ useArbeitsplatzZugang: () => ({ ergebnis: 'offen', turnierZustand: 'laeuft' }) }));
vi.mock('../../features/arbeitsplatz/ArbeitsplatzVerbindung', () => ({ ArbeitsplatzVerbindung: () => <div /> }));
vi.mock('../../components/live-cockpit/areas/ScoreboardArea', () => ({ ScoreboardArea: () => <div data-testid="tafel" /> }));
vi.mock('../../features/arbeitsplatz/hooks/useArbeitsplatzSpiel', () => ({
  useArbeitsplatzSpiel: () => ({ feld: 1, anzahlFelder: 1, feldStaende: [], wechsleFeld: vi.fn(), ansicht: { art: 'tafel', tafel: {} } }),
}));

function oeffne(turnier: boolean, lade: boolean): ReturnType<typeof render> {
  zustand.turnier = turnier ? createMockTournament({ id: 't1', title: 'Hallencup Süd', matches: [{ id: 'm1' } as never] }) : null;
  zustand.lade = lade;
  return render(
    <CockpitFrameProvider>
      <MemoryRouter initialEntries={['/tournament/t1/turniertag?f=1']}>
        <Routes>
          <Route path="/tournament/t1/turniertag" element={<><ArbeitsplatzScreen tournamentId="t1" /><AppFooter /></>} />
        </Routes>
      </MemoryRouter>
    </CockpitFrameProvider>,
  );
}

beforeAll(async () => { await initRealDeI18n(); });
beforeEach(() => { zustand.turnier = null; zustand.lade = false; vi.mocked(window.localStorage.getItem).mockImplementation(() => null); });
afterEach(() => { vi.restoreAllMocks(); });

const paar = (): string[] => [screen.queryAllByTestId('arbeitsplatz-impressum-link').length, screen.queryAllByTestId('arbeitsplatz-datenschutz-link').length].map(String);

describe('@AB-074 Impressum und Datenschutz stehen beim Laden und danach am selben Ort, im Cockpit gibt es keine Fußzeile [UI]', () => {
  it('@AB-074 Zeile 3 [UI] solange der Arbeitsplatz lädt, stehen „Impressum“ und „Datenschutz“ in der linken Spalte des Aufbaus (nicht in der Fußzeile der App) und stehen nach dem Erscheinen weiter dort', () => {
    const { unmount } = oeffne(false, true);
    expect(screen.getByTestId('arbeitsplatz-laedt-turnier')).toBeInTheDocument();
    expect(paar()).toEqual(['1', '1']);
    expect(screen.queryByTestId('footer-impressum-link')).toBeNull();
    const ladeRahmen = screen.getByTestId('arbeitsplatz-rahmen');
    expect(within(ladeRahmen).getByTestId('arbeitsplatz-impressum-link')).toBeInTheDocument();
    unmount();
    oeffne(true, false);
    expect(screen.getByTestId('tafel')).toBeInTheDocument();
    expect(paar()).toEqual(['1', '1']);
    expect(screen.queryByTestId('footer-impressum-link')).toBeNull();
    expect(within(screen.getByTestId('arbeitsplatz-links')).getByTestId('arbeitsplatz-impressum-link')).toBeInTheDocument();
    cleanup();
    // das Gerät hat „links eingeklappt“ gemerkt: beim Laden gilt dieser Zustand, nicht der Start nach Fenstergröße (offen); danach derselbe
    vi.mocked(window.localStorage.getItem).mockImplementation((k) => (k === 'hallenfussball:arbeitsplatz:seitenleisten' ? '{"links":false,"rechts":false}' : null));
    oeffne(false, true);
    expect(screen.getByTestId('arbeitsplatz-fuss-spalte')).toHaveAttribute('data-offen', 'false');
    expect(screen.getByTestId('schmal-recht-impressum')).toBeInTheDocument();
    cleanup();
    oeffne(true, false);
    expect(screen.getByTestId('arbeitsplatz-links')).toHaveAttribute('data-offen', 'false');
    expect(screen.getByTestId('schmal-recht-impressum')).toBeInTheDocument();
  });

  it('@AB-074 Zeile 4 [UI] im Arbeitsplatz mit laufendem Spiel im Cockpit steht keine Fußzeile der App (kein „©“, keine zweiten Links); die Links der Seitenleiste bleiben', () => {
    oeffne(true, false);
    expect(screen.getByTestId('tafel')).toBeInTheDocument();
    expect(document.querySelector('footer')).toBeNull();
    expect(document.body.textContent).not.toContain('©');
    expect(paar()).toEqual(['1', '1']);
  });
});
