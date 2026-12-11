/**
 * Seite „Arbeitsplatz“, Laden dauert lange oder scheitert (Ebene „UI“), aus dem Gherkin von @AB-062
 * (docs/anforderungen/2026-12-03_arbeitsplatz-aufbau-und-wege.md). Lader, Zugang und Ansicht sind ersetzt; geprüft wird die Entscheidung der Seite.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import type { ReactElement } from 'react';
import { createMockTournament } from '../../test/factories';
import { initRealDeI18n } from '../../test/realDeI18n';
import { ArbeitsplatzScreen } from '../ArbeitsplatzScreen';

vi.unmock('i18next');
vi.unmock('react-i18next');

const lader = vi.hoisted((): { turnier: unknown; lade: boolean; fehler: string | null; reload: ReturnType<typeof vi.fn> } => ({ turnier: null, lade: false, fehler: null, reload: vi.fn() }));
vi.mock('../../hooks/useTournamentManager', () => ({
  useTournamentManager: () => ({ tournament: lader.turnier, schedule: lader.turnier === null ? null : { allMatches: [] }, isLoading: lader.lade, loadingError: lader.fehler, reload: lader.reload }),
}));
vi.mock('../../hooks/useAutoRecompletion', () => ({ useAutoRecompletion: vi.fn() }));
vi.mock('../../hooks/useOnlineStatus', () => ({ useOnlineStatus: () => ({ isOnline: true, wasOffline: false }) }));
vi.mock('../../features/arbeitsplatz/hooks/useArbeitsplatzZugang', () => ({ useArbeitsplatzZugang: () => ({ ergebnis: 'offen', turnierZustand: 'laeuft' }) }));
vi.mock('../../features/arbeitsplatz/ArbeitsplatzAnsicht', () => ({
  ArbeitsplatzAnsicht: ({ ladeHinweis }: { ladeHinweis?: string }) => <div data-testid="ansicht" data-lade-hinweis={ladeHinweis ?? ''} />,
}));

function Ort(): ReactElement { const l = useLocation(); return <div data-testid="ort">{l.pathname}</div>; }

function oeffne(): void {
  render(
    <MemoryRouter initialEntries={['/tournament/t1/turniertag']}>
      <Routes>
        <Route path="/tournament/t1/turniertag" element={<ArbeitsplatzScreen tournamentId="t1" />} />
        <Route path="*" element={<Ort />} />
      </Routes>
    </MemoryRouter>,
  );
}

const bekannt = (): unknown => createMockTournament({ id: 't1' });

beforeAll(async () => { await initRealDeI18n(); });
beforeEach(() => { vi.useFakeTimers(); lader.turnier = null; lader.lade = false; lader.fehler = null; lader.reload.mockReset(); });
afterEach(() => { vi.useRealTimers(); });

describe('@AB-062 Scheitert das Laden oder dauert es lange, sagt der Arbeitsplatz das und bietet einen Weg an [UI]', () => {
  it('@AB-062 Zeile 1 [UI] der Server antwortet nach 10 Sekunden noch nicht, das Gerät kennt das Turnier: die Ansicht mit dem Stand vom Gerät und dem Hinweis „Laden dauert länger“ (vorher keiner)', () => {
    lader.turnier = bekannt();
    lader.lade = true;
    oeffne();
    expect(screen.getByTestId('ansicht')).toHaveAttribute('data-lade-hinweis', '');
    act(() => { vi.advanceTimersByTime(9_999); });
    expect(screen.getByTestId('ansicht')).toHaveAttribute('data-lade-hinweis', '');
    act(() => { vi.advanceTimersByTime(1); });
    expect(screen.getByTestId('ansicht')).toHaveAttribute('data-lade-hinweis', 'dauertLaenger');
  });

  it('@AB-062 Zeile 2 [UI] der Server antwortet mit einem Fehler, das Gerät kennt das Turnier: die Ansicht mit dem Stand vom Gerät und dem Hinweis „Der Server antwortet nicht“', () => {
    lader.turnier = bekannt();
    lader.fehler = 'Fehler beim Laden des Turniers';
    oeffne();
    expect(screen.getByTestId('ansicht')).toHaveAttribute('data-lade-hinweis', 'serverAntwortetNicht');
  });

  it('@AB-062 Zeile 3 [UI] der Server antwortet mit einem Fehler, das Gerät kennt das Turnier nicht: „Das Turnier konnte nicht geladen werden“ mit „Nochmal versuchen“ und dem Weg zur Startseite, kein „nicht gefunden“', () => {
    lader.fehler = 'Fehler beim Laden des Turniers';
    oeffne();
    expect(screen.getByTestId('arbeitsplatz-laden-fehlgeschlagen')).toHaveTextContent('Das Turnier konnte nicht geladen werden');
    expect(screen.queryByTestId('arbeitsplatz-kein-recht')).toBeNull();
    fireEvent.click(screen.getByTestId('arbeitsplatz-laden-nochmal'));
    expect(lader.reload).toHaveBeenCalledWith({ fresh: true });
    fireEvent.click(screen.getByTestId('arbeitsplatz-laden-start'));
    expect(screen.getByTestId('ort').textContent).toBe('/');
  });

  it('@AB-062 [UI] „kein Feld zeigt eine erfundene Zahl“: im Fehlerzustand steht weder „0 : 0“ noch „00:00“', () => {
    lader.fehler = 'Fehler beim Laden des Turniers';
    oeffne();
    expect(document.body.textContent).not.toMatch(/0\s*:\s*0|00:00/);
  });

  it('Zusatz (ohne Kennung) [UI] zu @AB-062: ohne Fehler und ohne Verzögerung steht kein Hinweis da', () => {
    lader.turnier = bekannt();
    oeffne();
    expect(screen.getByTestId('ansicht')).toHaveAttribute('data-lade-hinweis', '');
  });
});
