/**
 * @LZ-102 „Klärung offen“ führt dorthin, wo Olli die Klärung erledigt – als ganzer Weg: „Turnier abschließen“ → Eintrag antippen → Klärung mit
 * Tasten sichtbar → erledigen → Eintrag fehlt beim nächsten Abschluss. Erwartung aus dem Gherkin (dazu @TM-116: Olli sieht den Eintrag).
 * Echte Abschnitt-, Dialog- und Ansichts-Bausteine, echte Texte; ersetzt sind Server (`clarifications`) und Abschluss-Dienst.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.unmock('i18next');
vi.unmock('react-i18next');
import { useState } from 'react';
import { initRealDeI18n } from '../../../test/realDeI18n';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import type { FinishState } from '../../../hooks/useFinishTournament';
import { KLAERUNG_SPIEL, klaerungServer, klaerungTurnier, zeile } from './klaerungKit';

const { cssVars } = await import('../../../design-tokens');
const server = klaerungServer();
const netz = { online: true };
let rolle = 'owner';
vi.mock('../../../lib/supabase', () => ({ supabase: server.client, isSupabaseConfigured: true }));
vi.mock('../../auth/hooks/useMyTournamentRole', () => ({ useMyTournamentRole: () => ({ role: rolle, isLoading: false }) }));
vi.mock('../../match-engine/useMatchEngineContext', () => ({ useMatchEngineContextOptional: () => ({ accountId: 'olli' }) }));
vi.mock('../../../core/utils/safeStorage', () => ({ safeLocalStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined } }));
vi.mock('../../../core/contexts/RepositoryContext', () => ({ useRepositories: () => ({ tournamentRepository: { get: vi.fn() } }) }));
vi.mock('../../klaerungsliste/useMatchReviews', () => ({ useMatchReviews: () => ({ enabled: true, reviews: [], refresh: vi.fn() }) }));
vi.mock('../../folgenhinweise/useFolgenHinweise', () => ({
  useFolgenHinweise: () => ({ enabled: true, online: true, alle: [], offen: [], erledigt: [], standVom: null, refresh: vi.fn(), verwerfe: vi.fn() }),
}));
vi.mock('../../tournament-finish/hooks/useStoredFinalStandings', () => ({ useStoredFinalStandings: () => ({ status: 'loading' }) }));
vi.mock('../../tournament-finish/hooks/useLateEntries', () => ({ useLateEntries: () => ({ status: 'loading', entries: [] }) }));
vi.mock('../../auth/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'olli', name: 'Olli' } }) }));
vi.mock('../../../hooks/useOnlineStatus', () => ({ useIsOnline: () => netz.online, useOnlineStatus: () => ({ isOnline: netz.online, wasOffline: false }) }));
// Abschluss-Dienst wie `finish_preflight`: je offene Klärung ein Punkt `clarification_open`, gelesen beim Öffnen
vi.mock('../../../hooks/useFinishTournament', () => ({
  useFinishTournament: () => {
    const [state, setState] = useState<FinishState>({ phase: 'idle' });
    const [api] = useState(() => ({
      start: () => {
        const items = server.stand.zeilen.filter((z) => z.resolved_at === null).map((z) => ({
          kind: 'clarification_open' as const, clarificationId: z.id,
          ...(z.match_id === null ? {} : { matchId: z.match_id }), ...(z.group_id === null ? {} : { groupId: z.group_id }),
        }));
        setState(items.length > 0 ? { phase: 'rejected', reason: { code: 'OPEN_ITEMS', items } } : { phase: 'idle' });
        return Promise.resolve();
      },
      confirm: vi.fn(), retry: vi.fn(), reset: () => { setState({ phase: 'idle' }); },
    }));
    return { state, ...api };
  },
}));
await initRealDeI18n();
const { FinishTournamentSection } = await import('../../tournament-finish/components/FinishTournamentSection');
const { OffenePunkteEinstieg } = await import('../../offene-punkte/OffenePunkteEinstieg');

const turnier = klaerungTurnier();
function Wo() { const l = useLocation(); return <span data-testid="adresse">{l.pathname + l.search}</span>; }
const warte = () => act(async () => { await new Promise((r) => { setTimeout(r, 0); }); });
async function zeige(pfad = '/tournament/klaerung-cup/management') {
  render(
    <MemoryRouter initialEntries={[pfad]}>
      <OffenePunkteEinstieg tournament={turnier} />
      <FinishTournamentSection tournament={turnier} onReload={vi.fn().mockResolvedValue(undefined)} />
      <Wo />
    </MemoryRouter>,
  );
  await warte();
}
const tippe = async (testId: string) => { fireEvent.click(screen.getByTestId(testId)); await warte(); };
const eintraege = () => screen.queryAllByTestId('finish-open-item');

beforeEach(() => {
  server.stand.zeilen = []; server.stand.fehler = null; server.stand.aufrufe = []; netz.online = true; rolle = 'owner';
});

describe('@LZ-102 vom Eintrag im Abschluss zur Klärung und zurück', () => {
  it.each([
    { fall: 'Halbfinale 2', z: zeile({ id: 9, kind: 'set_slot', group_id: null, match_id: KLAERUNG_SPIEL.hf2, conflict_code: 'MATCH_STARTED' }), name: 'Halbfinale 2' },
    { fall: 'Spiel 7 der Gruppe B', z: zeile({ id: 10, kind: 'set_slot', group_id: 'B', match_id: KLAERUNG_SPIEL.gruppe7 }), name: 'Spiel 7' },
    { fall: 'Gruppe B abschließen', z: zeile({ id: 11 }), name: 'Gruppe B abschließen' },
  ])('$fall: Eintrag nennt es, Antippen zeigt die Klärung mit Tasten, nach „Erledigt“ fehlt der Eintrag', async ({ z, name }) => {
    server.stand.zeilen = [{ ...z }];
    await zeige();
    await tippe('tournament-finish-open');
    expect(eintraege()).toHaveLength(1);
    expect(eintraege()[0]).toHaveTextContent(name);
    await tippe('finish-open-item');

    expect(screen.getByTestId('adresse').textContent).toBe(`/tournament/klaerung-cup/schedule?offen=1&abschnitt=konflikte&konflikt=${z.id}`);
    const karte = screen.getByTestId(`konflikt-karte-${z.id}`);
    expect(karte).toHaveTextContent(name);
    expect(karte).toHaveAttribute('data-hervorgehoben', 'true');
    await tippe(`konflikt-erledigt-${z.id}`);
    expect(server.stand.aufrufe).toEqual([z.id]);
    expect(screen.queryByTestId(`konflikt-karte-${z.id}`)).toBeNull();

    await tippe('offene-punkte-schliessen');
    await tippe('tournament-finish-open');
    expect(eintraege()).toHaveLength(0);
  });

  it('mehrere Klärungen: je eine Karte; „Erledigt“ nimmt nur die eine weg, der Zähler zählt mit', async () => {
    server.stand.zeilen = [zeile({ id: 11 }), zeile({ id: 12, group_id: 'A', conflict_code: 'COMPLETED_DIFFERENTLY' })];
    await zeige('/tournament/klaerung-cup/schedule?offen=1&abschnitt=konflikte');
    expect(screen.getByTestId('offene-punkte-zaehler')).toHaveTextContent('2');
    expect(screen.getAllByTestId(/^konflikt-karte-/)).toHaveLength(2);
    await tippe('konflikt-erledigt-11');
    expect(screen.getAllByTestId(/^konflikt-karte-/)).toHaveLength(1);
    expect(screen.getByTestId('konflikt-karte-12')).toHaveTextContent('Gruppe A abschließen');
    expect(screen.getByTestId('offene-punkte-zaehler')).toHaveTextContent('1');
  });

  it('Gruppe: die Karte sagt, was passiert ist und was zu tun ist; „Zur Tabelle“ ist die Haupttaste und führt zur Gruppe', async () => {
    server.stand.zeilen = [zeile({ id: 11 })];
    await zeige('/tournament/klaerung-cup/schedule?offen=1&abschnitt=konflikte');
    expect(screen.getByTestId('konflikt-satz-11')).toHaveTextContent('Inzwischen hatte sich der Stand geändert.');
    expect(screen.getByTestId('konflikt-hinweis-11').textContent)
      .toBe('Prüfe die Tabelle und schließe die Gruppe dort bei Bedarf neu ab. „Erledigt“ hakt nur ab.');
    // der Satz steht nur auf der Karte, nicht noch einmal in der Abschnittserklärung
    expect(screen.getByTestId('offene-punkte-abschnitt-konflikte').textContent?.split('hakt nur ab')).toHaveLength(2);
    expect(screen.getByTestId('konflikt-tabelle-11')).toHaveProperty('style.background', cssVars.colors.primary);
    expect(screen.getByTestId('konflikt-erledigt-11')).toHaveProperty('style.background', cssVars.colors.surface);
    await tippe('konflikt-tabelle-11');
    expect(screen.getByTestId('adresse').textContent).toBe('/tournament/klaerung-cup/standings?ansicht=tabelle&gruppe=B');
    expect(server.stand.aufrufe).toEqual([]);
  });

  it('Spiel: sinngleicher Satz ohne Tabelle, „Erledigt“ ist die einzige Taste', async () => {
    server.stand.zeilen = [zeile({ id: 9, kind: 'set_slot', group_id: null, match_id: KLAERUNG_SPIEL.hf2, conflict_code: 'MATCH_STARTED' })];
    await zeige('/tournament/klaerung-cup/schedule?offen=1&abschnitt=konflikte');
    expect(screen.getByTestId('konflikt-hinweis-9').textContent).toBe('Prüfe das Spiel und ändere es bei Bedarf neu. „Erledigt“ hakt nur ab.');
    expect(within(screen.getByTestId('konflikt-karte-9')).getAllByRole('button')).toHaveLength(1);
  });

  it('der Abschluss lädt zum Prüfen ein, nicht zum Abhaken', async () => {
    server.stand.zeilen = [zeile({ id: 11 })];
    await zeige();
    await tippe('tournament-finish-open');
    expect(eintraege()[0]).toHaveTextContent('Ansehen und prüfen.');
    expect(eintraege()[0]).not.toHaveTextContent('abhaken');
  });

  it.each([
    { fall: 'unbekannte Kennung', id: 999 },
    { fall: 'schon erledigte Kennung', id: 8 },
  ])('Link mit $fall, andere Klärungen offen: rollt zum Abschnitt, hebt nichts hervor', async ({ id }) => {
    const gerollt: (string | null)[] = [];
    Element.prototype.scrollIntoView = function rolle() { gerollt.push(this.getAttribute('data-testid')); };
    server.stand.zeilen = [zeile({ id: 8, resolved_at: '2026-12-30T11:00:00Z' }), zeile({ id: 11 })];
    await zeige(`/tournament/klaerung-cup/schedule?offen=1&abschnitt=konflikte&konflikt=${id}`);
    await warte();
    expect(gerollt).toEqual(['offene-punkte-abschnitt-konflikte']);
    expect(screen.getByTestId('konflikt-karte-11')).toHaveAttribute('data-hervorgehoben', 'false');
    // später abhaken rollt nicht noch einmal
    await tippe('konflikt-erledigt-11');
    expect(gerollt).toEqual(['offene-punkte-abschnitt-konflikte']);
  });

  it('Link mit offener Kennung: nur die Karte rollt, nicht der Abschnitt; nach „Erledigt“ springt nichts', async () => {
    const gerollt: (string | null)[] = [];
    Element.prototype.scrollIntoView = function rolle() { gerollt.push(this.getAttribute('data-testid')); };
    server.stand.zeilen = [zeile({ id: 11 }), zeile({ id: 12, group_id: 'A' })];
    await zeige('/tournament/klaerung-cup/schedule?offen=1&abschnitt=konflikte&konflikt=12');
    await tippe('konflikt-erledigt-12');
    expect(gerollt).toEqual(['konflikt-karte-12']);
  });

  it('von jemand anderem schon erledigt (ALREADY_RESOLVED): kein Fehler, Karte weg', async () => {
    server.stand.zeilen = [zeile({ id: 11 })];
    await zeige('/tournament/klaerung-cup/schedule?offen=1');
    server.stand.zeilen[0].resolved_at = '2026-12-30T11:59:00Z';
    await tippe('konflikt-erledigt-11');
    expect(screen.queryByTestId('konflikt-karte-11')).toBeNull();
    expect(screen.queryByTestId('konflikt-meldung')).toBeNull();
  });

  it('ohne Berechtigung (42501): Karte weg, kein Fehlerbild', async () => {
    server.stand.zeilen = [zeile({ id: 11 })];
    await zeige('/tournament/klaerung-cup/schedule?offen=1');
    server.stand.fehler = '42501';
    await tippe('konflikt-erledigt-11');
    expect(screen.queryByTestId('konflikt-karte-11')).toBeNull();
  });

  it('keine Antwort: Meldung, die Karte bleibt', async () => {
    server.stand.zeilen = [zeile({ id: 11 })];
    await zeige('/tournament/klaerung-cup/schedule?offen=1');
    server.stand.fehler = 'netz';
    await tippe('konflikt-erledigt-11');
    expect(screen.getByTestId('konflikt-meldung')).toHaveTextContent('Das hat nicht geklappt');
    expect(screen.getByTestId('konflikt-karte-11')).toBeInTheDocument();
  });

  it('ohne Netz: die Karte bleibt stehen, die Taste ist gesperrt und erklärt es', async () => {
    server.stand.zeilen = [zeile({ id: 11 })];
    await zeige('/tournament/klaerung-cup/schedule?offen=1');
    netz.online = false;
    await tippe('offene-punkte-schliessen');
    await tippe('offene-punkte-knopf');
    expect(screen.getByTestId('konflikt-erledigt-11')).toBeDisabled();
    expect(screen.getByTestId('konflikt-offline')).toHaveTextContent('Erledigen geht nur mit Verbindung.');
    expect(server.stand.aufrufe).toEqual([]);
  });

  it.each([
    { z: zeile({ id: 13, group_id: 'Z' }), erwartet: 'Gruppe abschließen' },
    { z: zeile({ id: 13, kind: 'swap_sides', group_id: null, match_id: null }), erwartet: 'Seiten tauschen' },
  ])('Gruppe oder Spiel nicht mehr auffindbar: neutraler Text „$erwartet“, trotzdem erledigbar', async ({ z, erwartet }) => {
    server.stand.zeilen = [z];
    await zeige('/tournament/klaerung-cup/schedule?offen=1');
    expect(within(screen.getByTestId('konflikt-karte-13')).getByTestId('konflikt-titel').textContent).toBe(erwartet);
    expect(screen.queryByTestId('konflikt-tabelle-13')).toBeNull();
    await tippe('konflikt-erledigt-13');
    expect(screen.queryByTestId('konflikt-karte-13')).toBeNull();
  });

  it.each(['helper', 'viewer'])('Rolle %s (ohne manageLifecycle) sieht nichts davon', async (r) => {
    rolle = r;
    server.stand.zeilen = [zeile({ id: 11 })];
    await zeige('/tournament/klaerung-cup/schedule?offen=1&abschnitt=konflikte');
    expect(screen.queryByTestId('konflikt-karte-11')).toBeNull();
    expect(screen.queryByTestId('offene-punkte-abschnitt-konflikte')).toBeNull();
  });
});
