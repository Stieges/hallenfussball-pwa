/**
 * @EK-070 „Endstand und Strafstoßergebnis stehen bei Gleichstand in einem Dialog“ (Record `2026-10-02_ergebnisse-korrigieren`):
 * Halbfinale 1 „FC Nord gegen SG Mitte“ endete 1:1, eingetragen ist 3:4 nach Strafstoßschießen. Dazu @EK-018, @EK-066, @EK-067,
 * @EK-069. Echte DE-Texte.
 */
import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

vi.unmock('i18next');
vi.unmock('react-i18next');

import { initRealDeI18n } from '../../../../test/realDeI18n';
import { CockpitKorrekturDialog, type CockpitKorrekturDialogProps } from '../CockpitKorrekturDialog';

await initRealDeI18n();

function open(props: Partial<CockpitKorrekturDialogProps> = {}) {
  const onWeiter = vi.fn();
  render(
    <CockpitKorrekturDialog matchNumber={11} homeName="FC Nord" awayName="SG Mitte" scoreHome={1} scoreAway={1} penalty={{ a: 3, b: 4 }}
      knockout regel="shootout" beideNichtAngetreten={false} lageGeladen onWeiter={onWeiter} onAbbrechen={vi.fn()} {...props} />,
  );
  return { onWeiter };
}

const feld = (testId: string) => screen.getByTestId<HTMLInputElement>(testId);
const setze = (testId: string, value: string) => { fireEvent.change(feld(testId), { target: { value } }); };
const endstand = (a: string, b: string) => { setze('cockpit-korrektur-home', a); setze('cockpit-korrektur-away', b); };
const schiessen = (a: string, b: string) => { setze('cockpit-korrektur-penalty-home', a); setze('cockpit-korrektur-penalty-away', b); };
const felderDa = () => screen.queryByTestId('cockpit-korrektur-penalty') !== null;
const weiter = () => screen.getByTestId<HTMLButtonElement>('cockpit-korrektur-weiter');
const hinweis = () => screen.queryByTestId('cockpit-korrektur-hint')?.textContent ?? null;

