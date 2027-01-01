/** @EK-011, @EK-039, @EK-075: die Auswahl der Tore. Gespeichert wird erst mit genug Wahl (hf-9ld9). */
import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

vi.unmock('i18next');
vi.unmock('react-i18next');

import { initRealDeI18n } from '../../../../test/realDeI18n';
import { ScheduleRemovedGoalsPrompt } from '../ScheduleRemovedGoalsPrompt';
import type { TorAngabe, TorWahl } from '../../hooks/scheduleCorrectionTore';

await initRealDeI18n();

const tor = (id: string, nummer?: number, eigentor = false): TorAngabe => ({ id, eigentor, schuetzenTeam: 'SV Süd', minute: '3', ...(nummer === undefined ? {} : { nummer }) });
const wahl = (art: TorWahl['art'], anzahl: number, kandidaten: TorAngabe[], extra: Partial<TorWahl> = {}): TorWahl =>
  ({ teamId: 'n', teamName: 'FC Nord', art, anzahl, kandidaten, ...extra });

function zeige(...wahlen: TorWahl[]) {
  const answer = vi.fn();
  render(<ScheduleRemovedGoalsPrompt prompt={{ kind: 'goals', matchNumber: 1, before: '2:1', after: '1:1', wahl: wahlen }} answerPrompt={answer} />);
  const zeilen = () => screen.getAllByTestId('result-entry-goal-choice');
  const save = () => screen.getByTestId('result-entry-goals-save');
  const gewaehlt = () => JSON.parse(answer.mock.calls[0]?.[0] as string) as { remove: string[]; restore: string[] };
  return { answer, zeilen, save, gewaehlt };
}

describe('@EK-011 Tor wählen', () => {
  it('ohne Wahl gesperrt; die zweite Wahl ersetzt die erste; gesendet wird genau die gewählte', () => {
    const { answer, zeilen, save, gewaehlt } = zeige(wahl('entfaellt', 1, [tor('a', 9), tor('b', 7)]));
    expect(save()).toBeDisabled();
    fireEvent.click(zeilen()[0]);
    fireEvent.click(zeilen()[1]);
    expect(zeilen()[0]).toHaveAttribute('aria-pressed', 'false');
    expect(zeilen()[1]).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(save());
    expect(answer).toHaveBeenCalledTimes(1);
    expect(gewaehlt()).toEqual({ remove: ['b'], restore: [] });
  });

  it('zwei Tore: erst mit zwei gewählten speicherbar', () => {
    const { zeilen, save } = zeige(wahl('entfaellt', 2, [tor('a', 9), tor('b', 7), tor('c', 8)]));
    fireEvent.click(zeilen()[0]);
    expect(save()).toBeDisabled();
    fireEvent.click(zeilen()[2]);
    expect(save()).toBeEnabled();
  });

  it('@EK-039 Eigentor und Tor ohne Rückennummer sind benannt und wählbar', () => {
    const { zeilen } = zeige(wahl('entfaellt', 1, [tor('e', 4, true), tor('o')]));
    expect(zeilen()[0]).toHaveTextContent(/Eigentor/);
    expect(zeilen()[1]).toHaveTextContent('Ohne Nummer');
  });

  it('@EK-011 die Zeile nennt nur Nummer und Minute, das Team steht in der Überschrift; der volle Name bleibt für Vorlesegeräte', () => {
    const { zeilen } = zeige(wahl('entfaellt', 1, [tor('a', 9), tor('o'), tor('e', 4, true), tor('x', undefined, true)]));
    const sichtbar = zeilen().map((zeile) => zeile.textContent);
    expect(sichtbar).toEqual(['#93. Minute', 'Ohne Nummer3. Minute', 'Eigentor SV Süd #43. Minute', 'Eigentor SV Süd3. Minute']);
    expect(zeilen()[0]).toHaveAccessibleName('Tor FC Nord #9, 3. Minute');
    expect(zeilen()[1]).toHaveAccessibleName('Tor FC Nord ohne Nummer, 3. Minute');
    expect(zeilen()[2]).toHaveAccessibleName('Eigentor SV Süd #4, 3. Minute');
  });

  it('@EK-075 zurückholen: „Tor ohne Nummer“ ist eine gültige Wahl, ohne ein Tor zu nennen', () => {
    const { save, gewaehlt, zeilen } = zeige(wahl('zaehlt', 1, [tor('a', 9), tor('b', 7)]));
    expect(save()).toBeDisabled();
    fireEvent.click(zeilen()[0]);
    fireEvent.click(screen.getByTestId('result-entry-goal-unnumbered'));
    expect(zeilen()[0]).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(save());
    expect(gewaehlt()).toEqual({ remove: [], restore: [] });
  });

  it('@EK-075 mehrere zurückholen: „Tor ohne Nummer“ nach voller Wahl wählt das älteste Tor ab, nichts wird still übergangen', () => {
    const { save, gewaehlt, zeilen } = zeige(wahl('zaehlt', 2, [tor('a', 9), tor('b', 7), tor('c', 8)]));
    const ohne = () => screen.getByTestId('result-entry-goal-unnumbered');
    fireEvent.click(zeilen()[0]);
    fireEvent.click(zeilen()[1]);
    fireEvent.click(ohne());
    expect(ohne()).toHaveAttribute('aria-pressed', 'true');
    expect(zeilen().map((zeile) => zeile.getAttribute('aria-pressed'))).toEqual(['false', 'true', 'false']);
    fireEvent.click(save());
    expect(gewaehlt()).toEqual({ remove: [], restore: ['b'] });
  });

  it('beide Teams: gespeichert erst, wenn jede Liste gewählt ist', () => {
    const { zeilen, save } = zeige(wahl('entfaellt', 1, [tor('a', 9), tor('b', 7)]), wahl('entfaellt', 1, [tor('c', 3), tor('d', 4)], { teamId: 's', teamName: 'SV Süd' }));
    fireEvent.click(zeilen()[0]);
    expect(save()).toBeDisabled();
    fireEvent.click(zeilen()[3]);
    expect(save()).toBeEnabled();
  });

  it('„Abbrechen“ antwortet mit null', () => {
    const { answer } = zeige(wahl('entfaellt', 1, [tor('a', 9), tor('b', 7)]));
    fireEvent.click(screen.getByTestId('result-entry-goals-cancel'));
    expect(answer).toHaveBeenCalledWith(null);
  });
});
