/**
 * Einhängestelle Cockpit-Kopf (B2b hf-xos.14, @FU-132): der ECHTE `ManagementTabKopf` mit echtem `CockpitSlimHeader` zeigt bei
 * offenen Folgen-Hinweisen nur den Zähler, ohne Beschriftung; für Tom (kein Recht) steht nichts im Kopf (@TM-ERG-1).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { folgenTurnier, hinweis, SPIEL } from './folgenKit';
import { zustand } from './bracketNoticeFake';

let state = zustand([]);
vi.mock('../useFolgenHinweise', () => ({ useFolgenHinweise: () => state, FOLGEN_POLL_MS: 15_000 }));
vi.mock('../FolgenHinweisDialog', () => ({ FolgenHinweisDialog: () => null }));
vi.mock('../../../components/live-cockpit/frame/ConnectionPill', () => ({ ConnectionPill: () => <span data-testid="verbindung" /> }));
vi.mock('../../klaerungsliste/KlaerungslisteEinstieg', () => ({ KLAERUNG_IM_COCKPIT_KOPF: false, KlaerungslisteEinstieg: () => null }));
vi.mock('../../hallenton/ui/HallStatusZeile', () => ({ HallStatusZeile: () => null }));
const { ManagementTabKopf } = await import('../../tournament-management/components/ManagementTabKopf');

const zeige = () => render(
  <MemoryRouter>
    <ManagementTabKopf tournament={folgenTurnier()} feld={1} onFeld={vi.fn()} halter={{}} onTastenkuerzel={vi.fn()} />
  </MemoryRouter>,
);
beforeEach(() => { state = zustand([]); });

describe('Cockpit-Kopf: Folgen-Hinweise', () => {
  it('@FU-132 offene Folgen-Hinweise: im Kopf des Cockpits steht der Zähler, im selben Kopf wie die Verbindung', () => {
    state = zustand([hinweis({ kind: 'started_follow_up', matchId: SPIEL.finale })]);
    zeige();
    const kopf = screen.getByTestId('cockpit-slim-header');
    expect(kopf).toContainElement(screen.getByTestId('folgenhinweise-knopf-cockpit'));
    expect(screen.getByTestId('folgenhinweise-zaehler')).toHaveTextContent('1');
  });

  it('@TM-ERG-1 Gegenbeispiel Tom: ohne Recht steht im Kopf nichts', () => {
    state = zustand([hinweis({ kind: 'started_follow_up', matchId: SPIEL.finale })], { enabled: false });
    zeige();
    expect(screen.queryByTestId('folgenhinweise-knopf-cockpit')).toBeNull();
  });
});
