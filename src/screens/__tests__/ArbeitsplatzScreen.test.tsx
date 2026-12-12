/**
 * Seite „Arbeitsplatz“ (Ebene „UI“): Zugang vor Inhalt – @AB-061 (kein Recht ohne Turniernamen), @AB-067 (Ü-4: Helfer auf die heutige Ansicht, Leitung nach Abschluss lesend),
 * @AB-068 (nichts verlinkt hierher). Lader, Zugang und Ansicht sind ersetzt; geprüft wird die Entscheidung der Seite.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import type { ReactElement } from 'react';
import { createMockTournament } from '../../test/factories';
import { initRealDeI18n } from '../../test/realDeI18n';
import type { ZugangErgebnis } from '../../features/arbeitsplatz/model/zugang';
import { useAutoRecompletion } from '../../hooks/useAutoRecompletion';
import { ArbeitsplatzScreen } from '../ArbeitsplatzScreen';

vi.unmock('i18next');
vi.unmock('react-i18next');

const zustand = vi.hoisted((): { ergebnis: string; turnier: unknown; lade: boolean; ohnePlan: boolean } => ({ ergebnis: 'offen', turnier: null, lade: false, ohnePlan: false }));
vi.mock('../../hooks/useTournamentManager', () => ({
  useTournamentManager: () => ({ tournament: zustand.turnier, schedule: zustand.turnier === null || zustand.ohnePlan ? null : { allMatches: [] }, isLoading: zustand.lade, loadingError: null, reload: vi.fn() }),
}));
vi.mock('../../hooks/useAutoRecompletion', () => ({ useAutoRecompletion: vi.fn() }));
const netz = vi.hoisted(() => ({ online: true }));
vi.mock('../../hooks/useOnlineStatus', () => ({ useOnlineStatus: () => ({ isOnline: netz.online, wasOffline: false }) }));
const zugangAufruf = vi.hoisted(() => vi.fn());
vi.mock('../../features/arbeitsplatz/hooks/useArbeitsplatzZugang', () => ({
  useArbeitsplatzZugang: (...args: unknown[]) => { zugangAufruf(...args); return { ergebnis: zustand.ergebnis, turnierZustand: 'laeuft' }; },
}));
vi.mock('../../features/arbeitsplatz/ArbeitsplatzAnsicht', () => ({ ArbeitsplatzAnsicht: () => <div data-testid="ansicht" /> }));

function Ort(): ReactElement { const l = useLocation(); return <div data-testid="ort">{l.pathname + l.search}</div>; }

function oeffne(ergebnis: ZugangErgebnis, turnier: boolean = true, lade = false): void {
  zustand.ergebnis = ergebnis;
  zustand.turnier = turnier ? createMockTournament({ id: 't1', title: 'Geheimcup' }) : null;
  zustand.lade = lade;
  render(
    <MemoryRouter initialEntries={['/tournament/t1/turniertag?f=2']}>
      <Routes>
        <Route path="/tournament/t1/turniertag" element={<ArbeitsplatzScreen tournamentId="t1" />} />
        <Route path="*" element={<Ort />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeAll(async () => { await initRealDeI18n(); });
beforeEach(() => { zustand.turnier = null; zustand.ohnePlan = false; netz.online = true; zugangAufruf.mockClear(); vi.mocked(useAutoRecompletion).mockClear(); });

describe('@AB-067 Ü-4 Zugang entscheidet vor dem Inhalt [UI]', () => {
  it('@AB-067 Zeile 1 [UI] Leitung, Turnier läuft: die Ansicht erscheint', () => {
    oeffne('offen');
    expect(screen.getByTestId('ansicht')).toBeInTheDocument();
  });

  it('@AB-067 Zeile 2 [UI] Leitung, Turnier abgeschlossen: die Ansicht erscheint (lesend)', () => {
    oeffne('lesen');
    expect(screen.getByTestId('ansicht')).toBeInTheDocument();
  });

  it('@AB-067 Zeile 4 [UI] Rolle lädt noch: Ladezustand, nie „kein Recht“', () => {
    oeffne('laedt');
    expect(screen.getByTestId('arbeitsplatz-laedt-turnier')).toBeInTheDocument();
    expect(screen.queryByTestId('arbeitsplatz-kein-recht')).toBeNull();
  });

  it('@AB-067 Zeile 6 [UI] Helfer, Turnier läuft: die heutige Ansicht desselben Felds öffnet statt dieser Seite', () => {
    oeffne('heutige');
    expect(screen.getByTestId('ort').textContent).toBe('/tournament/t1/live?f=2');
  });

  it('@AB-067 Zeile 7 [UI] Helfer, abgeschlossen: die Seite „nicht gefunden“, ohne Turniernamen und ohne Umleitung', () => {
    oeffne('keinRecht');
    expect(screen.getByTestId('arbeitsplatz-kein-recht')).toBeInTheDocument();
    expect(screen.queryByTestId('ort')).toBeNull();
    expect(document.body.textContent).not.toContain('Geheimcup');
  });

  it('Zusatz (ohne Kennung) [UI] Randfall zu @AB-067 Zeile 7: Helfer, das Laden des Turniers ist gescheitert (kein Turnier, nicht mehr am Laden): „kein Recht“ ohne Umleitung', () => {
    oeffne('heutige', false, false);
    expect(screen.getByTestId('arbeitsplatz-kein-recht')).toBeInTheDocument();
    expect(screen.queryByTestId('ort')).toBeNull();
  });

  it('@AB-067 Zeile 6 [UI] Gegenprobe: Helfer, Turnier noch am Laden (kein Turnier, lädt): Ladezustand, keine Umleitung', () => {
    oeffne('heutige', false, true);
    expect(screen.getByTestId('arbeitsplatz-laedt-turnier')).toBeInTheDocument();
    expect(screen.queryByTestId('ort')).toBeNull();
  });

  it('Zusatz (ohne Kennung) [UI] zu @AB-067 Zeile 7: Turnier lädt noch: der Zugang erfährt es (`turnierGeladen` falsch), damit er den Helfer nicht vor dem Laden umleitet', () => {
    oeffne('laedt', false, true);
    expect(zugangAufruf).toHaveBeenLastCalledWith('t1', undefined, false);
  });

  it('Zusatz (ohne Kennung) [UI] zu @AB-067 Zeile 7: Turnier geladen: der Zugang erfährt es (`turnierGeladen` wahr)', () => {
    oeffne('offen');
    expect(zugangAufruf.mock.lastCall?.[0]).toBe('t1');
    expect(zugangAufruf.mock.lastCall?.[2]).toBe(true);
  });
});

describe('@AB-061 Ein Zuschauer ohne jede Rolle sieht dieselbe Seite wie bei fehlendem Recht, ohne den Namen des Turniers [UI]', () => {
  it('@AB-061 [UI] kein Recht: Seite „nicht gefunden“ ohne Turniernamen, ohne Phasenleiste und ohne Eintragstaste', () => {
    oeffne('keinRecht');
    expect(screen.getByTestId('arbeitsplatz-kein-recht')).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('Geheimcup');
    expect(screen.queryByTestId('phasenleiste')).toBeNull();
  });

  it('@AB-061 [UI] das Turnier gibt es nicht (Adresse eines Turniers, das es nicht gibt): dieselbe Seite', () => {
    oeffne('offen', false);
    expect(screen.getByTestId('arbeitsplatz-kein-recht')).toBeInTheDocument();
  });
});

describe('@AB-046 Beim Laden steht der Aufbau da, und es erscheinen keine falschen Zahlen [UI]', () => {
  it('@AB-046 Zeile 2 [UI] das Gerät kennt das Turnier nicht, die Daten kommen gleich: der Aufbau mit Platzhaltern an Stand, Uhr und Namen, nie „0 : 0“ oder „00:00“; die Phasenleiste erscheint erst, wenn die Rolle feststeht', () => {
    // Rolle noch unbekannt: Platzhalter-Aufbau, keine Phasenleiste (auch keine leere), nie „kein Recht“
    oeffne('laedt', false, true);
    expect(zugangAufruf).toHaveBeenLastCalledWith('t1', undefined, false);
  });

  it('Zusatz (ohne Kennung) [UI] zu @AB-067 Zeile 7: Turnier geladen: der Zugang erfährt es (`turnierGeladen` wahr)', () => {
    oeffne('offen');
    expect(zugangAufruf.mock.lastCall?.[0]).toBe('t1');
    expect(zugangAufruf.mock.lastCall?.[2]).toBe(true);
  });
});

describe('@AB-061 Ein Zuschauer ohne jede Rolle sieht dieselbe Seite wie bei fehlendem Recht, ohne den Namen des Turniers [UI]', () => {
  it('@AB-061 [UI] kein Recht: Seite „nicht gefunden“ ohne Turniernamen, ohne Phasenleiste und ohne Eintragstaste', () => {
    oeffne('keinRecht');
    expect(screen.getByTestId('arbeitsplatz-kein-recht')).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('Geheimcup');
    expect(screen.queryByTestId('phasenleiste')).toBeNull();
  });

  it('@AB-061 [UI] das Turnier gibt es nicht (Adresse eines Turniers, das es nicht gibt): dieselbe Seite', () => {
    oeffne('offen', false);
    expect(screen.getByTestId('arbeitsplatz-kein-recht')).toBeInTheDocument();
  });
});

describe('@AB-046 Beim Laden steht der Aufbau da, und es erscheinen keine falschen Zahlen [UI]', () => {
  it('@AB-046 Zeile 2 [UI] das Gerät kennt das Turnier nicht, die Daten kommen gleich: der Aufbau mit Platzhaltern an Stand, Uhr und Namen, nie „0 : 0“ oder „00:00“; die Phasenleiste erscheint erst, wenn die Rolle feststeht', () => {
    // Rolle noch unbekannt: Platzhalter-Aufbau, keine Phasenleiste (auch keine leere), nie „kein Recht“
    oeffne('laedt', false, true);
    expect(screen.getByTestId('arbeitsplatz-laedt-turnier')).toHaveAttribute('aria-busy', 'true');
    const aufbau = screen.getByTestId('tafel-platzhalter');
    for (const teil of ['name-links', 'stand', 'uhr', 'name-rechts']) { expect(within(aufbau).getByTestId(`tafel-platzhalter-${teil}`)).toBeInTheDocument(); }
    expect(screen.queryByTestId('scoreboard')).toBeNull();
    expect(screen.queryByTestId('phasenleiste')).toBeNull();
    expect(screen.queryByTestId('arbeitsplatz-links')).toBeNull();
    expect(screen.queryByTestId('arbeitsplatz-kein-recht')).toBeNull();
    expect(document.body.textContent).not.toMatch(/0\s*:\s*0|00:00/);
    cleanup();
    // Rolle steht fest (Leitung), der Spielplan wird noch aufgebaut: dieselben Platzhalter, jetzt mit Phasenleiste und Turniername
    zustand.ohnePlan = true;
    oeffne('offen', true, true);
    expect(screen.getByTestId('tafel-platzhalter')).toBeInTheDocument();
    expect(within(screen.getByTestId('arbeitsplatz-links')).getByTestId('arbeitsplatz-turniername')).toHaveTextContent('Geheimcup');
    expect(screen.getByTestId('phasenleiste')).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/0\s*:\s*0|00:00/);
  });

  it('@AB-046 Zeile 3 [UI] das Gerät kennt das Turnier nicht, und das Netz fehlt: der Hinweis „liegt auf einem anderen Gerät“ mit dem Weg zur Startseite, nicht „nicht gefunden“', () => {
    netz.online = false;
    oeffne('offen', false);
    expect(screen.getByTestId('arbeitsplatz-anderes-geraet').textContent).toContain('anderen Gerät');
    expect(screen.queryByTestId('arbeitsplatz-kein-recht')).toBeNull();
    fireEvent.click(screen.getByTestId('arbeitsplatz-anderes-geraet-start'));
    expect(screen.getByTestId('ort').textContent).toBe('/');
  });

  it('@AB-046 Zeile 3 [UI] Gegenprobe: mit Netz und ohne Turnier bleibt es bei „nicht gefunden“', () => {
    netz.online = true;
    oeffne('offen', false);
    expect(screen.getByTestId('arbeitsplatz-kein-recht')).toBeInTheDocument();
    expect(screen.queryByTestId('arbeitsplatz-anderes-geraet')).toBeNull();
  });
});

describe('@AB-066 Die Hintergrundpflichten des Turniers laufen mit [UI]', () => {
  it('@AB-066 Zeile 5 [UI] die Seite ruft `useAutoRecompletion` mit Turnier-Kennung, Turnier und „neu laden“ auf (K.-o.-Plätze besetzen, erneut abschließen)', () => {
    oeffne('offen');
    expect(useAutoRecompletion).toHaveBeenCalledWith('t1', expect.objectContaining({ id: 't1' }), expect.any(Function));
  });
});
