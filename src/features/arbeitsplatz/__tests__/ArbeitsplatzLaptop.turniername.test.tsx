/**
 * Arbeitsplatz Laptop, Turniername in der Seitenleiste (Ebene „UI“), aus dem Gherkin von @AB-001
 * (docs/anforderungen/2026-12-03_arbeitsplatz-aufbau-und-wege.md): „links steht die Seitenleiste mit dem Turniernamen und den drei Phasen“.
 * Befund C-ARBEITSPLATZ-TURNIERNAME-SEITENLEISTE (hf-dj7): Der Name steht in der Seitenleiste und bleibt in den Leer-Zuständen sichtbar.
 * Spiel-Hook und Tafel sind ersetzt; geprüft wird, was die Seite daraus macht.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { createMockTournament } from '../../../test/factories';
import { initRealDeI18n } from '../../../test/realDeI18n';
import type { GeneratedSchedule } from '../../../core/generators';
import { ArbeitsplatzLaptop } from '../ArbeitsplatzLaptop';

vi.unmock('i18next');
vi.unmock('react-i18next');
vi.mock('../../../components/live-cockpit/frame/cockpitFrame', () => ({ useAnnounceCockpitFrame: vi.fn() }));
vi.mock('../../../components/live-cockpit/areas/ScoreboardArea', () => ({ ScoreboardArea: () => <div data-testid="tafel" /> }));
vi.mock('../ArbeitsplatzVerbindung', () => ({ ArbeitsplatzVerbindung: () => <div data-testid="verbindung-stub" /> }));
const spielMock = vi.hoisted((): { ansicht: unknown } => ({ ansicht: { art: 'laedt' } }));
vi.mock('../hooks/useArbeitsplatzSpiel', () => ({
  useArbeitsplatzSpiel: () => ({ feld: 1, anzahlFelder: 1, feldStaende: [], wechsleFeld: vi.fn(), ansicht: spielMock.ansicht }),
}));

const spielplan = { allMatches: [] } as unknown as GeneratedSchedule;
const MITSPIELPLAN = createMockTournament({ id: 't1', title: 'Hallencup Süd', matches: [{ id: 'm1' } as never] });
const OHNEPLAN = createMockTournament({ id: 't1', title: 'Hallencup Süd', matches: [] });

function zeige(turnier: typeof MITSPIELPLAN, ansicht: unknown, zustand: 'laeuft' | 'abgeschlossen' = 'laeuft'): () => void {
  spielMock.ansicht = ansicht;
  const { unmount } = render(
    <MemoryRouter initialEntries={['/tournament/t1/turniertag']}>
      <ArbeitsplatzLaptop tournament={turnier} schedule={spielplan} turnierZustand={zustand} />
    </MemoryRouter>,
  );
  return unmount;
}

beforeAll(async () => { await initRealDeI18n(); });

describe('@AB-001 Am Laptop stehen links die Phasen, in der Mitte das Spiel und rechts die umschaltbare Spalte [UI]', () => {
  it('@AB-001 [UI] die Seitenleiste links trägt den Turniernamen „Hallencup Süd“ über den drei Phasen, auch bei „Noch kein Spielplan“, im Leer-Zustand und im abgeschlossenen Turnier', () => {
    const lagen: ReadonlyArray<[string, typeof MITSPIELPLAN, unknown, 'laeuft' | 'abgeschlossen']> = [
      ['Tafel', MITSPIELPLAN, { art: 'tafel', tafel: {} }, 'laeuft'],
      ['Noch kein Spielplan', OHNEPLAN, { art: 'laedt' }, 'laeuft'],
      ['Leer-Zustand', MITSPIELPLAN, { art: 'leer', hinweis: { art: 'keinSpielAnFeld' } }, 'laeuft'],
      ['abgeschlossen', MITSPIELPLAN, { art: 'nichtGespielt' }, 'abgeschlossen'],
    ];
    for (const [lage, turnier, ansicht, zustand] of lagen) {
      const raeumeAuf = zeige(turnier, ansicht, zustand);
      const links = screen.getByTestId('arbeitsplatz-links');
      const name = within(links).getByTestId('arbeitsplatz-turniername');
      expect(name, lage).toHaveTextContent('Hallencup Süd');
      // der Name steht über den Phasen
      expect(name.compareDocumentPosition(within(links).getByTestId('phasenleiste')) & Node.DOCUMENT_POSITION_FOLLOWING, lage).toBeTruthy();
      for (const phase of ['vorbereiten', 'turniertag', 'abschluss']) { expect(within(links).getByTestId(`phase-${phase}`), lage).toBeInTheDocument(); }
      raeumeAuf();
    }
  });
});
