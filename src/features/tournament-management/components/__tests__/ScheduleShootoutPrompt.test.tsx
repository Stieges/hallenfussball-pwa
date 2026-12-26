/**
 * A-25a T2-UI (a): Abfrage des Strafstoßergebnisses in der Schnelleingabe, echte DE-Texte.
 * Gherkin @FU-094: „Wenn Olli im Spielplan 2:2 für das Halbfinale 1 einträgt, dann fragt die App zusätzlich nach dem
 * Ergebnis des Strafstoßschießens … nach der Eingabe ‚4:3 für das Heimteam‘ … Aber ohne Angabe des Strafstoßergebnisses
 * speichert die App das Unentschieden nicht.“
 */
import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render } from '@testing-library/react';

vi.unmock('i18next');
vi.unmock('react-i18next');

import { initRealDeI18n } from '../../../../test/realDeI18n';
import { ScheduleResultEntryPrompt } from '../ScheduleResultEntryPrompt';
import type { ResultEntryPrompt } from '../../hooks/useScheduleResultEntry';
import { cssVars } from '../../../../design-tokens';
import { CockpitKorrekturDialog } from '../CockpitKorrekturDialog';

await initRealDeI18n();

const shootoutPrompt = { kind: 'shootout' as const, matchNumber: 11, score: '2:2', homeName: 'Heimteam', awayName: 'Auswärtsteam' };

function open(answer = vi.fn()) {
  const view = render(<ScheduleResultEntryPrompt prompt={shootoutPrompt} answerPrompt={answer} />);
  const save = view.getByTestId('result-entry-shootout-save') as HTMLButtonElement;
  const type = (home: string, away: string) => {
    fireEvent.change(view.getByTestId('result-entry-shootout-home'), { target: { value: home } });
    fireEvent.change(view.getByTestId('result-entry-shootout-away'), { target: { value: away } });
  };
  return { view, save, type, answer };
}

describe('ScheduleResultEntryPrompt – Strafstoßschießen (@FU-094)', () => {
  it('@FU-094 @FU-154 fragt zusätzlich nach dem Ergebnis: „Es fehlt ein Sieger“ mit Stand und beiden Teams', () => {
    const { view } = open();
    expect(view.getByRole('dialog', { name: 'Es fehlt ein Sieger' })).toBeTruthy();
    expect(view.getByText('Spiel 11 endete 2:2. Trag das Ergebnis des Strafstoßschießens ein.')).toBeTruthy();
    expect(view.queryByText(/wer hat/)).toBeNull();
    expect(view.getByText('Heimteam')).toBeTruthy();
    expect(view.getByText('Auswärtsteam')).toBeTruthy();
  });

  it('@FU-094 ohne Angabe speichert die App das Unentschieden nicht: „Ergebnis speichern“ gesperrt, Hinweis nennt den Grund', () => {
    const { view, save, answer } = open();
    expect(save.disabled).toBe(true);
    expect(view.getByTestId('result-entry-shootout-hint').textContent).toBe('Bitte das Ergebnis des Strafstoßschießens eintragen.');
    fireEvent.click(save);
    expect(answer).not.toHaveBeenCalled();
  });

  it('@FU-094 Gegenbeispiel: gleicher Strafstoß-Stand 3:3 → gesperrt, Hinweis „braucht einen Sieger“', () => {
    const { view, save, type, answer } = open();
    type('3', '3');
    expect(save.disabled).toBe(true);
    expect(view.getByTestId('result-entry-shootout-hint').textContent).toBe('Das Strafstoßschießen braucht einen Sieger – bitte ungleiches Ergebnis eintragen.');
    fireEvent.click(save);
    expect(answer).not.toHaveBeenCalled();
  });

  it('@FU-094 nach „4:3 für das Heimteam“ wird gespeichert (Antwort 4:3)', () => {
    const { view, save, type, answer } = open();
    type('4', '3');
    expect(save.disabled).toBe(false);
    expect(view.queryByTestId('result-entry-shootout-hint')).toBeNull();
    fireEvent.click(save);
    expect(answer).toHaveBeenCalledWith('4:3');
  });

  it('@FU-094 Gegenbeispiel: Eingabe nur für ein Team bleibt gesperrt', () => {
    const { view, save } = open();
    fireEvent.change(view.getByTestId('result-entry-shootout-home'), { target: { value: '4' } });
    expect(save.disabled).toBe(true);
  });

  it('Abbrechen → nichts gespeichert (null)', () => {
    const { view, answer } = open();
    fireEvent.click(view.getByTestId('result-entry-shootout-cancel'));
    expect(answer).toHaveBeenCalledWith(null);
  });

  it('Haupttaste „Ergebnis speichern“ mindestens touchTargets.primary hoch, Eingaben mit Schrift fontSizes.lg (≥ 16 px)', () => {
    const { view, save } = open();
    expect(save.textContent).toBe('Ergebnis speichern');
    expect(save.style.minHeight).toBe(cssVars.touchTargets.primary);
    expect((view.getByTestId('result-entry-shootout-home') as HTMLInputElement).style.fontSize).toBe(cssVars.fontSizes.lg);
    expect((view.getByTestId('result-entry-shootout-away') as HTMLInputElement).style.fontSize).toBe(cssVars.fontSizes.lg);
  });
});

