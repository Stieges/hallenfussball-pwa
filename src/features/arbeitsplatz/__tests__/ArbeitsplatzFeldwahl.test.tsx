/**
 * Der Feld-Umschalter des Arbeitsplatzes (Ebene „UI“), aus dem Gherkin von @AB-034, @AB-035 und @AB-045
 * (docs/anforderungen/2026-12-03_arbeitsplatz-aufbau-und-wege.md). Echte Texte; die Stände kommen als Eingabe.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { initRealDeI18n } from '../../../test/realDeI18n';
import type { FeldStand } from '../model/feldStaende';
import { ArbeitsplatzFeldwahl } from '../ArbeitsplatzFeldwahl';

vi.unmock('i18next');
vi.unmock('react-i18next');
beforeAll(async () => { await initRealDeI18n(); });

const laeuft = (feld: number, heim: number, gast: number, rest: string | null): FeldStand => ({ feld, laeuft: true, tore: { heim, gast }, rest });
const steht = (feld: number): FeldStand => ({ feld, laeuft: false, tore: null, rest: null });

function zeige(staende: FeldStand[], gewaehlt: number, onWaehle = vi.fn()): ReturnType<typeof vi.fn> {
  render(<ArbeitsplatzFeldwahl staende={staende} gewaehlt={gewaehlt} onWaehle={onWaehle} />);
  return onWaehle;
}

describe('@AB-034 Der Feld-Umschalter erscheint nur bei zwei oder mehr Feldern und nennt je Feld den Stand [UI]', () => {
  it('@AB-034 Zeile 1 [UI] ein Feld: oben steht kein Umschalter', () => {
    zeige([laeuft(1, 1, 0, '4:10')], 1);
    expect(screen.queryByTestId('arbeitsplatz-felder')).toBeNull();
  });

  it('@AB-034 Zeile 2 [UI] auf Feld 1 läuft Spiel 11 mit 1 : 0 bei 4:10 Restzeit, auf Feld 2 steht Spiel 12 bereit: „Feld 1“ mit „1 : 0“ und der Restzeit, „Feld 2“ mit „zwischen den Spielen“', () => {
    zeige([laeuft(1, 1, 0, '4:10'), steht(2)], 1);
    expect(screen.getByTestId('arbeitsplatz-felder-1')).toHaveTextContent('Feld 1');
    expect(screen.getByTestId('arbeitsplatz-felder-1')).toHaveTextContent('1 : 0 · 4:10');
    expect(screen.getByTestId('arbeitsplatz-felder-2')).toHaveTextContent('Feld 2');
    expect(screen.getByTestId('arbeitsplatz-felder-2')).toHaveTextContent('zwischen den Spielen');
  });

  it('@AB-034 Zeile 3 [UI] auf beiden Feldern läuft ein Spiel: jede Taste zeigt Stand und Restzeit ihres Felds, die aktuelle ist markiert', () => {
    zeige([laeuft(1, 2, 1, '5:00'), laeuft(2, 1, 0, '8:00')], 2);
    expect(screen.getByTestId('arbeitsplatz-felder-1')).toHaveTextContent('2 : 1 · 5:00');
    expect(screen.getByTestId('arbeitsplatz-felder-2')).toHaveTextContent('1 : 0 · 8:00');
    expect(screen.getByTestId('arbeitsplatz-felder-2')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('arbeitsplatz-felder-1')).toHaveAttribute('aria-pressed', 'false');
  });

  it('Zusatz (ohne Kennung) [UI] zu @AB-034 Zeile 3 (Plan 4.5): genau ein Knopf gedrückt, keine Gruppen- oder Reiter-Rolle, der Name nennt Feld, Stand und Restzeit', () => {
    zeige([laeuft(1, 2, 1, '5:00'), laeuft(2, 1, 0, '8:00')], 2);
    expect(document.querySelectorAll('[aria-pressed="true"]')).toHaveLength(1);
    expect(screen.queryByRole('radiogroup')).toBeNull();
    expect(screen.queryByRole('tablist')).toBeNull();
    const name = screen.getByTestId('arbeitsplatz-felder-2').getAttribute('aria-label') ?? '';
    expect(name).toMatch(/Feld 2/);
    expect(name).toMatch(/1 zu 0/);
    expect(name).toMatch(/8:00/);
  });
});

describe('@AB-045 Läuft ein Spiel, das Gerät kennt den Stand aber noch nicht [UI]', () => {
  it('Zusatz (ohne Kennung) [UI] zu @AB-045: auf dem Feld läuft laut Turnier ein Spiel, der Stand fehlt: ein Platzhalter „–“, nie „zwischen den Spielen“', () => {
    zeige([{ feld: 1, laeuft: true, tore: null, rest: null }, steht(2)], 1);
    expect(screen.getByTestId('arbeitsplatz-felder-1')).toHaveTextContent('–');
    expect(screen.getByTestId('arbeitsplatz-felder-1')).not.toHaveTextContent('zwischen den Spielen');
    expect(screen.getByTestId('arbeitsplatz-felder-2')).toHaveTextContent('zwischen den Spielen');
  });
});

describe('@AB-035 Das gezeigte Feld steht in der Adresse und gilt nur für dieses Gerät [UI]', () => {
  it('@AB-035 [UI] ein Tipp auf „Feld 2“ meldet genau dieses Feld; sonst geschieht nichts', () => {
    const wahl = zeige([laeuft(1, 2, 1, '5:00'), laeuft(2, 1, 0, '8:00')], 1);
    fireEvent.click(screen.getByTestId('arbeitsplatz-felder-2'));
    expect(wahl).toHaveBeenCalledTimes(1);
    expect(wahl).toHaveBeenCalledWith(2);
  });
});

describe('@AB-045 Kein Feld zeigt „0 : 0“ oder „00:00“ für ein Spiel, das nicht läuft [UI]', () => {
  it('@AB-045 Rest [UI] Felder ohne laufendes Spiel: „zwischen den Spielen“, nie „0 : 0“ oder „00:00“', () => {
    zeige([steht(1), steht(2)], 1);
    expect(screen.getByTestId('arbeitsplatz-felder').textContent).not.toMatch(/0\s*:\s*0|00:00/);
    expect(screen.getByTestId('arbeitsplatz-felder-1')).toHaveTextContent('zwischen den Spielen');
  });

  it('Zusatz (ohne Kennung) [UI] zu @AB-045 Rest: läuft ein Spiel, die Engine-Sicht fehlt noch: der Stand steht da, statt der Restzeit ein Strich, nie „00:00“', () => {
    zeige([laeuft(1, 1, 0, null), steht(2)], 1);
    expect(screen.getByTestId('arbeitsplatz-felder-1')).toHaveTextContent('1 : 0 · –');
    expect(screen.getByTestId('arbeitsplatz-felder').textContent).not.toMatch(/00:00/);
  });
});
