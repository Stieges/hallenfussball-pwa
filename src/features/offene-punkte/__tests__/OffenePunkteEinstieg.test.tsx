/**
 * Einstieg „Offene Punkte“ (@TM-110, @FU-131, @FU-132; Daniel 18.12.): der EINE Knopf mit Gesamtzähler im Kopf, nur für die Turnierleitung;
 * die Ansicht öffnet über `?offen=1`, Sprungziele über `&abschnitt=` und `&hinweis=` (URL-ROUTING). Echte deutsche Texte, Abfragen ersetzt
 * (Zustand der Klärungsliste und der Folgen-Hinweise fest), die Ansicht selbst als Attrappe (eigener Test: OffenePunkteAnsicht.test.tsx).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.unmock('i18next');
vi.unmock('react-i18next');
import { initRealDeI18n } from '../../../test/realDeI18n';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { cssVars } from '../../../design-tokens';
import type { Tournament } from '../../../types/tournament';
import type { MatchReview } from '../../../core/match/review/matchReviewTypes';
import { review } from '../../../core/match/review/__tests__/reviewFixtures';
import { folgenTurnier, hinweis, SPIEL } from '../../folgenhinweise/__tests__/folgenKit';
import { zustand } from '../../folgenhinweise/__tests__/bracketNoticeFake';

const klaeren: { enabled: boolean; reviews: MatchReview[] } = { enabled: true, reviews: [] };
let folgen = zustand([]);
// Gerätespeicher (Q4): im Test ein Speicher im Arbeitsspeicher (jsdom-localStorage ist hier nicht beschreibbar)
// @FU-131: je Gerät ein eigener Speicher (Ollis Tablet, Ollis Handy)
const geraete = { tablet: new Map<string, string>(), handy: new Map<string, string>() };
const aktiv: { geraet: keyof typeof geraete } = { geraet: 'tablet' };
// „Offene Punkte“ fragt seit „Weiterkommen festlegen“ das Recht ab
vi.mock('../../auth/hooks/useCan', () => ({ useCan: () => true }));
vi.mock('../../../core/utils/safeStorage', () => ({
  safeLocalStorage: {
    getItem: (k: string) => geraete[aktiv.geraet].get(k) ?? null,
    setItem: (k: string, v: string) => { geraete[aktiv.geraet].set(k, v); },
  },
}));
vi.mock('../../klaerungsliste/useMatchReviews', () => ({ useMatchReviews: () => ({ ...klaeren, refresh: vi.fn() }) }));
vi.mock('../../folgenhinweise/useFolgenHinweise', () => ({ useFolgenHinweise: () => folgen, FOLGEN_POLL_MS: 15_000 }));
vi.mock('../OffenePunkteAnsicht', () => ({
  OffenePunkteAnsicht: ({ abschnitt, hervorgehoben }: { abschnitt?: string; hervorgehoben?: number }) => (
    <div data-testid="ansicht" data-abschnitt={abschnitt ?? ''} data-hervorgehoben={String(hervorgehoben ?? '')} />
  ),
}));
let breite = 1280;
vi.mock('../../../hooks/useBreakpoint', () => ({ useBreakpoint: () => ({ isMobile: breite < 768 }) }));
await initRealDeI18n();
const { OffenePunkteEinstieg } = await import('../OffenePunkteEinstieg');

const turnier: Tournament = folgenTurnier();
const offenerFolgenHinweis = () => hinweis({ kind: 'started_follow_up', matchId: SPIEL.finale });
function Wo() { const l = useLocation(); return <span data-testid="adresse">{l.pathname + l.search}</span>; }
function zeige(pfad = '/tournament/folgen-cup/schedule', variant: 'kopf' | 'cockpit' = 'kopf') {
  return render(<MemoryRouter initialEntries={[pfad]}><OffenePunkteEinstieg tournament={turnier} compact={false} variant={variant} /><Wo /></MemoryRouter>);
}
beforeEach(() => {
  klaeren.enabled = true; klaeren.reviews = []; folgen = zustand([]); breite = 1280;
  geraete.tablet.clear(); geraete.handy.clear(); aktiv.geraet = 'tablet';
});

describe('@TM-110 ein einziger Knopf „Offene Punkte“ mit Gesamtzähler', () => {
  it('1 Folgen-Hinweis und 2 Einträge der Klärungsliste offen: der Knopf zeigt „Offene Punkte“ mit Zähler 3, es gibt keinen zweiten Knopf', () => {
    klaeren.reviews = [review(), review()];
    folgen = zustand([offenerFolgenHinweis()]);
    zeige();
    expect(screen.getByTestId('offene-punkte-knopf')).toHaveTextContent('Offene Punkte3');
    expect(screen.getByTestId('offene-punkte-zaehler')).toHaveTextContent('3');
    expect(screen.getAllByRole('button')).toHaveLength(1);
    expect(screen.getByTestId('offene-punkte-knopf').querySelector('svg rect')).not.toBeNull(); // Klemmbrett (H2), keine drei Striche wie ein Menü
    expect(screen.queryByTestId('klaerungsliste-knopf')).toBeNull();
    expect(screen.queryByTestId('folgenhinweise-knopf')).toBeNull();
  });

  it('der Knopf öffnet die Ansicht über ?offen=1 (Zurück schließt sie: die Adresse trägt den Zustand)', () => {
    klaeren.reviews = [review()];
    zeige();
    fireEvent.click(screen.getByTestId('offene-punkte-knopf'));
    expect(screen.getByTestId('adresse')).toHaveTextContent('/tournament/folgen-cup/schedule?offen=1');
    expect(screen.getByTestId('ansicht')).toHaveAttribute('data-abschnitt', '');
  });

  it('Direktaufruf mit ?offen=1&abschnitt=folgen&hinweis=5 (Sprung aus dem Abschluss) öffnet die Ansicht am Abschnitt, Hinweis 5 hervorgehoben', () => {
    folgen = zustand([offenerFolgenHinweis()]);
    zeige('/tournament/folgen-cup/schedule?offen=1&abschnitt=folgen&hinweis=5');
    expect(screen.getByTestId('ansicht')).toHaveAttribute('data-abschnitt', 'folgen');
    expect(screen.getByTestId('ansicht')).toHaveAttribute('data-hervorgehoben', '5');
  });

  it('alte Adressen werden umgeschrieben: ?klaerung=1 → ?offen=1&abschnitt=klaeren, ?folgen=1&hinweis=5 → ?offen=1&abschnitt=folgen&hinweis=5', () => {
    klaeren.reviews = [review()];
    zeige('/tournament/folgen-cup/live?klaerung=1');
    expect(screen.getByTestId('adresse')).toHaveTextContent('/tournament/folgen-cup/live?offen=1&abschnitt=klaeren');
    expect(screen.getByTestId('ansicht')).toHaveAttribute('data-abschnitt', 'klaeren');
    zeige('/tournament/folgen-cup/schedule?folgen=1&hinweis=5');
    expect(screen.getAllByTestId('adresse')[1]).toHaveTextContent('/tournament/folgen-cup/schedule?hinweis=5&offen=1&abschnitt=folgen');
  });

  it('Gegenbeispiel Tom (kein Recht an beiden Listen): kein Knopf, keine Ansicht, auch mit ?offen=1', () => {
    klaeren.enabled = false;
    klaeren.reviews = [review()];
    folgen = zustand([offenerFolgenHinweis()], { enabled: false });
    zeige('/tournament/folgen-cup/live?offen=1');
    expect(screen.queryByTestId('offene-punkte-knopf')).toBeNull();
    expect(screen.queryByTestId('ansicht')).toBeNull();
  });

  it('ohne die Hälfte der Rechte zählt nur die sichtbare Liste (Spielleitung ohne Turnierleitung: nur Einträge)', () => {
    klaeren.reviews = [review(), review()];
    folgen = zustand([offenerFolgenHinweis()], { enabled: false });
    zeige();
    expect(screen.getByTestId('offene-punkte-zaehler')).toHaveTextContent('2');
  });

  it('nichts offen: in der Verwaltung ein ruhiger Knopf mit Haken ohne Zahl, zu öffnen wie sonst', () => {
    klaeren.reviews = [review({ decision: { type: 'REVIEW_DISCARD', eventId: 'd', at: 1, by: 'Olli' } })];
    folgen = zustand([{ ...offenerFolgenHinweis(), resolvedAt: '2026-12-17T10:05:00Z' }]);
    zeige();
    const knopf = screen.getByTestId('offene-punkte-knopf');
    expect(knopf).toHaveTextContent(/^Offene Punkte$/);
    expect(knopf).toHaveAccessibleName('Offene Punkte: keine');
    expect(screen.queryByTestId('offene-punkte-zaehler')).toBeNull();
    fireEvent.click(knopf);
    expect(screen.getByTestId('ansicht')).toBeInTheDocument();
  });
});

describe('@FU-131 Ein angesehener Hinweis zählt auf diesem Gerät nicht mehr', () => {
  it('der Knopf zählt 1 offenen Fall und 1 Hinweis (2); nach dem Ansehen auf dem Tablet nur noch den Fall (1), auf dem Handy weiter 2', () => {
    klaeren.reviews = [review({ eventId: 'fall-1' }), review({ eventId: 'hinweis-abpfiff', kind: 'notice' })];
    const vorher = zeige();
    expect(screen.getByTestId('offene-punkte-zaehler')).toHaveTextContent('2');
    vorher.unmount();
    zeige('/tournament/folgen-cup/schedule?offen=1').unmount(); // Olli öffnet die Ansicht auf dem Tablet und sieht den Hinweis an
    const tablet = zeige();
    expect(screen.getByTestId('offene-punkte-zaehler')).toHaveTextContent('1');
    tablet.unmount();
    aktiv.geraet = 'handy';
    zeige();
    expect(screen.getByTestId('offene-punkte-zaehler')).toHaveTextContent('2');
  });

  it('nur ein Hinweis: der Knopf zählt ihn (1); nach dem Ansehen steht nur noch der ruhige Knopf ohne Zahl', () => {
    klaeren.reviews = [review({ eventId: 'hinweis-1', kind: 'notice' })];
    zeige().unmount();
    zeige('/tournament/folgen-cup/schedule?offen=1').unmount();
    zeige();
    expect(screen.queryByTestId('offene-punkte-zaehler')).toBeNull();
  });

  it('Gegenbeispiel: ein neuer Hinweis nach dem Ansehen zählt wieder', () => {
    klaeren.reviews = [review({ eventId: 'hinweis-1', kind: 'notice' })];
    zeige('/tournament/folgen-cup/schedule?offen=1').unmount();
    klaeren.reviews = [review({ eventId: 'hinweis-1', kind: 'notice' }), review({ eventId: 'hinweis-2', kind: 'notice' })];
    zeige();
    expect(screen.getByTestId('offene-punkte-zaehler')).toHaveTextContent('1');
  });
});

describe('@FU-132 Im Cockpit-Vollbild erreicht die Turnierleitung die offenen Punkte, ohne dass es stört', () => {
  it('2 offene Fälle: kleiner Knopf mit Zähler 2 im Cockpit-Kopf, ruhiger Ton, keine Animation, öffnet die Ansicht', () => {
    klaeren.reviews = [review(), review()];
    zeige('/tournament/folgen-cup/live', 'cockpit');
    const knopf = screen.getByTestId('offene-punkte-knopf-cockpit');
    expect(knopf).toHaveTextContent('Offene Punkte2');
    expect(knopf).toHaveAttribute('data-ton', 'neutral');
    expect(['', 'none']).toContain(getComputedStyle(knopf).animationName); // keine Animation (ruhig)
    expect(knopf.style.minHeight).toBe(cssVars.touchTargets.minimum); // Touch-Ziel ≥ 44 px auch im Cockpit
    fireEvent.click(knopf);
    expect(screen.getByTestId('adresse')).toHaveTextContent('/tournament/folgen-cup/live?offen=1');
  });

  it('am Handy nur Symbol und Zähler, die Beschriftung steht im Namen für Vorlesehilfen', () => {
    breite = 360;
    klaeren.reviews = [review(), review()];
    zeige('/tournament/folgen-cup/live', 'cockpit');
    const knopf = screen.getByTestId('offene-punkte-knopf-cockpit');
    expect(knopf).toHaveTextContent(/^2$/);
    expect(knopf).toHaveAccessibleName('Offene Punkte: 2');
  });

  it('Folgen-Hinweise zählen im Cockpit mit (1 Fall + 1 Folge = 2), ungesehene Hinweise der Klärungsliste nicht', () => {
    klaeren.reviews = [review(), review({ kind: 'notice', eventId: 'h-neu' })];
    folgen = zustand([offenerFolgenHinweis()]);
    zeige('/tournament/folgen-cup/live', 'cockpit');
    expect(screen.getByTestId('offene-punkte-zaehler')).toHaveTextContent('2');
  });

  it('Gegenbeispiel: ohne offene Punkte (nur Hinweise) zeigt der Cockpit-Kopf keinen Knopf; Helfer sieht ihn nie', () => {
    klaeren.reviews = [review({ kind: 'notice', eventId: 'h-neu' })];
    const nurHinweis = zeige('/tournament/folgen-cup/live', 'cockpit');
    expect(screen.queryByTestId('offene-punkte-knopf-cockpit')).toBeNull();
    nurHinweis.unmount();
    klaeren.enabled = false;
    klaeren.reviews = [review()];
    folgen = zustand([offenerFolgenHinweis()], { enabled: false });
    zeige('/tournament/folgen-cup/live', 'cockpit');
    expect(screen.queryByTestId('offene-punkte-knopf-cockpit')).toBeNull();
  });
});

describe('@FU-131 @FU-148 @FU-149 der Knopf zählt wie die Liste (hf-gi8h)', () => {
  const tor = () => review({ eventId: 'tor', kind: 'notice', receivedAt: 10_000 });
  const ruecknahme = (receivedAt = 10_000) =>
    review({ eventId: 'weg', kind: 'notice', receivedAt, entry: { type: 'RETRACT', teamId: null, targetId: 'tor' } });
  const nummer = () =>
    review({ eventId: 'nr', kind: 'notice', receivedAt: 10_000, entry: { type: 'AMEND', teamId: null, targetId: 'tor' } });

  it('Tor und Rücknahme, zusammen angekommen: kein Zähler', () => {
    klaeren.reviews = [tor(), ruecknahme()];
    zeige();
    expect(screen.queryByTestId('offene-punkte-zaehler')).toBeNull();
  });

  it('Tor und Nummer: 1', () => {
    klaeren.reviews = [tor(), nummer()];
    zeige();
    expect(screen.getByTestId('offene-punkte-zaehler')).toHaveTextContent('1');
  });

  it('nur die Rücknahme: 1', () => {
    klaeren.reviews = [ruecknahme()];
    zeige();
    expect(screen.getByTestId('offene-punkte-zaehler')).toHaveTextContent('1');
  });

  it('Tor gesehen (0), eine Minute später kommt die Rücknahme: 1, nach dem Öffnen wieder 0', () => {
    klaeren.reviews = [tor()];
    zeige('/tournament/folgen-cup/schedule?offen=1').unmount();
    const gesehen = zeige();
    expect(screen.queryByTestId('offene-punkte-zaehler')).toBeNull();
    gesehen.unmount();
    klaeren.reviews = [tor(), ruecknahme(70_000)];
    const danach = zeige();
    expect(screen.getByTestId('offene-punkte-zaehler')).toHaveTextContent('1');
    danach.unmount();
    zeige('/tournament/folgen-cup/schedule?offen=1').unmount();
    zeige();
    expect(screen.queryByTestId('offene-punkte-zaehler')).toBeNull();
  });
});
