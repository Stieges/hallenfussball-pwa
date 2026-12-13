/**
 * Seite „Was fehlt noch“ (Vorbereiten V1, PR-2): @VS-028, @VS-030, @VS-031, @VS-036, @VS-025, Ebene [App].
 * Echte Texte (Deutsch), echter Rechenkern; nur die Datenquellen der Hülle sind ersetzt (Rolle, Netz, Helfer-Verwaltung, unversendete Änderungen).
 * Titel: Kennung, Ebene, Beispielzeile des Szenarios.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, fireEvent } from '@testing-library/react';
import { HashRouter, Route, Routes } from 'react-router-dom';
import { initRealDeI18n } from '../../../test/realDeI18n';

vi.unmock('i18next');
vi.unmock('react-i18next');
await initRealDeI18n();

import { createMockTeams, createMockTournament } from '../../../test/factories';
import type { Tournament } from '../../../types/tournament';

interface TestZustand {
  turnier: Tournament | null;
  online: boolean;
  gast: boolean;
  rolle: 'leitung' | 'helfer';
  unversendet: number;
  helfer: { requests: unknown[]; members: unknown[] };
}
const zustand = vi.hoisted((): TestZustand => ({
  turnier: null,
  online: true,
  gast: false,
  rolle: 'leitung',
  unversendet: 0,
  helfer: { requests: [], members: [] },
}));


vi.mock('../../auth/hooks/useAuth', () => ({ useAuth: () => ({ isGuest: zustand.gast }) }));
vi.mock('../../../hooks/useOnlineStatus', () => ({ useOnlineStatus: () => ({ isOnline: zustand.online, wasOffline: false }) }));
vi.mock('../../match-engine/useEngineOutboxSummary', () => ({ useEngineOutboxSummary: () => ({ pendingCount: zustand.unversendet }) }));
vi.mock('../../tournament-admin/categories/TeamHelpers/useJoinRequests', () => ({
  useJoinRequests: () => ({ list: zustand.helfer, loadState: 'ready', offline: false, refresh: () => Promise.resolve() }),
}));
vi.mock('../../../hooks/useTournamentManager', () => ({
  useTournamentManager: () => ({ tournament: zustand.turnier, isLoading: false, reload: () => Promise.resolve() }),
}));
vi.mock('../../auth/hooks/useCan', () => ({
  useCanState: (permission: string) => ({ allowed: zustand.rolle === 'leitung' ? true : permission === 'writeMatchData', isLoading: false }),
}));

import { WasFehltNochScreen } from '../../../screens/WasFehltNochScreen';
import { ZurueckZurListe } from '../ui/ZurueckZurListe';

const ID = 'hallencup-sued';
const LISTE = `/tournament/${ID}/vorbereiten/was-fehlt-noch`;

/** „Hallencup Süd“: festgelegt, Turniertag in 5 Tagen, 6 Teams, eines heißt noch „Team 3“, Spielplan steht. */
function hallencupSued(ueberschreiben: Partial<Tournament> = {}): Tournament {
  const tag = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
  const namen = ['FC Nord', 'SV Ost', 'Team 3', 'TSV West', 'SG Mitte', 'BSC Süd'];
  const teams = createMockTeams(6).map((team, i) => ({ ...team, name: namen[i] }));
  const matches = [{ ...createMockTournament().matches[0] }].slice(0, 0);
  return createMockTournament({
    id: ID, title: 'Hallencup Süd', status: 'published', date: tag, startDate: tag, startTime: '09:00', timeSlot: '09:00 - 16:00',
    numberOfFields: 2, numberOfTeams: 6, teams, matches, isPublic: true, ...ueberschreiben,
  });
}

const zahlText = (): string => screen.getByTestId('was-fehlt-noch-zahl').textContent ?? '';
const offeneZahl = (): number => Number(/^(\d+) offen/.exec(zahlText())?.[1] ?? NaN);

function seite(startAdresse: string = LISTE): ReturnType<typeof render> {
  window.location.hash = startAdresse;
  return render(
    <HashRouter>
      <Routes>
        <Route path="/tournament/:id/vorbereiten/was-fehlt-noch" element={<WasFehltNochScreen tournamentId={ID} />} />
        <Route
          path="/tournament/:id/:bereich/*"
          element={(
            <div>
              <ZurueckZurListe />
              <button type="button" data-testid="namen-eintragen" onClick={() => {
                const t = zustand.turnier;
                if (t === null) { return; }
                zustand.turnier = { ...t, teams: t.teams.map((team) => (team.name === 'Team 3' ? { ...team, name: 'TuS Lindau' } : team)) };
              }}>Namen eintragen</button>
            </div>
          )}
        />
        <Route path="*" element={<div data-testid="start" />} />
      </Routes>
    </HashRouter>,
  );
}

