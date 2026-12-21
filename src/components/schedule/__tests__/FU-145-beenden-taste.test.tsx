/**
 * @FU-145 Bei einem laufenden Spiel heißt die Taste in der Zeile „Beenden“ und ist nur mit vollständigem Ergebnis frei.
 * Je Beispielzeile des Szenariogrundrisses ein Test, die Ebene steht im Titel (Tabelle = Laptop, Karte = Handy).
 */
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

// Echte deutsche Texte prüfen (src/test/realDeI18n.ts).
vi.unmock('i18next');
vi.unmock('react-i18next');
import { initRealDeI18n } from '../../../test/realDeI18n';
await initRealDeI18n();

import type { ScheduledMatch } from '../../../core/generators';
import { teamSlot } from '../../../core/models/matchSlot';
import { testUuid } from '../../../test/testIds';
import { FinalStageSchedule } from '../FinalStageSchedule';
import { zeigeHandyAnsicht, entferneHandyAnsicht } from '../../../test/handyAnsicht';
import { matchOf, viewOf, type Cache } from './scheduleViewFixture';

vi.mock('../../../hooks/useLiveMatches', () => ({ useLiveMatches: () => ({ liveMatches: new Map() }) }));

const NORD = testUuid(1);
const MITTE = testUuid(2);
const HF1 = testUuid(101);
const teams = [{ id: NORD, name: 'FC Nord' }, { id: MITTE, name: 'SG Mitte' }];

/** Die Ansicht der Leitung mit dem Zwischenspeicher des Halbfinales (Status, Stand, Entscheidung). */
const ansicht = (cache: Cache) => ({ teams, view: viewOf([matchOf(halbfinale(), cache)], teams) });

function halbfinale(partial: Partial<ScheduledMatch> = {}): ScheduledMatch {
  const start = new Date('2026-11-14T14:20:00');
  return {
    id: HF1, matchNumber: 11, time: '14:20', field: 1,
    homeTeam: 'ALT', awayTeam: 'ALT', originalTeamA: NORD, originalTeamB: MITTE,
    slotA: teamSlot(NORD), slotB: teamSlot(MITTE),
    label: '1. Halbfinale', phase: 'semifinal', isFinal: true,
    startTime: start, endTime: start, duration: 10,
    ...partial,
  };
}



const tabelleFeld = (seite: 'home' | 'away') => screen.getByTestId<HTMLInputElement>(`match-score-input-${HF1}-${seite}`);
const karteFeld = (seite: 'home' | 'away') => screen.getByTestId<HTMLInputElement>(`final-score-input-${HF1}-${seite}`);
const tasteTabelle = () => screen.getByTestId<HTMLButtonElement>(`match-score-save-${HF1}`);
const tasteKarte = () => screen.getByTestId<HTMLButtonElement>(`final-score-save-${HF1}`);

const rendernLaufend = () => render(
  <FinalStageSchedule
    matches={[halbfinale({ scoreA: 0, scoreB: 0 })]}
    tournament={ansicht({ matchStatus: 'running', scoreA: 0, scoreB: 0 })}
    editable
    canEndRunning
    onScoreChange={vi.fn()}
  />,
);

/** Der Hinweis unter der Taste, falls vorhanden; die Taste verweist per aria-describedby auf ihn. */
const hinweis = (taste: HTMLElement) => document.getElementById(taste.getAttribute('aria-describedby') ?? '');

function pruefeBeschriftung(taste: HTMLElement) {
  expect(taste.textContent).toBe('Beenden');
  expect(taste.getAttribute('aria-label')).toBe('Spiel beenden und Ergebnis eintragen');
}

describe('@FU-145 Taste „Beenden“ in der Zeile eines laufenden Spiels', () => {
  beforeEach(zeigeHandyAnsicht); // jsdom zeigt die Karte nicht von selbst (Medienabfrage)
  afterEach(entferneHandyAnsicht);

  it('@FU-145 Zeile 1, Ebene Tabelle (Laptop), beide Felder leer: „Beenden“ gesperrt, klein „Erst Ergebnis eintragen“', () => {
    rendernLaufend();
    pruefeBeschriftung(tasteTabelle());
    expect(tasteTabelle().disabled).toBe(true);
    expect(hinweis(tasteTabelle())?.textContent).toBe('Erst Ergebnis eintragen');
  });

  it('@FU-145 Zeile 2, Ebene Karte (Handy), nur ein Feld gefüllt: „Beenden“ gesperrt, klein „Erst Ergebnis eintragen“', async () => {
    const user = userEvent.setup();
    rendernLaufend();
    await user.click(karteFeld('home'));
    await user.keyboard('3');
    pruefeBeschriftung(tasteKarte());
    expect(tasteKarte().disabled).toBe(true);
    expect(hinweis(tasteKarte())?.textContent).toBe('Erst Ergebnis eintragen');
  });

  it('@FU-145 Zeile 3, Ebene Tabelle (Laptop), beide gefüllt (3, 1): „Beenden“ frei, kein Hinweis', async () => {
    const user = userEvent.setup();
    rendernLaufend();
    await user.click(tabelleFeld('home'));
    await user.keyboard('3');
    await user.click(tabelleFeld('away'));
    await user.keyboard('1');
    pruefeBeschriftung(tasteTabelle());
    expect(tasteTabelle().disabled).toBe(false);
    expect(tasteTabelle().getAttribute('aria-describedby')).toBeNull();
    expect(screen.queryByTestId(`match-score-save-${HF1}-hint`)).toBeNull();
  });

  it('@FU-145 Zeile 4, Ebene Karte (Handy), beide gefüllt (3, 1): „Beenden“ frei, kein Hinweis', async () => {
    const user = userEvent.setup();
    rendernLaufend();
    await user.click(karteFeld('home'));
    await user.keyboard('3');
    await user.click(karteFeld('away'));
    await user.keyboard('1');
    pruefeBeschriftung(tasteKarte());
    expect(tasteKarte().disabled).toBe(false);
    expect(tasteKarte().getAttribute('aria-describedby')).toBeNull();
    expect(screen.queryByTestId(`final-score-save-${HF1}-hint`)).toBeNull();
  });

  it('@FU-145 Gegenbeispiel: bei einem nicht laufenden Spiel bleibt „Ergebnis speichern“ ohne Hinweis', () => {
    render(<FinalStageSchedule matches={[halbfinale()]} tournament={{ teams }} editable canEndRunning onScoreChange={vi.fn()} />);
    expect(tasteTabelle().textContent).toBe('Ergebnis speichern');
    expect(tasteKarte().textContent).toBe('Ergebnis speichern');
    expect(tasteTabelle().getAttribute('aria-describedby')).toBeNull();
    expect(screen.queryByTestId(`match-score-save-${HF1}-hint`)).toBeNull();
  });
});
