/**
 * Impressum und Datenschutz in der Seitenleiste des Arbeitsplatzes (Ebene „UI“), aus dem Gherkin von @AB-074
 * (docs/anforderungen/2026-12-03_arbeitsplatz-aufbau-und-wege.md): Zeile 1 offen, Zeile 2 eingeklappt. Zeilen 3 und 4 stehen in
 * `src/screens/__tests__/ArbeitsplatzScreen.impressum.test.tsx` (Seite mit echtem Rahmen der App).
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import type { ReactElement } from 'react';
import { createMockTournament } from '../../../test/factories';
import { initRealDeI18n } from '../../../test/realDeI18n';
import type { GeneratedSchedule } from '../../../core/generators';
import { ArbeitsplatzLaptop } from '../ArbeitsplatzLaptop';

vi.unmock('i18next');
vi.unmock('react-i18next');
vi.mock('../ArbeitsplatzVerbindung', () => ({ ArbeitsplatzVerbindung: () => <div data-testid="verbindung-stub" /> }));
vi.mock('../../../components/live-cockpit/areas/ScoreboardArea', () => ({ ScoreboardArea: () => <div data-testid="tafel" /> }));
vi.mock('../hooks/useArbeitsplatzSpiel', () => ({
  useArbeitsplatzSpiel: () => ({ feld: 1, anzahlFelder: 2, feldStaende: [], wechsleFeld: vi.fn(), ansicht: { art: 'tafel', tafel: {} } }),
}));

const turnier = createMockTournament({ id: 't1', matches: [{ id: 'm1' } as never] });
const spielplan = { allMatches: [] } as unknown as GeneratedSchedule;

function Ort(): ReactElement { const l = useLocation(); return <div data-testid="ort">{l.pathname}</div>; }

function zeige(start: { links: boolean; rechts: boolean }): void {
  render(
    <MemoryRouter initialEntries={['/tournament/t1/turniertag?f=1']}>
      <Routes>
        <Route path="/tournament/t1/turniertag" element={<ArbeitsplatzLaptop tournament={turnier} schedule={spielplan} turnierZustand="laeuft" seitenleistenStart={start} />} />
        <Route path="*" element={<Ort />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeAll(async () => { await initRealDeI18n(); });
beforeEach(() => { vi.mocked(window.localStorage.getItem).mockImplementation(() => null); });
afterEach(() => { vi.restoreAllMocks(); });

describe('@AB-074 Impressum und Datenschutz sind im Arbeitsplatz erreichbar [UI]', () => {
  it('@AB-074 Zeile 1 [UI] unten in der linken Seitenleiste stehen „Impressum“ und „Datenschutz“, jeder öffnet seinen Text mit einem Klick, ohne Anmeldung', async () => {
    zeige({ links: true, rechts: true });
    const leiste = screen.getByTestId('arbeitsplatz-links');
    const impressum = within(leiste).getByTestId('arbeitsplatz-impressum-link');
    const datenschutz = within(leiste).getByTestId('arbeitsplatz-datenschutz-link');
    expect(impressum).toHaveTextContent('Impressum');
    expect(datenschutz).toHaveTextContent('Datenschutz');
    // unten: nach der Phasenleiste und dem Turniernamen
    expect(within(leiste).getByTestId('phasenleiste').compareDocumentPosition(impressum) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await userEvent.click(impressum);
    expect(screen.getByTestId('ort')).toHaveTextContent('/impressum');
  });

  it('@AB-074 Zeile 1 [UI] „Datenschutz“ öffnet mit einem Klick die Datenschutzerklärung', async () => {
    zeige({ links: true, rechts: true });
    await userEvent.click(screen.getByTestId('arbeitsplatz-datenschutz-link'));
    expect(screen.getByTestId('ort')).toHaveTextContent('/datenschutz');
  });

  it('@AB-074 Zeile 2 [UI] ist die Seitenleiste eingeklappt, bleiben beide unten in der schmalen Leiste mit einem Klick erreichbar (Name für Bildschirmleser, Tippfläche ≥ 44 px)', async () => {
    zeige({ links: false, rechts: false });
    const leiste = screen.getByTestId('arbeitsplatz-links');
    expect(leiste).toHaveAttribute('data-offen', 'false');
    const impressum = within(leiste).getByTestId('schmal-recht-impressum');
    const datenschutz = within(leiste).getByTestId('schmal-recht-datenschutz');
    expect(impressum).toHaveAccessibleName('Impressum');
    expect(datenschutz).toHaveAccessibleName('Datenschutz');
    expect(impressum.className).toContain('min-h-(--touch-target-minimum)');
    await userEvent.click(datenschutz);
    expect(screen.getByTestId('ort')).toHaveTextContent('/datenschutz');
  });
});