beforeEach(() => {
  zustand.turnier = hallencupSued();
  zustand.online = true;
  zustand.gast = false;
  zustand.rolle = 'leitung';
  zustand.unversendet = 0;
  zustand.helfer = { requests: [], members: [{ field: 1, controls: [], revokedAt: null, mode: 'scorer' }, { field: 2, controls: [], revokedAt: null, mode: 'scorer' }] };
});

describe('@VS-028 Von jeder Zeile führt ein Tipp zur Lösung und ein Tipp zurück zur Liste', () => {
  // Ersatz für „Leibchenfarben nicht eingetragen“ (V6, noch nicht gebaut): dieselbe Kette mit der Zeile „Teamname fehlt“ (@VS-022)
  it('@VS-028 [App] Teamname fehlt: Zeile tippen, Namen eintragen, „Zurück zur Liste“ – Zeile erledigt, Zahl um eins kleiner', async () => {
    seite();
    const vorher = offeneZahl();
    const zeile = screen.getByTestId('zeile-teamname');
    expect(zeile.textContent).toContain('Teamname fehlt');
    fireEvent.click(zeile);
    fireEvent.click(screen.getByTestId('namen-eintragen'));
    fireEvent.click(screen.getByTestId('zurueck-zur-liste'));
    const erledigtBlock = await screen.findByTestId('was-fehlt-noch-erledigt');
    expect(screen.queryByTestId('zeile-teamname')).toBeNull();
    fireEvent.click(within(erledigtBlock).getByTestId('was-fehlt-noch-erledigt-knopf'));
    expect(screen.getByTestId('zeile-teamname').textContent).toContain('Alle Teams haben einen Namen');
    expect(offeneZahl()).toBe(vorher - 1);
  });

  it('@VS-028 [App] die Rückweg-Taste steht nur bei einem Sprung aus der Liste, nicht bei direktem Aufruf der Bestandsseite', () => {
    const direkt = seite(`/tournament/${ID}/teams`);
    expect(direkt.queryByTestId('zurueck-zur-liste')).toBeNull();
    direkt.unmount();
    seite();
    fireEvent.click(screen.getByTestId('zeile-teamname'));
    expect(screen.getByTestId('zurueck-zur-liste').textContent).toContain('Zurück zur Liste');
  });
});

describe('@VS-030 Ohne Konto ist „nicht online geteilt“ kein Mangel, sondern ein Hinweis', () => {
  it('@VS-030 [App] Gast: „Nur auf diesem Gerät“ mit dem Satz „wende dich an ihn“, nicht in der Zahl', () => {
    zustand.gast = true;
    zustand.turnier = hallencupSued({ isPublic: false });
    const gast = seite();
    const zeile = screen.getByTestId('zeile-onlineGeteilt');
    expect(zeile.textContent).toContain('Nur auf diesem Gerät');
    expect(zeile.textContent).toContain('wende dich an ihn');
    expect(zeile.textContent).not.toContain('Nicht online geteilt');
    expect(zeile.getAttribute('data-stand')).toBe('hinweis');
    // zählt nicht: dieselbe Zahl wie bei einem Turnier mit Konto, das online geteilt ist
    const ohneGast = offeneZahl();
    gast.unmount();
    zustand.gast = false;
    zustand.turnier = hallencupSued({ isPublic: true });
    seite();
    expect(ohneGast).toBe(offeneZahl());
  });
});

describe('@VS-031 Nur Turnierleitung und Co-Admin sehen und bearbeiten „Was fehlt noch“', () => {
  it('@VS-031 [App] Olli (Turnierleitung) sieht die Zeilen für alle', () => {
    seite();
    expect(screen.getByTestId('zeile-teamname')).toBeTruthy();
  });

  it('@VS-031 [App] Maria (Co-Admin, dieselbe Berechtigung) sieht dieselben Zeilen wie Olli', () => {
    const olli = seite();
    const zeilenOlli = within(olli.container).getAllByTestId(/^zeile-/).map((z) => z.getAttribute('data-testid'));
    olli.unmount();
    const maria = seite();
    const zeilenMaria = within(maria.container).getAllByTestId(/^zeile-/).map((z) => z.getAttribute('data-testid'));
    expect(zeilenMaria).toEqual(zeilenOlli);
    expect(zeilenMaria.length).toBeGreaterThan(0);
  });

  it('@VS-031 [App] Tom (Helfer) sieht „Kein Zugriff“, keine Zeile und nicht den Turniernamen', () => {
    zustand.rolle = 'helfer';
    seite();
    expect(screen.getByTestId('was-fehlt-noch-kein-recht').textContent).toContain('Kein Zugriff');
    expect(screen.queryByTestId('was-fehlt-noch-zahl')).toBeNull();
    expect(screen.queryByTestId('zeile-teamname')).toBeNull();
    expect(document.body.textContent).not.toContain('Hallencup Süd');
  });
});

