/**
 * @AB-071 Zeile 3 (Ebene „UI“), aus dem Gherkin von `2026-12-03_arbeitsplatz-aufbau-und-wege.md`:
 * „zwischen zwei Spielen auf Feld 2, auf Feld 1 läuft ein Spiel“ → sichtbar sind der Stand des letzten Spiels und „beendet“ (@AP-047; die Tafel sagt „Ende“ und „Abgepfiffen“),
 * kein Hinweis „alle Spiele beendet“ und kein „läuft noch“. Die echte Tafel (`ScoreboardArea`) zeigt das beendete Spiel; nur der Spiel-Hook ist ersetzt.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { createMockTournament } from '../../../test/factories';
import { initRealDeI18n } from '../../../test/realDeI18n';
import type { GeneratedSchedule } from '../../../core/generators';
import { cockpitPhaseOf } from '../../../components/live-cockpit/model/cockpitPhase';
import { makeLiveMatch, makePhaseView } from '../../../components/live-cockpit/__tests__/cockpitFixtures';
import { ArbeitsplatzLaptop } from '../ArbeitsplatzLaptop';

vi.unmock('i18next');
vi.unmock('react-i18next');
vi.mock('../../../components/live-cockpit/frame/cockpitFrame', () => ({ useAnnounceCockpitFrame: vi.fn() }));
vi.mock('../ArbeitsplatzVerbindung', () => ({ ArbeitsplatzVerbindung: () => <div data-testid="verbindung-stub" /> }));

const spielMock = vi.hoisted((): { ansicht: unknown } => ({ ansicht: { art: 'laedt' } }));
vi.mock('../hooks/useArbeitsplatzSpiel', () => ({
  useArbeitsplatzSpiel: () => ({ feld: 2, anzahlFelder: 2, feldStaende: [], wechsleFeld: vi.fn(), ansicht: spielMock.ansicht }),
}));

beforeAll(async () => { await initRealDeI18n(); });

describe('@AB-071 Zeile 3 zwischen zwei Spielen auf Feld 2, auf Feld 1 läuft ein Spiel [UI]', () => {
  it('@AB-071 Zeile 3 [UI] die Mitte zeigt den Stand des letzten Spiels (2:1) und „beendet“, nicht „alle Spiele beendet“ und nicht „läuft noch“', () => {
    const view = makePhaseView({ status: 'finished', sectionElapsedMs: 360_000, quittungRestMs: 18_000 });
    const match = makeLiveMatch({ status: 'FINISHED', homeScore: 2, awayScore: 1 });
    spielMock.ansicht = {
      art: 'tafel',
      tafel: {
        match, phase: cockpitPhaseOf({ view, matchStatus: 'FINISHED', leer: null }), view,
        settings: { clockMode: 'durchlaufend-letzte-minute-angehalten', finalPhaseMinutes: 1 },
        order: { links: 'home', rechts: 'away' }, size: 'wide', notices: { aktuell: null, schliesse: vi.fn() }, eintraegeWarten: 0,
      },
    };
    const turnier = createMockTournament({ id: 't1', matches: [{ id: 'm1' } as never] });
    render(<MemoryRouter><ArbeitsplatzLaptop tournament={turnier} schedule={{ allMatches: [] } as unknown as GeneratedSchedule} turnierZustand="laeuft" /></MemoryRouter>);
    const text = document.body.textContent ?? '';
    expect(text).toMatch(/2\s*:\s*1/);
    // „beendet“ zeigt die Tafel als Phase „Ende“ und Quittung „Abgepfiffen · 2:1 gespeichert“ (das Wort „beendet“ selbst steht dort nicht)
    expect(text).toContain('Abgepfiffen · 2:1 gespeichert');
    expect(text).toContain('Ende');
    expect(text).not.toMatch(/alle Spiele beendet|läuft noch/);
    expect(screen.queryByTestId('arbeitsplatz-leer-kein-spiel')).toBeNull();
  });
});
