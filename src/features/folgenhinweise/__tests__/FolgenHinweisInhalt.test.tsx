/**
 * Inhalt „Folgen-Hinweise“ (B2b, hf-xos.14; Abschnitt der Ansicht „Offene Punkte“), Erwartungen aus den Szenarien, nicht am Code abgelesen:
 * @TM-156 (Olli sieht einen Folgen-Hinweis zum Finale – je Beispielzeile), @EK-015 letzte Zeile (je Spiel ein Hinweis), @EK-016
 * (so belassen oder neu ansetzen, nie „mit anderem Team neu besetzen“), @TM-075 (Hinweis hält das Turnier nicht auf, bleibt
 * sichtbar), @TM-076 (so belassen), @TM-ERG-2-Vorschlag (ohne Netz, schon erledigt). Echte deutsche Texte.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.unmock('i18next');
vi.unmock('react-i18next');
import { initRealDeI18n } from '../../../test/realDeI18n';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import type { Tournament } from '../../../types/tournament';
import { folgenTurnier, hinweis, SPIEL, TEAM, turnierMitOffenerSeite } from './folgenKit';
import { zustand } from './bracketNoticeFake';

const resolve = vi.fn<(...args: unknown[]) => Promise<string>>();
vi.mock('../../../core/repositories/bracketNoticesRpc', () => ({ resolveBracketNotice: (...args: unknown[]) => resolve(...args) }));
vi.mock('../../../lib/supabase', () => ({ supabase: {} }));
await initRealDeI18n();
const { FolgenHinweisInhalt } = await import('../FolgenHinweisInhalt');

function Wo() { const l = useLocation(); return <span data-testid="adresse">{l.pathname + l.search}</span>; }
function zeige(turnier: Tournament, state: ReturnType<typeof zustand>, hervorgehoben?: number) {
  return render(
    <MemoryRouter initialEntries={['/tournament/folgen-cup/schedule?offen=1&abschnitt=folgen']}>
      <FolgenHinweisInhalt onSchliessen={vi.fn()} tournament={turnier} state={state} {...(hervorgehoben === undefined ? {} : { hervorgehoben })} />
      <Wo />
    </MemoryRouter>,
  );
}

beforeEach(() => { resolve.mockReset(); resolve.mockResolvedValue('ok'); });

describe('@TM-156 Olli sieht einen Folgen-Hinweis zum Finale (je Beispielzeile)', () => {
  it.each([
    ['Zeile 1: das Finale läuft', 'running' as const, 'started_follow_up' as const, 'Das Spiel läuft bereits'],
    ['Zeile 2: das Finale ist beendet', 'finished' as const, 'started_follow_up' as const, 'Das Spiel ist schon gespielt'],
    ['Zeile 3: Heimseite von Hand gesetzt, nicht angepfiffen', 'scheduled' as const, 'manual_kept' as const, 'Von Hand mit SV Süd besetzt'],
  ])('%s', (_name, status, kind, satz) => {
    const h = hinweis({ kind, matchId: SPIEL.finale, currentTeamId: kind === 'manual_kept' ? TEAM.sued : TEAM.nord });
    zeige(folgenTurnier({ finale: status }), zustand([h]));
    const karte = screen.getByTestId(`folgenhinweis-karte-${h.id}`);
    expect(within(karte).getByTestId('folgenhinweis-spiel')).toHaveTextContent('Finale');
    expect(karte).toHaveTextContent(satz);
  });
});

describe('@EK-015 letzte Zeile: je Spiel ein Folgen-Hinweis', () => {
  it.each([['laufen', 'running' as const], ['sind beendet', 'finished' as const]])('Finale und Spiel um Platz 3 %s: zwei Karten, eine je Spiel', (_s, status) => {
    const zumFinale = hinweis({ kind: 'started_follow_up', matchId: SPIEL.finale, originTeamId: TEAM.mitte, currentTeamId: TEAM.nord });
    const zuPlatz3 = hinweis({ kind: 'started_follow_up', side: 'B', matchId: SPIEL.platz3, originTeamId: TEAM.nord, currentTeamId: TEAM.west });
    zeige(folgenTurnier({ finale: status, platz3: status }), zustand([zumFinale, zuPlatz3]));
    expect(screen.getAllByTestId('folgenhinweis-spiel').map((e) => e.textContent)).toEqual(['Finale', 'Spiel um Platz 3']);
  });
});

describe('@EK-016 Folgen-Hinweis zu einem gespielten Folgespiel', () => {
  const gespielt = () => {
    const h = hinweis({ kind: 'started_follow_up', matchId: SPIEL.finale, originTeamId: TEAM.mitte, currentTeamId: TEAM.nord });
    zeige(folgenTurnier({ finale: 'finished' }), zustand([h]));
    return h;
  };

  it('Zeile 1: die App bietet „So belassen“ an', () => {
    const h = gespielt();
    expect(screen.getByTestId(`folgenhinweis-belassen-${h.id}`)).toHaveTextContent('So belassen');
  });

  it('Zeile 3 (Gegenbeispiel): nie „mit einem anderen Team neu besetzen“', () => {
    gespielt();
    expect(screen.queryByRole('button', { name: /neu besetzen/i })).toBeNull();
  });

  // Daniel 17.12.: kein Scheinknopf. Das Werkzeug „Annullieren und neu ansetzen“ liegt in B12b (Bead hf-xos.12, @TM-078).
  it.fails('Zeile 2: die App bietet „Finale annullieren und neu ansetzen“ an (C-FOLGEN-HINWEIS-OHNE-OBERFLAECHE; das Werkzeug kommt mit hf-xos.12 / B12b, @TM-078)', () => {
    gespielt();
    expect(screen.getByRole('button', { name: 'Finale annullieren und neu ansetzen' })).toBeInTheDocument();
  });
});

describe('@TM-075 Ein Folgen-Hinweis ohne Reaktion hält das Turnier nicht auf', () => {
  it('das Finale läuft bereits mit der bestehenden Paarung, der Hinweis bleibt in der Liste (für Olli und Maria)', () => {
    const h = hinweis({ kind: 'started_follow_up', matchId: SPIEL.finale, originTeamId: TEAM.mitte, currentTeamId: TEAM.nord });
    zeige(folgenTurnier({ finale: 'running' }), zustand([h]));
    expect(screen.getByTestId(`folgenhinweis-karte-${h.id}`)).toBeInTheDocument();
    // der Satz „Turnier abschließen ist gesperrt, solange Punkte offen sind“ steht seit 18.12. im Kopf der Ansicht „Offene Punkte“ (OffenePunkteAnsicht.test.tsx)
  });
});

describe('@TM-076 Einen Folgen-Hinweis bewusst so belassen', () => {
  it('„So belassen“ ruft resolve_bracket_notice mit der Kennung und liest danach neu', async () => {
    const h = hinweis({ kind: 'started_follow_up', matchId: SPIEL.finale, originTeamId: TEAM.mitte, currentTeamId: TEAM.nord });
    const state = zustand([h]);
    zeige(folgenTurnier({ finale: 'running' }), state);
    fireEvent.click(screen.getByTestId(`folgenhinweis-belassen-${h.id}`));
    await waitFor(() => expect(resolve).toHaveBeenCalledWith({}, h.id));
    await waitFor(() => expect(state.refresh).toHaveBeenCalled());
  });

  it('bei einem geleerten Platz heißt die Taste „Verstanden“ (nicht „So belassen“)', () => {
    const h = hinweis({ kind: 'released', matchId: SPIEL.finale, currentTeamId: TEAM.nord });
    zeige(turnierMitOffenerSeite(), zustand([h]));
    expect(screen.getByTestId(`folgenhinweis-belassen-${h.id}`)).toHaveTextContent('Verstanden');
  });

  it('@TM-183 ist nur eine Zeile unbekannter Art offen, steht nicht „keine offenen Folgen-Hinweise“ da', () => {
    zeige(folgenTurnier({ finale: 'running' }), zustand([], { unbekanntOffen: 1 }));
    expect(screen.queryByTestId('folgenhinweis-leer')).toBeNull();
  });

  it('erledigte Hinweise stehen eingeklappt unter „Erledigt“, ohne Taste', () => {
    const e = hinweis({ kind: 'started_follow_up', matchId: SPIEL.finale, currentTeamId: TEAM.nord, resolvedAt: '2026-12-17T10:05:00Z' });
    zeige(folgenTurnier({ finale: 'running' }), zustand([e]));
    expect(screen.getByTestId('folgenhinweis-leer')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('folgenhinweis-erledigt-umschalter'));
    expect(screen.getByTestId(`folgenhinweis-karte-${e.id}`)).toBeInTheDocument();
    expect(screen.queryByTestId(`folgenhinweis-belassen-${e.id}`)).toBeNull();
  });
});

describe('Gegenfälle: schon erledigt, ohne Verbindung, keine Antwort', () => {
  const offenesFinale = () => hinweis({ kind: 'started_follow_up', matchId: SPIEL.finale, originTeamId: TEAM.mitte, currentTeamId: TEAM.nord });

  it('„nicht mehr zugänglich“ (gone): die Karte wird entfernt, kein Fehlerbild', async () => {
    resolve.mockResolvedValue('gone');
    const h = offenesFinale();
    const state = zustand([h]);
    zeige(folgenTurnier({ finale: 'running' }), state);
    fireEvent.click(screen.getByTestId(`folgenhinweis-belassen-${h.id}`));
    await waitFor(() => expect(state.verwerfe).toHaveBeenCalledWith(h.id));
    expect(screen.queryByTestId('folgenhinweis-meldung')).toBeNull();
  });

  it.each([['alreadyResolved'], ['gone']])('Maria war schneller (%s): kein Fehlerbild, die Liste liest neu', async (antwort) => {
    resolve.mockResolvedValue(antwort);
    const h = offenesFinale();
    const state = zustand([h]);
    zeige(folgenTurnier({ finale: 'running' }), state);
    fireEvent.click(screen.getByTestId(`folgenhinweis-belassen-${h.id}`));
    await waitFor(() => expect(state.refresh).toHaveBeenCalled());
    expect(screen.queryByTestId('folgenhinweis-meldung')).toBeNull();
  });

  it('ohne Netz ist „So belassen“ gesperrt, die Liste nennt „Stand vom Gerät hh:mm“', () => {
    const h = offenesFinale();
    zeige(folgenTurnier({ finale: 'running' }), zustand([h], { online: false, standVom: new Date(2026, 11, 17, 14, 5) }));
    expect(screen.getByTestId(`folgenhinweis-belassen-${h.id}`)).toBeDisabled();
    expect(screen.getByTestId('folgenhinweis-offline')).toHaveTextContent('Erledigen geht nur mit Verbindung.');
    expect(screen.getByTestId('folgenhinweis-offline')).toHaveTextContent('Stand vom Gerät 14:05');
  });

  it('keine Antwort vom Server: Meldung „nicht gespeichert“, der Hinweis bleibt offen', async () => {
    resolve.mockResolvedValue('noAnswer');
    const h = offenesFinale();
    zeige(folgenTurnier({ finale: 'running' }), zustand([h]));
    fireEvent.click(screen.getByTestId(`folgenhinweis-belassen-${h.id}`));
    expect(await screen.findByTestId('folgenhinweis-meldung')).toHaveTextContent('Das hat nicht geklappt');
    expect(screen.getByTestId(`folgenhinweis-karte-${h.id}`)).toBeInTheDocument();
  });
});

describe('Weg zum Spiel und Sprung aus dem Abschluss (@TM-077)', () => {
  it('„Zum Finale“ springt ins Cockpit mit dem Spiel', () => {
    const h = hinweis({ kind: 'started_follow_up', matchId: SPIEL.finale, currentTeamId: TEAM.nord });
    zeige(folgenTurnier({ finale: 'running' }), zustand([h]));
    fireEvent.click(screen.getByTestId(`folgenhinweis-zum-spiel-${h.id}`));
    expect(screen.getByTestId('adresse')).toHaveTextContent(`/tournament/folgen-cup/live?matchId=${SPIEL.finale}`);
  });

  it('@TM-077 der Abschluss führt mit &hinweis=<id> zu genau diesem Hinweis: Karte ist hervorgehoben', () => {
    const a = hinweis({ kind: 'started_follow_up', matchId: SPIEL.finale, currentTeamId: TEAM.nord });
    const b = hinweis({ kind: 'started_follow_up', side: 'B', matchId: SPIEL.platz3, currentTeamId: TEAM.west });
    zeige(folgenTurnier({ finale: 'running' }), zustand([a, b]), b.id);
    expect(screen.getByTestId(`folgenhinweis-karte-${b.id}`)).toHaveAttribute('data-hervorgehoben', 'true');
    expect(screen.getByTestId(`folgenhinweis-karte-${a.id}`)).toHaveAttribute('data-hervorgehoben', 'false');
  });
});

const UNBEKANNT = 'Der Server meldet einen offenen Punkt, den diese App-Version nicht kennt. Lade die App neu.';

describe('@TM-227 offener Folgen-Hinweis einer Art, die diese Fassung nicht kennt', () => {
  const bekannt = () => hinweis({ kind: 'started_follow_up', matchId: SPIEL.finale });

  it('@TM-227 nur unbekannt: der Satz steht da, kein „nichts offen“', () => {
    zeige(folgenTurnier(), zustand([], { unbekanntOffen: 1 }));
    expect(screen.getByTestId('folgenhinweis-unbekannt')).toHaveTextContent(UNBEKANNT);
    expect(screen.queryByTestId('folgenhinweis-leer')).not.toBeInTheDocument();
  });

  it('@TM-227 gemischt: die bekannte Karte bleibt, der Satz steht zusätzlich da', () => {
    const h = bekannt();
    zeige(folgenTurnier({ finale: 'running' }), zustand([h], { unbekanntOffen: 1 }));
    expect(screen.getByTestId(`folgenhinweis-karte-${h.id}`)).toBeInTheDocument();
    expect(screen.getByTestId('folgenhinweis-unbekannt')).toHaveTextContent(UNBEKANNT);
  });

  it('@TM-227 nur bekannt: unverändert ohne den Satz', () => {
    zeige(folgenTurnier({ finale: 'running' }), zustand([bekannt()]));
    expect(screen.queryByText(UNBEKANNT)).not.toBeInTheDocument();
  });
});

