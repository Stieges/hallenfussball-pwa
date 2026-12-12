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

type Abruf = 'laeuft' | 'ok' | 'fehler' | 'abgelaufen';
const lader = vi.hoisted((): { turnier: unknown; lade: boolean; fehler: string | null; abruf: Abruf; reload: ReturnType<typeof vi.fn>; nochmal: ReturnType<typeof vi.fn> } => ({ turnier: null, lade: false, fehler: null, abruf: 'ok', reload: vi.fn(), nochmal: vi.fn() }));
vi.mock('../../hooks/useTournamentManager', () => ({
  useTournamentManager: () => ({ tournament: lader.turnier, schedule: lader.turnier === null ? null : { allMatches: [] }, isLoading: lader.lade, loadingError: lader.fehler, serverAbruf: lader.abruf, reload: lader.reload, nochmalVersuchen: lader.nochmal }),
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
beforeEach(() => { vi.useFakeTimers(); lader.turnier = null; lader.lade = false; lader.fehler = null; lader.abruf = 'ok'; lader.reload.mockReset(); lader.nochmal.mockReset(); lader.nochmal.mockResolvedValue(undefined); });
afterEach(() => { vi.useRealTimers(); });

describe('@AB-062 Scheitert das Laden oder dauert es lange, sagt der Arbeitsplatz das und bietet einen Weg an [UI]', () => {
  it('@AB-062 Zeile 1 [UI] der Server antwortet nach 10 Sekunden noch nicht, das Gerät kennt das Turnier: die Ansicht mit dem Stand vom Gerät und dem Hinweis „Laden dauert länger“ (vorher keiner)', () => {
    lader.turnier = bekannt();
    lader.abruf = 'laeuft'; // das Turnier liegt auf dem Gerät: `isLoading` ist längst false, nur der Abruf beim Server läuft noch
    oeffne();
    expect(screen.getByTestId('ansicht')).toHaveAttribute('data-lade-hinweis', '');
    act(() => { vi.advanceTimersByTime(9_999); });
    expect(screen.getByTestId('ansicht')).toHaveAttribute('data-lade-hinweis', '');
    act(() => { vi.advanceTimersByTime(1); });
    expect(screen.getByTestId('ansicht')).toHaveAttribute('data-lade-hinweis', 'dauertLaenger');
  });

  it('@AB-062 Zeile 2 [UI] der Server antwortet mit einem Fehler, das Gerät kennt das Turnier: die Ansicht mit dem Stand vom Gerät und dem Hinweis „Der Server antwortet nicht“', () => {
    lader.turnier = bekannt();
    lader.abruf = 'fehler';
    oeffne();
    expect(screen.getByTestId('ansicht')).toHaveAttribute('data-lade-hinweis', 'serverAntwortetNicht');
  });

  it('@AB-062 Zeile 3 [UI] der Server antwortet mit einem Fehler, das Gerät kennt das Turnier nicht: „Das Turnier konnte nicht geladen werden“ mit „Nochmal versuchen“ und dem Weg zur Startseite, kein „nicht gefunden“', () => {
    lader.abruf = 'fehler';
    oeffne();
    expect(screen.getByTestId('arbeitsplatz-laden-fehlgeschlagen')).toHaveTextContent('Das Turnier konnte nicht geladen werden');
    expect(screen.queryByTestId('arbeitsplatz-kein-recht')).toBeNull();
    fireEvent.click(screen.getByTestId('arbeitsplatz-laden-nochmal'));
    expect(lader.nochmal).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId('arbeitsplatz-laden-start'));
    expect(screen.getByTestId('ort').textContent).toBe('/');
  });

  it('@AB-062 Zeile 4 [UI] der Server antwortet nach 10 Sekunden noch nicht, das Gerät kennt das Turnier nicht: die Platzhalter, nach 10 Sekunden mit dem Hinweis „Laden dauert länger“', () => {
    lader.lade = true;
    lader.abruf = 'laeuft';
    oeffne();
    expect(screen.getByTestId('arbeitsplatz-laedt-turnier')).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByTestId('arbeitsplatz-laedt-turnier')).not.toHaveTextContent('Laden dauert länger');
    act(() => { vi.advanceTimersByTime(10_000); });
    expect(screen.getByTestId('arbeitsplatz-laedt-turnier')).toHaveTextContent('Laden dauert länger');
    expect(screen.queryByTestId('arbeitsplatz-kein-recht')).toBeNull();
  });

  it('@AB-062 Zeile 5 [UI] der Abruf endet ohne Antwort, das Gerät kennt das Turnier nicht: „Das Turnier konnte nicht geladen werden“ mit „Nochmal versuchen“ und dem Weg zur Startseite', () => {
    lader.abruf = 'abgelaufen';
    oeffne();
    expect(screen.getByTestId('arbeitsplatz-laden-fehlgeschlagen')).toHaveTextContent('Das Turnier konnte nicht geladen werden');
    expect(screen.getByTestId('arbeitsplatz-laden-nochmal')).toBeInTheDocument();
    expect(screen.getByTestId('arbeitsplatz-laden-start')).toBeInTheDocument();
  });

  it('@AB-062 [UI] „nie der Hinweis, Olli habe kein Recht“: bei Fehler oder fehlender Antwort des Servers steht nie die Seite „kein Recht“; antwortet der Server und kennt das Turnier nicht, bleibt sie (Gegenbeispiel)', () => {
    lader.abruf = 'fehler';
    const erste = render(<MemoryRouter initialEntries={['/tournament/t1/turniertag']}><Routes><Route path="*" element={<ArbeitsplatzScreen tournamentId="t1" />} /></Routes></MemoryRouter>);
    expect(screen.queryByTestId('arbeitsplatz-kein-recht')).toBeNull();
    erste.unmount();
    lader.abruf = 'ok';
    render(<MemoryRouter initialEntries={['/tournament/t1/turniertag']}><Routes><Route path="*" element={<ArbeitsplatzScreen tournamentId="t1" />} /></Routes></MemoryRouter>);
    expect(screen.getByTestId('arbeitsplatz-kein-recht')).toBeInTheDocument();
    expect(screen.queryByTestId('arbeitsplatz-laden-fehlgeschlagen')).toBeNull();
  });

  it('@AB-062 [UI] „Nochmal versuchen“ meldet während des Versuchs „Versuche es …“ und reagiert nicht erneut (H-9)', async () => {
    lader.abruf = 'fehler';
    let fertig!: () => void;
    lader.nochmal.mockReturnValue(new Promise<void>((auf) => { fertig = auf; }));
    oeffne();
    fireEvent.click(screen.getByTestId('arbeitsplatz-laden-nochmal'));
    expect(screen.getByTestId('arbeitsplatz-laden-nochmal')).toHaveTextContent('Versuche es …');
    expect(screen.getByTestId('arbeitsplatz-laden-nochmal')).toHaveAttribute('aria-busy', 'true');
    fireEvent.click(screen.getByTestId('arbeitsplatz-laden-nochmal'));
    expect(lader.nochmal).toHaveBeenCalledTimes(1);
    await act(async () => { fertig(); await Promise.resolve(); });
    expect(screen.getByTestId('arbeitsplatz-laden-nochmal')).toHaveTextContent('Nochmal versuchen');
  });

  it('@AB-062 [UI] „kein Feld zeigt eine erfundene Zahl“: im Fehlerzustand steht weder „0 : 0“ noch „00:00“', () => {
    lader.abruf = 'fehler';
    oeffne();
    expect(document.body.textContent).not.toMatch(/0\s*:\s*0|00:00/);
  });

  it('Zusatz (ohne Kennung) [UI] zu @AB-062: ohne Fehler und ohne Verzögerung steht kein Hinweis da', () => {
    lader.turnier = bekannt();
    oeffne();
    expect(screen.getByTestId('ansicht')).toHaveAttribute('data-lade-hinweis', '');
  });

  it('Zusatz zu @AB-062 Zeile 2 [UI] ein Speicherfehler (`loadingError`) ist keine fehlende Antwort des Servers: antwortet der Server (ok), steht kein Hinweis „Der Server antwortet nicht“ (H-16)', () => {
    lader.turnier = bekannt();
    lader.abruf = 'ok';
    lader.fehler = 'Speichern fehlgeschlagen';
    oeffne();
    expect(screen.getByTestId('ansicht')).toHaveAttribute('data-lade-hinweis', '');
  });
});