/**
 * @EK-018 in der Korrektur: Die Abfrage setzt nicht voraus, dass schon geschossen wurde. Wortlaut je Fall: Wieder öffnen möglich /
 * nicht möglich / Ergebnis schon vorhanden / Regel mit Verlängerung oder Golden Goal.
 */
describe('Strafstoß-Abfrage in der Korrektur (@EK-018)', () => {
  type Korrektur = NonNullable<Extract<ResultEntryPrompt, { kind: 'shootout' }>['korrektur']>;
  const korrigiere = (korrektur: Partial<Korrektur>) => render(
    <ScheduleResultEntryPrompt
      prompt={{ ...shootoutPrompt, matchNumber: 1, korrektur: { regel: 'shootout', wiederOeffnenErlaubt: false, zurueckMoeglich: false, ...korrektur } }}
      answerPrompt={vi.fn()}
    />,
  );
  const oeffnenSatz = 'Noch nicht geschossen? Öffne das Spiel wieder und lass schießen.';
  const nachholenSatz = 'Noch nicht geschossen? Hol das Strafstoßschießen nach und trag das Ergebnis dann hier ein.';
  const ohneSieger = (view: ReturnType<typeof render>) => {
    expect(view.getByRole('dialog', { name: 'Es fehlt ein Sieger' })).toBeTruthy();
    expect(view.getByText('Spiel 1 steht jetzt 2:2. Trag das Ergebnis des Strafstoßschießens ein.')).toBeTruthy();
    expect(view.queryByText(/wer hat das/)).toBeNull();
    expect(view.queryByTestId('result-entry-shootout-hint')).toBeNull();
    expect((view.getByTestId('result-entry-shootout-save') as HTMLButtonElement).disabled).toBe(true);
  };

  it('@EK-018 „Wieder öffnen“ angeboten: „Es fehlt ein Sieger“ und der Hinweis, das Spiel wieder zu öffnen', () => {
    const view = korrigiere({ wiederOeffnenErlaubt: true });
    ohneSieger(view);
    expect(view.getByText(oeffnenSatz)).toBeTruthy();
    expect(view.queryByText(nachholenSatz)).toBeNull();
    expect(view.queryByTestId('result-entry-shootout-rule')).toBeNull();
  });

  it('@EK-018 „Wieder öffnen“ nicht angeboten: Strafstoßschießen nachholen und hier eintragen', () => {
    const view = korrigiere({});
    ohneSieger(view);
    expect(view.getByText(nachholenSatz)).toBeTruthy();
    expect(view.queryByText(oeffnenSatz)).toBeNull();
  });

  it('@EK-065 Ergebnis schon vorhanden: fragt, ob es noch stimmt, ohne „Noch nicht geschossen?“', () => {
    const view = korrigiere({ vorbelegt: { home: 4, away: 3 }, wiederOeffnenErlaubt: true });
    expect(view.getByRole('dialog', { name: 'Ergebnis des Strafstoßschießens' })).toBeTruthy();
    expect(view.getByText('Spiel 1 steht jetzt 2:2. Stimmt das Ergebnis des Strafstoßschießens noch?')).toBeTruthy();
    expect(view.queryByText(/Noch nicht geschossen/)).toBeNull();
    expect((view.getByTestId('result-entry-shootout-save') as HTMLButtonElement).disabled).toBe(false);
  });

  it.each([
    ['overtime-then-shootout', 'Fiel in der Verlängerung ein Tor, ändere den Endstand.'],
    ['goldenGoal', 'Fiel ein Golden Goal, ändere den Endstand.'],
  ] as const)('@EK-018 Regel %s: kurzer Hinweis auf den Endstand, „Noch nicht geschossen?“ genauso', (regel, satz) => {
    const view = korrigiere({ regel });
    ohneSieger(view);
    expect(view.getByTestId('result-entry-shootout-rule').textContent).toBe(satz);
    expect(view.getByText(nachholenSatz)).toBeTruthy();
  });

  it('@EK-018 Gegenbeispiel: gleiches Strafstoßergebnis in der Korrektur → Fehlertext bleibt', () => {
    const view = korrigiere({});
    fireEvent.change(view.getByTestId('result-entry-shootout-home'), { target: { value: '3' } });
    fireEvent.change(view.getByTestId('result-entry-shootout-away'), { target: { value: '3' } });
    expect(view.getByTestId('result-entry-shootout-hint').textContent).toBe('Das Strafstoßschießen braucht einen Sieger – bitte ungleiches Ergebnis eintragen.');
  });
});

