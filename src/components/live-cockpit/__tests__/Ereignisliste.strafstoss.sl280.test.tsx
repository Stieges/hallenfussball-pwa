/**
 * @SL-280 (Befund C-STRAFSTOSS-NICHT-IN-EREIGNISSEN), Ebene [App]: Die Schüsse des Strafstoßschießens stehen in der Ereignisliste des
 * Spiels – in der Liste neben dem Cockpit (Sidebar) und im Blatt „Ereignisse“ (Handy/Tablet, auch nach dem Spiel). Echte deutsche Texte.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { initRealDeI18n } from '../../../test/realDeI18n';
import type { RuntimeMatchEvent } from '../../../types/tournament';
import type { ShootoutKickEntry } from '../../../core/models/LiveMatch';
import { Sidebar } from '../components/Sidebar';
import { EventLogBottomSheet } from '../components/EventLogBottomSheet';

vi.unmock('i18next');
vi.unmock('react-i18next');
await initRealDeI18n();

const NORD = 'fc-nord';
const OST = 'sc-ost';

const tor = (id: string, sekunden: number, teamId: string, nummer: number, home: number, away: number): RuntimeMatchEvent => ({
  id, timestampSeconds: sekunden, type: 'GOAL', payload: { teamId, playerNumber: nummer }, scoreAfter: { home, away },
});
const SPIELZEIT = [tor('g1', 30, NORD, 3, 1, 0), tor('g2', 60, OST, 9, 1, 1)];
const SCHUESSE: ShootoutKickEntry[] = [
  { id: 'k1', teamId: NORD, scored: true, shooterNumber: 7 },
  { id: 'k2', teamId: OST, scored: false },
];
const namen = { homeTeamId: NORD, awayTeamId: OST, homeTeamName: 'FC Nord', awayTeamName: 'SC Ost' };

/** Die Zeilen der Spielzeit: Tor-Texte der beiden Tore (Text, weil gewöhnliche Zeilen keine Kennung tragen). */
const spielzeitZeilen = (): HTMLElement[] => [screen.getByText(/Tor FC Nord/), screen.getByText(/Tor SC Ost/)];

describe.each([
  ['Sidebar (Liste neben dem Cockpit)', () => render(<Sidebar events={SPIELZEIT} shootoutKicks={SCHUESSE} {...namen} />)],
  ['Blatt „Ereignisse“ (Handy, nach dem Spiel)', () => render(<EventLogBottomSheet isOpen onClose={() => undefined} events={SPIELZEIT} shootoutKicks={SCHUESSE} {...namen} />)],
])('@SL-280 [App] %s', (_name, zeige) => {
  it('@SL-280 Dann-Zeile 1: beide Schüsse stehen in Reihenfolge der Erfassung nach den Einträgen der Spielzeit, unter einer Zeile „Strafstoßschießen“', () => {
    zeige();
    const heading = screen.getByTestId('event-shootout-heading');
    expect(heading).toHaveTextContent('Strafstoßschießen');
    const kicks = screen.getAllByTestId('event-shootout-kick');
    expect(kicks.map((k) => k.textContent?.replace(/\u00a0/g, ' '))).toEqual(['Treffer FC Nord, #7', 'Fehlschuss SC Ost']);
    // Reihenfolge im Dokument: alle Spielzeit-Einträge vor der Überschrift, die Überschrift vor beiden Schüssen
    const alle = Array.from(document.querySelectorAll('[data-testid]'));
    const pos = (el: Element): number => alle.indexOf(el);
    for (const row of spielzeitZeilen()) {
        expect(row.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    expect(pos(heading)).toBeLessThan(pos(kicks[0]));
    expect(pos(kicks[0])).toBeLessThan(pos(kicks[1]));
  });

  it('@SL-280 Dann-Zeile 2: jeder Schuss nennt Ergebnis, Team und Nummer in Worten („Treffer FC Nord, #7“), nicht nur über die Farbe', () => {
    zeige();
    const [treffer, fehl] = screen.getAllByTestId('event-shootout-kick');
    expect(within(treffer).getByText(/Treffer FC Nord,\s#7/)).toBeInTheDocument();
    expect(within(fehl).getByText(/Fehlschuss SC Ost/)).toBeInTheDocument();
    expect(fehl.textContent).not.toMatch(/#/); // Schuss ohne Nummer: keine Nummer erfunden
  });

  it('@SL-280 Dann-Zeile 3: die Einträge der Spielzeit bleiben mit ihrem Stand unverändert; die Schüsse sind keine Tore-Zeilen', () => {
    zeige();
    expect(spielzeitZeilen()).toHaveLength(2);
    expect(screen.getAllByText(/Tor (FC Nord|SC Ost)/)).toHaveLength(2); // nur die beiden Tore der Spielzeit, kein dritter „Tor“-Eintrag durch den Treffer
    expect(screen.getAllByTestId('event-shootout-kick')).toHaveLength(2);
  });
});

describe('@SL-280 [App] Spiel ohne Strafstoßschießen', () => {
  it('@SL-280 ohne Schüsse steht keine Zeile „Strafstoßschießen“ in der Liste', () => {
    render(<Sidebar events={SPIELZEIT} {...namen} />);
    expect(screen.queryByTestId('event-shootout')).not.toBeInTheDocument();
  });

  it('@SL-280 Schüsse allein (noch kein Tor in der Spielzeit) sind kein „Noch keine Ereignisse“', () => {
    render(<Sidebar events={[]} shootoutKicks={SCHUESSE} {...namen} />);
    expect(screen.queryByText('Noch keine Ereignisse')).not.toBeInTheDocument();
    expect(screen.getAllByTestId('event-shootout-kick')).toHaveLength(2);
  });
});
