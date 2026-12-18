/**
 * Ansicht „Offene Punkte“ (@TM-110; Daniel 18.12., Variante A): EINE Ansicht mit „Einträge klären (n)“ und „Folgen von Korrekturen (n)“
 * untereinander, am Handy mit Sprungzeile „2 klären · 1 Folge“, ohne Gesamtzahl im Kopf; dazu der Sperr-Hinweis (@TM-075/@TM-077: offene
 * Punkte sperren „Turnier abschließen“, ein Folgen-Hinweis hält das Turnier sonst nicht auf). Echte Texte, echter Seitenrahmen
 * (`DialogSurface`); die Inhalte der beiden Listen sind Attrappen (eigene Tests: KlaerungslisteInhalt, FolgenHinweisInhalt).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.unmock('i18next');
vi.unmock('react-i18next');
import { initRealDeI18n } from '../../../test/realDeI18n';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { review } from '../../../core/match/review/__tests__/reviewFixtures';
import { folgenTurnier, hinweis, SPIEL } from '../../folgenhinweise/__tests__/folgenKit';
import { zustand } from '../../folgenhinweise/__tests__/bracketNoticeFake';
import { berechneZahlen, type OffenePunkteState } from '../useOffenePunkte';
import type { MatchReviewsState } from '../../klaerungsliste/useMatchReviews';

let breite = 360;
vi.mock('../../../hooks/useBreakpoint', () => ({ useBreakpoint: () => ({ isMobile: breite < 768 }) }));
vi.mock('../../klaerungsliste/KlaerungslisteInhalt', () => ({ KlaerungslisteInhalt: () => <div data-testid="klaerungsliste" /> }));
vi.mock('../../folgenhinweise/FolgenHinweisInhalt', () => ({
  FolgenHinweisInhalt: ({ hervorgehoben }: { hervorgehoben?: number }) => <div data-testid="folgenhinweise-liste" data-hervorgehoben={String(hervorgehoben ?? '')} />,
}));
await initRealDeI18n();
const { OffenePunkteAnsicht } = await import('../OffenePunkteAnsicht');

const turnier = folgenTurnier();
const offenerHinweis = () => hinweis({ kind: 'started_follow_up', matchId: SPIEL.finale });

function zustandMit(opts: { eintraege?: number; folgen?: number; klaerenAus?: boolean; folgenAus?: boolean }): OffenePunkteState {
  const klaeren: MatchReviewsState = {
    enabled: !opts.klaerenAus, refresh: vi.fn(() => Promise.resolve()),
    reviews: Array.from({ length: opts.eintraege ?? 0 }, () => review()),
  };
  const folgen = zustand(Array.from({ length: opts.folgen ?? 0 }, offenerHinweis), { enabled: !opts.folgenAus });
  return { enabled: !opts.klaerenAus || !opts.folgenAus, klaeren, folgen, zahlen: berechneZahlen(klaeren, folgen, 0) };
}
function zeige(state: OffenePunkteState, extra: { abschnitt?: 'klaeren' | 'folgen'; hervorgehoben?: number; onSpringe?: (a: 'klaeren' | 'folgen') => void; onClose?: () => void } = {}) {
  return render(
    <MemoryRouter>
      <OffenePunkteAnsicht tournament={turnier} state={state} onClose={extra.onClose ?? vi.fn()} onSpringe={extra.onSpringe ?? vi.fn()}
        {...(extra.abschnitt === undefined ? {} : { abschnitt: extra.abschnitt })} {...(extra.hervorgehoben === undefined ? {} : { hervorgehoben: extra.hervorgehoben })} />
    </MemoryRouter>,
  );
}
beforeEach(() => { breite = 360; });

describe('@TM-110 Folgen-Hinweise und Klärungsliste stehen getrennt und teilen einen Zähler (Ansicht)', () => {
  it('Olli öffnet „Offene Punkte“: „Einträge klären (2)“ und „Folgen von Korrekturen (1)“ stehen untereinander in einer Ansicht', () => {
    zeige(zustandMit({ eintraege: 2, folgen: 1 }));
    const ansicht = screen.getByRole('dialog');
    const klaeren = within(ansicht).getByRole('heading', { name: 'Einträge klären (2)' });
    const folgen = within(ansicht).getByRole('heading', { name: 'Folgen von Korrekturen (1)' });
    expect(klaeren.compareDocumentPosition(folgen) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByTestId('klaerungsliste')).toBeInTheDocument();
    expect(screen.getByTestId('folgenhinweise-liste')).toBeInTheDocument();
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
  });

  it('am Handy führt die Zeile „2 klären · 1 Folge“ direkt zu jedem der beiden Abschnitte', () => {
    const onSpringe = vi.fn();
    zeige(zustandMit({ eintraege: 2, folgen: 1 }), { onSpringe });
    const zeile = screen.getByTestId('offene-punkte-sprungzeile');
    expect(zeile).toHaveTextContent('2 klären · 1 Folge');
    fireEvent.click(within(zeile).getByRole('button', { name: '1 Folge' }));
    expect(onSpringe).toHaveBeenLastCalledWith('folgen');
    fireEvent.click(within(zeile).getByRole('button', { name: '2 klären' }));
    expect(onSpringe).toHaveBeenLastCalledWith('klaeren');
  });

  it('der Sprung rollt den Abschnitt in den Rollbereich (Adresse ?abschnitt=folgen)', () => {
    const rollen = vi.fn();
    Element.prototype.scrollIntoView = rollen;
    zeige(zustandMit({ eintraege: 2, folgen: 1 }), { abschnitt: 'folgen' });
    expect(rollen).toHaveBeenCalledTimes(1);
    expect(rollen.mock.contexts[0]).toBe(screen.getByTestId('offene-punkte-abschnitt-folgen'));
  });

  it('am Laptop steht keine Sprungzeile (beide Abschnitte sind sichtbar)', () => {
    breite = 1280;
    zeige(zustandMit({ eintraege: 2, folgen: 1 }));
    expect(screen.queryByTestId('offene-punkte-sprungzeile')).toBeNull();
  });

  it('die Ansicht wiederholt die Gesamtzahl nicht in ihrem Kopf', () => {
    zeige(zustandMit({ eintraege: 2, folgen: 1 }));
    const kopf = screen.getByTestId('offene-punkte-kopf');
    expect(within(kopf).getByRole('heading', { name: 'Offene Punkte' })).toBeInTheDocument();
    expect(kopf.querySelector('[data-testid^="offene-punkte-zahl"]')).toBeNull();
    expect(screen.getByRole('heading', { name: 'Offene Punkte' })).toHaveTextContent(/^Offene Punkte$/); // keine „3“ neben dem Titel
  });
});

describe('Sperr-Hinweis, Anleitung und Rechte', () => {
  it('@TM-077 offene Punkte: „Turnier abschließen ist gesperrt, solange Punkte offen sind.“', () => {
    zeige(zustandMit({ eintraege: 1, folgen: 1 }));
    expect(screen.getByTestId('offene-punkte-sperre')).toHaveTextContent('Turnier abschließen ist gesperrt, solange Punkte offen sind.');
  });

  it('@TM-075 ein einzelner Folgen-Hinweis sperrt den Abschluss („ein Punkt offen“), die Ansicht öffnet sich auch ohne Klärungsliste', () => {
    zeige(zustandMit({ folgen: 1, klaerenAus: true }));
    expect(screen.getByTestId('offene-punkte-sperre')).toHaveTextContent('Turnier abschließen ist gesperrt, solange ein Punkt offen ist.');
    expect(screen.queryByTestId('offene-punkte-abschnitt-klaeren')).toBeNull();
    expect(screen.getByTestId('offene-punkte-abschnitt-folgen')).toBeInTheDocument();
    expect(screen.queryByTestId('offene-punkte-sprungzeile')).toBeNull(); // ein Abschnitt allein braucht keinen Sprung
  });

  it('nichts offen: der Sperr-Hinweis wird zu „Nichts offen.“, die Anleitung der Abschnitte steht nicht mehr (Sichtkritik Variante A)', () => {
    zeige(zustandMit({}));
    expect(screen.getByTestId('offene-punkte-sperre')).toHaveTextContent(/^Nichts offen\./);
    expect(screen.queryByTestId('offene-punkte-anleitung-klaeren')).toBeNull();
    expect(screen.queryByTestId('offene-punkte-anleitung-folgen')).toBeNull();
    expect(screen.queryByTestId('offene-punkte-sprungzeile')).toBeNull(); // „0 klären · 0 Folgen“ führt nirgends hin
    expect(screen.getByRole('heading', { name: 'Einträge klären (0)' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Folgen von Korrekturen (0)' })).toBeInTheDocument();
  });

  it('mit offenen Punkten steht die Anleitung je Abschnitt', () => {
    zeige(zustandMit({ eintraege: 1, folgen: 1 }));
    expect(screen.getByTestId('offene-punkte-anleitung-klaeren')).toHaveTextContent('Du übernimmst oder verwirfst.');
    expect(screen.getByTestId('offene-punkte-anleitung-folgen')).toHaveTextContent('Eine Korrektur hat spätere Spiele berührt.');
  });

  it('ein Sprung zu einem Folgen-Hinweis (hinweis=5) reicht die Hervorhebung an die Liste und rollt den Abschnitt nicht darüber hinweg', () => {
    const rollen = vi.fn();
    Element.prototype.scrollIntoView = rollen;
    zeige(zustandMit({ eintraege: 1, folgen: 1 }), { abschnitt: 'folgen', hervorgehoben: 5 });
    expect(screen.getByTestId('folgenhinweise-liste')).toHaveAttribute('data-hervorgehoben', '5');
    expect(rollen).not.toHaveBeenCalled();
  });

  it('Schließen: die Taste „Schließen“ (≥ 44 px Vorgabe, data-testid) ruft onClose', () => {
    const onClose = vi.fn();
    zeige(zustandMit({ eintraege: 1 }), { onClose });
    fireEvent.click(screen.getByTestId('offene-punkte-schliessen'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('der Rollbereich hat eine sichtbare Oberkante: der Kopf trägt unten eine Linie', () => {
    zeige(zustandMit({ eintraege: 1 }));
    expect(screen.getByTestId('offene-punkte-kopf').style.borderBottom).toContain('solid');
  });
});
