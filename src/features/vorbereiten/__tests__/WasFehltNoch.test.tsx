/**
 * Seite „Was fehlt noch“ (Vorbereiten V1, PR-2): @VS-028, @VS-030, @VS-031, @VS-036, @VS-025, Ebene [App].
 * Echte Texte (Deutsch), echter Rechenkern, echte Abbildung Rolle → Recht (`useCanState` mit `hasPermission`); ersetzt sind nur die Datenquellen der Hülle:
 * die Rolle des Nutzers (`useMyTournamentRole`), Netz, Helfer-Verwaltung und unversendete Änderungen.
 * Titel: Kennung, Ebene, Beispielzeile des Szenarios; je Beispielzeile genau ein maßgeblicher Test, weitere stehen als „Zusatz“ ohne Kennung.
 */
import type { ReactElement } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, fireEvent } from '@testing-library/react';
import { HashRouter, Route, Routes } from 'react-router-dom';
import { initRealDeI18n } from '../../../test/realDeI18n';

vi.unmock('i18next');
vi.unmock('react-i18next');
await initRealDeI18n();

import { createMockTeams, createMockTournament } from '../../../test/factories';
import { resetClosedTournaments, setTournamentClosed } from '../../../core/services/closedTournaments';
import type { Tournament } from '../../../types/tournament';
import type { TournamentRole } from '../../auth/types/auth.types';

interface TestZustand {
  turnier: Tournament | null;
  online: boolean;
  gast: boolean;
  rolle: TournamentRole | null;
  unversendet: number;
  helfer: { requests: unknown[]; members: unknown[] } | null;
  helferZustand: 'ready' | 'error';
}
const zustand = vi.hoisted((): TestZustand => ({
  turnier: null,
  online: true,
  gast: false,
  rolle: 'owner',
  unversendet: 0,
  helfer: { requests: [], members: [] },
  helferZustand: 'ready',
}));