describe('@EK-070 ein Dialog für Endstand und Strafstoßschießen', () => {
  it('@EK-070 die Felder für den Endstand und darunter die für das Strafstoßschießen mit 3 und 4', () => {
    open();
    expect(screen.getByRole('group', { name: 'Endstand' })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Ergebnis des Strafstoßschießens' })).toBeInTheDocument();
    expect(feld('cockpit-korrektur-home')).toHaveValue('1');
    expect(feld('cockpit-korrektur-penalty-home')).toHaveValue('3');
    expect(feld('cockpit-korrektur-penalty-away')).toHaveValue('4');
  });

  it('@EK-070 auf 2:1 verschwinden sie, bei Gleichstand erscheinen sie erneut – mit den getippten Werten', () => {
    const { onWeiter } = open();
    schiessen('5', '3');
    endstand('2', '1');
    expect(felderDa()).toBe(false);
    endstand('2', '2');
    expect(feld('cockpit-korrektur-penalty-home')).toHaveValue('5');
    expect(feld('cockpit-korrektur-penalty-away')).toHaveValue('3');
    fireEvent.click(weiter());
    expect(onWeiter).toHaveBeenCalledExactlyOnceWith(2, 2, { a: 5, b: 3 });
  });

  it('@EK-070 bei einem Gruppenspiel gibt es diese Felder nie', () => {
    const { onWeiter } = open({ knockout: false, penalty: undefined, scoreHome: 2, scoreAway: 1 });
    endstand('1', '1');
    expect(felderDa()).toBe(false);
    fireEvent.click(weiter());
    expect(onWeiter).toHaveBeenCalledExactlyOnceWith(1, 1, undefined);
  });

  it('ohne Gleichstand geht „Weiter“ ohne Strafstoßergebnis', () => {
    const { onWeiter } = open();
    endstand('2', '1');
    expect(hinweis()).toBeNull();
    fireEvent.click(weiter());
    expect(onWeiter).toHaveBeenCalledExactlyOnceWith(2, 1, undefined);
  });

  it('@EK-067 beide nicht angetreten, 0:0: keine Felder; 1:1 hat sie', () => {
    open({ penalty: undefined, scoreHome: 0, scoreAway: 0, beideNichtAngetreten: true });
    expect(felderDa()).toBe(false);
    expect(weiter()).toBeDisabled();
    endstand('1', '1');
    expect(felderDa()).toBe(true);
  });

  it('@EK-069 „weiter 3:4 steht“: „Weiter“ gesperrt, „Ändere das Ergebnis, um zu speichern.“', () => {
    open();
    expect(weiter()).toBeDisabled();
    expect(hinweis()).toBe('Ändere das Ergebnis, um zu speichern.');
  });

  it('@EK-069 „ein Feld leer ist“: gesperrt, „Bitte das Ergebnis des Strafstoßschießens eintragen.“', () => {
    open();
    setze('cockpit-korrektur-penalty-away', '');
    expect(weiter()).toBeDisabled();
    expect(hinweis()).toBe('Bitte das Ergebnis des Strafstoßschießens eintragen.');
  });

  it('@EK-068 3:3 lässt sich nicht speichern: der Satz steht an den Feldern, im Fuß ein kurzer Grund', () => {
    open();
    schiessen('3', '3');
    expect(weiter()).toBeDisabled();
    expect(screen.getByTestId('cockpit-korrektur-penalty-error')).toHaveTextContent('Das Strafstoßschießen braucht einen Sieger – bitte ungleiches Ergebnis eintragen.');
    expect(hinweis()).toBe('Strafstoßschießen: noch kein Sieger.');
  });

  it('@EK-069 @EK-070 der Grund steht einmal im festen Fuß und beschreibt „Weiter“', () => {
    open();
    const grund = screen.getByTestId('cockpit-korrektur-hint');
    expect(screen.getByTestId('dialog-surface-footer')).toContainElement(grund);
    expect(screen.getAllByText('Ändere das Ergebnis, um zu speichern.')).toHaveLength(1);
    expect(weiter()).toHaveAccessibleDescription('Ändere das Ergebnis, um zu speichern.');
    endstand('2', '1');
    expect(screen.queryByTestId('cockpit-korrektur-hint')).toBeNull();
    expect(weiter()).not.toHaveAttribute('aria-describedby');
  });

  it('@EK-067 0:0 ohne geladene Lage: noch keine Felder; 1:1 hat sie sofort', () => {
    open({ penalty: undefined, scoreHome: 0, scoreAway: 0, lageGeladen: false });
    expect(felderDa()).toBe(false);
    endstand('1', '1');
    expect(felderDa()).toBe(true);
  });

  it('ein fehlendes Tor meldet sich vor allem anderen', () => {
    open();
    setze('cockpit-korrektur-home', '');
    expect(weiter()).toBeDisabled();
    expect(hinweis()).toBe('Bitte beide Ergebnisse als ganze Zahl eintragen.');
    expect(felderDa()).toBe(false);
  });

  it('@EK-065 von 1:1 auf 2:2 bleibt 3:4 vorbelegt und speicherbar', () => {
    const { onWeiter } = open();
    endstand('2', '2');
    fireEvent.click(weiter());
    expect(onWeiter).toHaveBeenCalledExactlyOnceWith(2, 2, { a: 3, b: 4 });
  });

  it('@EK-018 neuer Gleichstand ohne bisheriges Ergebnis: „Noch nicht geschossen?“, gesperrt mit Grund', () => {
    open({ penalty: undefined, scoreHome: 2, scoreAway: 1, wiederOeffnen: vi.fn() });
    expect(screen.queryByTestId('cockpit-korrektur-not-shot')).toBeNull();
    endstand('2', '2');
    expect(screen.getByTestId('cockpit-korrektur-not-shot')).toHaveTextContent('Noch nicht geschossen? Öffne das Spiel wieder und lass schießen.');
    expect(weiter()).toBeDisabled();
    expect(hinweis()).toBe('Bitte das Ergebnis des Strafstoßschießens eintragen.');
  });

  it('@EK-018 mit bisherigem Ergebnis kein „Noch nicht geschossen?“; der Regel-Satz nur bei Verlängerung und Golden Goal', () => {
    open({ regel: 'overtime-then-shootout' });
    expect(screen.queryByTestId('cockpit-korrektur-not-shot')).toBeNull();
    expect(screen.getByTestId('cockpit-korrektur-rule')).toHaveTextContent('Fiel in der Verlängerung ein Tor, ändere den Endstand.');
  });

  it('@EK-066 „Wieder öffnen“ nur wo erlaubt und nur mit den Strafstoßfeldern', () => {
    const wiederOeffnen = vi.fn();
    open({ wiederOeffnen });
    fireEvent.click(screen.getByRole('button', { name: 'Wieder öffnen' }));
    expect(wiederOeffnen).toHaveBeenCalledOnce();
    endstand('2', '1');
    expect(screen.queryByRole('button', { name: 'Wieder öffnen' })).toBeNull();
  });

  it('@EK-066 nicht erlaubt: kein „Wieder öffnen“', () => {
    open();
    expect(screen.queryByRole('button', { name: 'Wieder öffnen' })).toBeNull();
  });
});