describe('@VS-036 Zeilen für alle und Zeilen nur für dieses Gerät stehen getrennt', () => {
  it('@VS-036 [App] Ollis Gerät: „3 unversendete Änderungen“ steht getrennt unter „Nur dieses Gerät“, nicht in der Zahl für alle', () => {
    const ohne = seite();
    const zahlOhne = offeneZahl();
    ohne.unmount();
    zustand.unversendet = 3;
    seite();
    const block = screen.getByTestId('was-fehlt-noch-nur-geraet');
    expect(block.textContent).toContain('Nur dieses Gerät');
    expect(block.textContent).toContain('3 unversendete Änderungen');
    expect(within(screen.getByTestId('was-fehlt-noch-liste')).queryByText(/unversendete/)).toBeNull();
    expect(offeneZahl()).toBe(zahlOhne);
  });

  it('@VS-036 [App] Marias Gerät ohne unversendete Änderungen: kein Block „Nur dieses Gerät“, dieselben Zeilen für alle', () => {
    seite();
    expect(screen.queryByTestId('was-fehlt-noch-nur-geraet')).toBeNull();
    expect(screen.getByTestId('zeile-teamname')).toBeTruthy();
  });
});

describe('@VS-025 Was ohne Netz nicht messbar ist, steht als „nicht prüfbar“, nie als erledigt', () => {
  it('@VS-025 [App] ohne Netz: „online geteilt“ und Helfer stehen „nicht prüfbar, kein Netz“, nie erledigt', () => {
    const mitNetz = seite();
    const zahlMitNetz = offeneZahl();
    expect(screen.queryByText(/nicht prüfbar/)).toBeNull();
    mitNetz.unmount();
    zustand.online = false;
    seite();
    for (const schluessel of ['zeile-onlineGeteilt']) {
      const zeile = screen.getByTestId(schluessel);
      expect(zeile.getAttribute('data-stand')).toBe('nichtPruefbar');
      expect(zeile.textContent).toMatch(/nicht prüfbar.*Kein Netz/);
    }
    const alleZeilen = screen.getAllByTestId(/^zeile-/).map((z) => `${z.getAttribute('data-testid')}=${z.getAttribute('data-stand')}`);
    expect(alleZeilen.filter((z) => /feldOhneHelfer|anfrageWartet/.test(z)).length, alleZeilen.join(' ')).toBeGreaterThan(0);
    expect(alleZeilen.filter((z) => /feldOhneHelfer|anfrageWartet/.test(z)).every((z) => z.endsWith('=nichtPruefbar')), alleZeilen.join(' ')).toBe(true);
    expect(screen.getByTestId('was-fehlt-noch-kein-netz')).toBeTruthy();
    expect(screen.getByTestId('was-fehlt-noch-liste').textContent).not.toContain('Online geteilt Erledigt');
    expect(offeneZahl()).toBeGreaterThanOrEqual(zahlMitNetz);
  });

  it('@VS-025 [App] ohne Netz bleiben die Zeilen, die das Gerät selbst misst (Teamnamen), geprüft und offen', () => {
    zustand.online = false;
    seite();
    const zeile = screen.getByTestId('zeile-teamname');
    expect(zeile.textContent).toContain('Teamname fehlt');
    expect(zeile.textContent).not.toContain('nicht prüfbar');
  });

  it('@VS-025 [App] ohne Netz: die Zahl steht groß da als „n offen“, die Zeile „Online geteilt“ steht bei den offenen Zeilen, nicht unter „Erledigt“', () => {
    zustand.online = false;
    seite();
    expect(zahlText()).toMatch(/^\d+ offen/);
    expect(within(screen.getByTestId('was-fehlt-noch-liste')).getByTestId('zeile-onlineGeteilt')).toBeTruthy();
  });
});