/** @FU-154: „die Haupttaste steht am Handy allein in der unteren Zeile“. */
describe('Haupttaste der Strafstoß-Abfrage (@FU-154)', () => {
  const breite = (px: number) => { Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: px }); };

  it.each([['am Handy (390 px) allein in ihrer Zeile', 390, '100%'], ['am Laptop (1440 px) nicht erzwungen', 1440, 'auto']])('@FU-154 %s', (_wo, px, basis) => {
    const vorher = window.innerWidth;
    breite(px);
    const { save } = open();
    expect(save.style.flexBasis).toBe(basis);
    breite(vorher);
  });
});

/** @EK-069: Endstand unverändert, also muss sich das Strafstoßergebnis ändern. Halbfinale 1 1:1, 3:4 i. E. */
describe('Nur das Strafstoßergebnis korrigieren (@EK-069)', () => {
  const nurSchiessen = () => {
    const view = render(
      <ScheduleResultEntryPrompt
        prompt={{ ...shootoutPrompt, score: '1:1', korrektur: { regel: 'shootout', wiederOeffnenErlaubt: false, vorbelegt: { home: 3, away: 4 }, endstandUnveraendert: true } }}
        answerPrompt={vi.fn()}
      />,
    );
    const weiter = view.getByTestId('result-entry-shootout-save') as HTMLButtonElement;
    const setze = (seite: 'home' | 'away', value: string) => { fireEvent.change(view.getByTestId(`result-entry-shootout-${seite}`), { target: { value } }); };
    const hinweis = () => view.queryByTestId('result-entry-shootout-hint')?.textContent ?? null;
    return { view, weiter, setze, hinweis };
  };

  it('@EK-069 der Satz fragt nicht, ob das Ergebnis noch stimmt', () => {
    const { view } = nurSchiessen();
    expect(view.getByText('Spiel 11 endete 1:1. Ändere hier das Ergebnis des Strafstoßschießens.')).toBeTruthy();
    expect(view.queryByText(/Stimmt das Ergebnis/)).toBeNull();
  });

  it('@EK-069 „weiter 3:4 steht“: „Weiter“ gesperrt, „Ändere das Ergebnis, um zu speichern.“', () => {
    const { weiter, hinweis } = nurSchiessen();
    expect(weiter.disabled).toBe(true);
    expect(hinweis()).toBe('Ändere das Ergebnis, um zu speichern.');
  });

  it('@EK-069 „ein Feld leer ist“: „Weiter“ gesperrt, „Bitte das Ergebnis des Strafstoßschießens eintragen.“', () => {
    const { weiter, setze, hinweis } = nurSchiessen();
    setze('away', '');
    expect(weiter.disabled).toBe(true);
    expect(hinweis()).toBe('Bitte das Ergebnis des Strafstoßschießens eintragen.');
  });

  it('@EK-068 Gegenbeispiel: 3:3 ist nicht speicherbar', () => {
    const { weiter, setze, hinweis } = nurSchiessen();
    setze('away', '3');
    expect(weiter.disabled).toBe(true);
    expect(hinweis()).toContain('braucht einen Sieger');
  });

  it('@EK-069 geändert auf 4:3: „Weiter“ frei, kein Hinweis', () => {
    const { weiter, setze, hinweis } = nurSchiessen();
    setze('home', '4');
    setze('away', '3');
    expect(weiter.disabled).toBe(false);
    expect(hinweis()).toBeNull();
  });
});

/** @EK-068: Schritt 1 nennt das Strafstoßergebnis und lässt ohne Änderung am Endstand weiter. */
describe('Schritt 1 der Korrektur (@EK-068)', () => {
  const schritt1 = (penalty?: { a: number; b: number }) => render(
    <CockpitKorrekturDialog matchNumber={11} homeName="FC Nord" awayName="SG Mitte" scoreHome={1} scoreAway={1} penalty={penalty} onWeiter={vi.fn()} onAbbrechen={vi.fn()} />,
  );

  it('@EK-068 mit Strafstoßergebnis: „1:1 (3:4 i. E.)“, „Weiter“ frei', () => {
    const view = schritt1({ a: 3, b: 4 });
    expect(view.getByTestId('cockpit-korrektur-dialog').textContent).toContain('FC Nord 1:1 (3:4 i. E.) SG Mitte');
    expect((view.getByTestId('cockpit-korrektur-weiter') as HTMLButtonElement).disabled).toBe(false);
    expect(view.queryByTestId('cockpit-korrektur-hint')).toBeNull();
  });

  it('@EK-068 Gegenbeispiel: ein leeres Endstand-Feld sperrt auch mit Strafstoßergebnis', () => {
    const view = schritt1({ a: 3, b: 4 });
    fireEvent.change(view.getByTestId('cockpit-korrektur-home'), { target: { value: '' } });
    expect((view.getByTestId('cockpit-korrektur-weiter') as HTMLButtonElement).disabled).toBe(true);
  });

  it('@EK-068 Gegenbeispiel: ohne Strafstoßergebnis bleibt „Weiter“ ohne Änderung gesperrt', () => {
    const view = schritt1();
    expect((view.getByTestId('cockpit-korrektur-weiter') as HTMLButtonElement).disabled).toBe(true);
    expect(view.getByTestId('cockpit-korrektur-dialog').textContent).not.toContain('i. E.');
  });
});