vi.mock('../../auth/hooks/useAuth', () => ({ useAuth: () => ({ isGuest: zustand.gast }) }));
vi.mock('../../auth/hooks/useMyTournamentRole', () => ({ useMyTournamentRole: () => ({ role: zustand.rolle, isLoading: false }) }));
vi.mock('../../../hooks/useOnlineStatus', () => ({ useOnlineStatus: () => ({ isOnline: zustand.online, wasOffline: false }) }));
vi.mock('../../match-engine/useEngineOutboxSummary', () => ({ useEngineOutboxSummary: () => ({ pendingCount: zustand.unversendet }) }));
vi.mock('../../tournament-admin/categories/TeamHelpers/useJoinRequests', () => ({
  useJoinRequests: () => ({ list: zustand.helfer, loadState: zustand.helferZustand, offline: false, refresh: () => Promise.resolve() }),
}));
vi.mock('../../../hooks/useTournamentManager', () => ({
  useTournamentManager: () => ({ tournament: zustand.turnier, isLoading: false, reload: () => Promise.resolve() }),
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

function baum(): ReactElement {
  return (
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
    </HashRouter>
  );
}

function seite(startAdresse: string = LISTE): ReturnType<typeof render> {
  window.location.hash = startAdresse;
  return render(baum());
}

/** Kennungen der Zeilen für alle (ohne „Nur dieses Gerät“), in der Reihenfolge der Seite. */
const zeilenFuerAlle = (): string[] =>
  within(screen.getByTestId('was-fehlt-noch-liste')).getAllByTestId(/^zeile-/).map((z) => z.getAttribute('data-testid') ?? '');

beforeEach(() => {
  resetClosedTournaments();
  zustand.turnier = hallencupSued();
  zustand.online = true;
  zustand.gast = false;
  zustand.rolle = 'owner';
  zustand.unversendet = 0;
  zustand.helferZustand = 'ready';
  zustand.helfer = { requests: [], members: [{ field: 1, controls: [], revokedAt: null, mode: 'scorer' }, { field: 2, controls: [], revokedAt: null, mode: 'scorer' }] };
});

describe('@VS-028 Von jeder Zeile führt ein Tipp zur Lösung und ein Tipp zurück zur Liste', () => {
  // Ersatz für „Leibchenfarben nicht eingetragen“ (V6, noch nicht gebaut): dieselbe Kette mit der Zeile „Teamname fehlt“ (@VS-022); das Szenario bleibt teilweise erfüllt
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

  it('Zusatz zu @VS-028 [App] die Rückweg-Taste steht nur bei einem Sprung aus der Liste, die Zeile trägt ein echtes href mit „#“', () => {
    const direkt = seite(`/tournament/${ID}/teams`);
    expect(direkt.queryByTestId('zurueck-zur-liste')).toBeNull();
    direkt.unmount();
    seite();
    expect(screen.getByTestId('zeile-teamname').getAttribute('href')).toBe(`#/tournament/${ID}/teams?von=was-fehlt-noch`);
    fireEvent.click(screen.getByTestId('zeile-teamname'));
    expect(screen.getByTestId('zurueck-zur-liste').textContent).toContain('Zurück zur Liste');
  });
});

describe('@VS-030 Ohne Konto ist „nicht online geteilt“ kein Mangel, sondern ein Hinweis', () => {
  it('@VS-030 [App] als Gast angelegter Entwurf: „Nur auf diesem Gerät“ mit „wende dich an ihn“, nicht als offene Zeile, nicht in der Zahl', () => {
    zustand.gast = true;
    zustand.turnier = hallencupSued({ status: 'draft', isPublic: false });
    const gast = seite();
    const zeile = screen.getByTestId('zeile-onlineGeteilt');
    expect(zeile.textContent).toContain('Nur auf diesem Gerät');
    expect(zeile.textContent).toContain('wende dich an ihn');
    expect(zeile.getAttribute('data-stand')).toBe('hinweis');
    const mitHinweis = offeneZahl();
    gast.unmount();
    // Gegenprobe: ohne diese Zeile (Turnier mit Konto, nicht fertiggestellt) steht dieselbe Zahl
    zustand.gast = false;
    seite();
    expect(screen.queryByTestId('zeile-onlineGeteilt')).toBeNull();
    expect(offeneZahl()).toBe(mitHinweis);
  });
});

describe('@VS-031 Nur Turnierleitung und Co-Admin sehen und bearbeiten „Was fehlt noch“', () => {
  it('@VS-031 [App] Olli (Eigentümer) sieht die Zeilen für alle', () => {
    zustand.rolle = 'owner';
    seite();
    expect(zeilenFuerAlle()).toContain('zeile-teamname');
  });

  it('@VS-031 [App] Maria (Co-Admin) sieht dieselben Zeilen und dieselbe Zahl wie Olli', () => {
    zustand.rolle = 'owner';
    const olli = seite();
    const zeilenOlli = zeilenFuerAlle();
    const zahlOlli = zahlText();
    olli.unmount();
    zustand.rolle = 'co-admin';
    seite();
    expect(zeilenFuerAlle()).toEqual(zeilenOlli);
    expect(zahlText()).toBe(zahlOlli);
  });

  it('@VS-031 [App] Tom (Helfer) sieht „Kein Zugriff“, keine Zeile und nicht den Turniernamen', () => {
    zustand.rolle = 'collaborator';
    seite();
    expect(screen.getByTestId('was-fehlt-noch-kein-recht').textContent).toContain('Kein Zugriff');
    expect(screen.queryByTestId('was-fehlt-noch-zahl')).toBeNull();
    expect(screen.queryByTestId('zeile-teamname')).toBeNull();
    expect(document.body.textContent).not.toContain('Hallencup Süd');
  });

  it('Zusatz zu @VS-031 / Auflage H3 #667 [App] abgeschlossenes Turnier: die Leitung sieht die Liste weiter, auch „3 unversendete Änderungen“, kein „Kein Zugriff“', () => {
    zustand.turnier = hallencupSued({ status: 'published', lifecycleStatus: 'finished' });
    setTournamentClosed(ID, true);
    zustand.unversendet = 3;
    zustand.rolle = 'owner';
    seite();
    expect(screen.queryByTestId('was-fehlt-noch-kein-recht')).toBeNull();
    expect(screen.getByTestId('was-fehlt-noch-nur-geraet').textContent).toContain('3 unversendete Änderungen');
  });
});

describe('@VS-036 Zeilen für alle und Zeilen nur für dieses Gerät stehen getrennt', () => {
  it('@VS-036 [App] Ollis Gerät mit 3 unversendeten Änderungen: sie stehen nur bei ihm unter „Nur dieses Gerät“, Maria sieht dieselben Zeilen für alle, die Zahl zählt sie nicht mit', () => {
    zustand.rolle = 'owner';
    zustand.unversendet = 3;
    const olli = seite();
    const block = screen.getByTestId('was-fehlt-noch-nur-geraet');
    expect(block.textContent).toContain('Nur dieses Gerät');
    expect(block.textContent).toContain('3 unversendete Änderungen');
    const zeilenOlli = zeilenFuerAlle();
    expect(zeilenOlli.some((z) => z.includes('unversendet'))).toBe(false);
    const zahlOlli = zahlText();
    olli.unmount();
    zustand.rolle = 'co-admin';
    zustand.unversendet = 0;
    seite();
    expect(screen.queryByTestId('was-fehlt-noch-nur-geraet')).toBeNull();
    expect(zeilenFuerAlle()).toEqual(zeilenOlli);
    expect(zahlText()).toBe(zahlOlli);
  });
});

describe('@VS-025 Was ohne Netz nicht messbar ist, steht als „nicht prüfbar“, nie als erledigt', () => {
  it('@VS-025 [App] Netz weg, „Jetzt prüfen“: Online-geteilt und Helfer „nicht prüfbar, kein Netz“, Teamnamen geprüft, die Zahl ist nicht kleiner als mit Netz', async () => {
    const mitNetz = seite();
    const zahlMitNetz = offeneZahl();
    expect(screen.queryByText(/nicht prüfbar/)).toBeNull();
    zustand.online = false;
    mitNetz.rerender(baum());
    fireEvent.click(screen.getByTestId('was-fehlt-noch-pruefen'));
    expect(await screen.findByTestId('was-fehlt-noch-kein-netz')).toBeTruthy();
    const stand = (id: string): string | null => within(screen.getByTestId('was-fehlt-noch-liste')).queryByTestId(id)?.getAttribute('data-stand') ?? null;
    const zeilen = zeilenFuerAlle();
    expect(stand('zeile-onlineGeteilt')).toBe('nichtPruefbar');
    expect(zeilen.some((z) => z.startsWith('zeile-feldOhneHelfer') || z.startsWith('zeile-anfrageWartet'))).toBe(true);
    for (const z of zeilen.filter((id) => id.startsWith('zeile-feldOhneHelfer') || id.startsWith('zeile-anfrageWartet') || id === 'zeile-onlineGeteilt')) {
      expect(stand(z)).toBe('nichtPruefbar');
      // der letzte Wert mit Netz bleibt an der Zeile stehen (@VS-024): „Zuletzt gemessen …“
      expect(screen.getByTestId(z).textContent).toMatch(/nicht prüfbar.*Kein Netz.*Zuletzt gemessen \d{2}:\d{2}/);
    }
    expect(stand('zeile-teamname')).toBe('offen');
    expect(offeneZahl()).toBeGreaterThanOrEqual(zahlMitNetz);
    // Sichtbarkeit: die Zeile steht bei den offenen Zeilen, nie unter „Erledigt“
    expect(screen.queryByTestId('was-fehlt-noch-erledigt-liste')?.querySelector('[data-testid="zeile-onlineGeteilt"]') ?? null).toBeNull();
  });
});

describe('Zahl nennt den Grund (Hilfstest zu @VS-025, ohne Kennung)', () => {
  it('Zusatz [App] Netz da, aber die Helfer-Liste kommt nicht an: die Zahl sagt „noch nicht gemessen“, nicht „kein Netz“', () => {
    zustand.online = true;
    zustand.helfer = null;
    zustand.helferZustand = 'error';
    seite();
    expect(screen.queryByTestId('was-fehlt-noch-kein-netz')).toBeNull();
    expect(zahlText()).toMatch(/noch nicht gemessen/);
    expect(zahlText()).not.toMatch(/kein Netz/);
  });

  it('Zusatz [App] ohne Netz bleibt es bei „nicht prüfbar, kein Netz“', () => {
    zustand.online = false;
    seite();
    expect(zahlText()).toMatch(/nicht prüfbar, kein Netz/);
  });
});
