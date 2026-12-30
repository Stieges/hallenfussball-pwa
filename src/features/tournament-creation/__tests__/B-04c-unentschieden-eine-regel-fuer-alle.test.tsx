/**
 * Kasten „Bei Unentschieden“ (@W2A-007, @W2A-039; Befund C-WIZ-UNENTSCHIEDEN-BOX-UNKLAR):
 * eine Regel für alle K.-o.-Spiele, je Runde nur auf Wunsch abweichend. Abweichungen sind immer sichtbar.
 * Texte: die Testumgebung liefert „namensraum:schlüssel“ zurück, deshalb wird auf das Ende geprüft.
 */
import { useEffect, useState } from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { FinalsTiebreaker } from '../components/FinalsTiebreaker';
import { resolveTiebreakMode } from '../../../core/match/tiebreakDecision';
import type { FinalsConfig, Tournament } from '../../../types/tournament';

let gespeichert: FinalsConfig | undefined;

function Harness({ start }: { start: FinalsConfig }) {
  const [formData, setFormData] = useState<Partial<Tournament>>({ finalsConfig: start });
  useEffect(() => {
    gespeichert = formData.finalsConfig;
  }, [formData]);
  return (
    <FinalsTiebreaker formData={formData} onUpdate={(feld, wert) => setFormData((alt) => ({ ...alt, [feld]: wert }))} />
  );
}

const k = (schluessel: string) => (name: string) => name.endsWith(schluessel);
const zeige = (start: FinalsConfig = { preset: 'top-4' }) => render(<Harness start={start} />);
const alle = () => screen.getByRole<HTMLSelectElement>('combobox', { name: k('finalsConfig.tiebreaker.allKnockout') });
const runde = (name: string) =>
  screen.getByRole<HTMLSelectElement>('combobox', { name: k(`finalsConfig.tiebreaker.byRound.${name}`) });
const klapper = () => screen.getByRole('button', { name: k('finalsConfig.tiebreaker.perRound') });
const waehle = (feld: HTMLSelectElement, wert: string) => fireEvent.change(feld, { target: { value: wert } });
const regel = (stufe: 'semifinal' | 'final') => resolveTiebreakMode(gespeichert, stufe);

describe('eine Regel für alle', () => {
  it('die Auswahl „Alle K.-o.-Spiele“ gilt für Halbfinale, Finale und Platzierungsspiele', () => {
    zeige();
    waehle(alle(), 'goldenGoal');

    expect(regel('semifinal')).toBe('goldenGoal');
    expect(regel('final')).toBe('goldenGoal');
    expect(resolveTiebreakMode(gespeichert, 'final', 'thirdPlace')).toBe('goldenGoal');
  });

  it('die Auswahl bietet genau die drei Regeln', () => {
    zeige();
    expect(Array.from(alle().options).map((o) => o.value)).toEqual(['shootout', 'overtime-then-shootout', 'goldenGoal']);
  });

  it('je Runde ist zugeklappt: keine Rundenfelder, aria-expanded=false', () => {
    zeige();
    expect(klapper().getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByTestId('tiebreaker-round-final')).toBeNull();
  });

  it('aufgeklappt stehen die Runden und „Platzierungsspiele“, vorbelegt wie oben (@W2A-039)', () => {
    zeige({ preset: 'top-4', tiebreaker: 'overtime-then-shootout' });
    fireEvent.click(klapper());

    expect(klapper().getAttribute('aria-expanded')).toBe('true');
    expect(runde('semifinal').value).toBe('overtime-then-shootout');
    expect(runde('final').value).toBe('overtime-then-shootout');
    expect(runde('placement').value).toBe('overtime-then-shootout');
  });

  it('die Dauer steht nur bei Verlängerung oder Golden Goal und hat einen Namen', () => {
    zeige({ preset: 'top-4', tiebreaker: 'shootout' });
    expect(screen.queryByRole('spinbutton')).toBeNull();
    waehle(alle(), 'overtime-then-shootout');
    expect(screen.getByRole('spinbutton', { name: k('finalsConfig.tiebreaker.overtimeDuration') })).toBeTruthy();
    waehle(alle(), 'goldenGoal');
    expect(screen.getByRole('spinbutton', { name: k('finalsConfig.tiebreaker.goldenGoalDuration') })).toBeTruthy();
  });

  it('keine Alt-Hinweise und kein Emoji', () => {
    const { container } = zeige();
    expect(container.textContent).not.toMatch(/shootoutHint|overtimeHint|⚖/);
  });
});

describe('Abweichung je Runde', () => {
  it('Halbfinale abweichend: sichtbar, gespeichert, Finale bleibt (@W2A-007)', () => {
    zeige({ preset: 'top-4', tiebreaker: 'overtime-then-shootout' });
    fireEvent.click(klapper());
    waehle(runde('semifinal'), 'shootout');

    expect(regel('semifinal')).toBe('shootout');
    expect(regel('final')).toBe('overtime-then-shootout');
    expect(runde('semifinal').value).toBe('shootout');
  });

  it('gespeichertes Turnier mit Abweichung öffnet aufgeklappt', () => {
    zeige({ preset: 'top-4', tiebreaker: 'shootout', tiebreakerByRound: { final: 'goldenGoal' } });

    expect(klapper().getAttribute('aria-expanded')).toBe('true');
    expect(runde('final').value).toBe('goldenGoal');
  });

  it('nur abweichende Platzierungsspiele öffnen ebenfalls aufgeklappt', () => {
    zeige({ preset: 'top-4', tiebreaker: 'shootout', tiebreakerByRound: { placement: 'goldenGoal' } });
    expect(klapper().getAttribute('aria-expanded')).toBe('true');
  });

  it('Gegenbeispiel: je Runde gespeichert, aber gleich wie oben → zugeklappt', () => {
    zeige({ preset: 'top-4', tiebreaker: 'shootout', tiebreakerByRound: { semifinal: 'shootout', final: 'shootout' } });
    expect(klapper().getAttribute('aria-expanded')).toBe('false');
  });

  it('Runden ohne Abweichung folgen einer neuen Wahl oben, auch wenn sie gespeichert waren', () => {
    zeige({ preset: 'top-4', tiebreaker: 'shootout', tiebreakerByRound: { semifinal: 'shootout', placement: 'shootout' } });
    waehle(alle(), 'goldenGoal');

    expect(regel('semifinal')).toBe('goldenGoal');
    expect(resolveTiebreakMode(gespeichert, 'final', 'thirdPlace')).toBe('goldenGoal');
    expect(klapper().getAttribute('aria-expanded')).toBe('false');
  });

  it('eine abweichende Runde behält ihre Regel, wenn oben gewechselt wird', () => {
    zeige({ preset: 'top-4', tiebreaker: 'shootout', tiebreakerByRound: { semifinal: 'goldenGoal' } });
    waehle(alle(), 'overtime-then-shootout');

    expect(regel('semifinal')).toBe('goldenGoal');
    expect(regel('final')).toBe('overtime-then-shootout');
  });
});

describe('Zuklappen', () => {
  const abweichend: FinalsConfig = { preset: 'top-4', tiebreaker: 'shootout', tiebreakerByRound: { final: 'goldenGoal' } };

  it('ohne Abweichung klappt es direkt zu, ohne Rückfrage', () => {
    zeige();
    fireEvent.click(klapper());
    fireEvent.click(klapper());

    expect(klapper().getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('mit Abweichung fragt es nach; „Abbrechen“ lässt alles stehen', () => {
    zeige(abweichend);
    fireEvent.click(klapper());
    fireEvent.click(screen.getByRole('button', { name: k('actions.cancel') }));

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(klapper().getAttribute('aria-expanded')).toBe('true');
    expect(regel('final')).toBe('goldenGoal');
  });

  it('„Verwerfen“ setzt alle Runden auf die Regel oben und klappt zu', () => {
    zeige(abweichend);
    fireEvent.click(klapper());
    fireEvent.click(screen.getByRole('button', { name: k('finalsConfig.tiebreaker.discard.confirm') }));

    expect(gespeichert?.tiebreakerByRound).toBeUndefined();
    expect(regel('final')).toBe('shootout');
    expect(klapper().getAttribute('aria-expanded')).toBe('false');
  });

  it('wer die Abweichung selbst zurückstellt, behält den Block offen', () => {
    zeige(abweichend);
    waehle(runde('final'), 'shootout');
    expect(klapper().getAttribute('aria-expanded')).toBe('true');
  });
});

const abweichendImFinale: FinalsConfig = {
  preset: 'top-4', tiebreaker: 'shootout', tiebreakerByRound: { final: 'overtime-then-shootout' },
};
const dauerfeld = (name: string) => screen.getByRole('spinbutton', { name: k(`finalsConfig.tiebreaker.${name}`) });

describe('Dauer bei abweichender Runde und Wechsel oben (@W2A-007)', () => {
  it('oben Strafstoßschießen, Finale mit Verlängerung: die Dauer ist einstellbar', () => {
    zeige(abweichendImFinale);
    fireEvent.change(dauerfeld('overtimeDuration'), { target: { value: '8' } });

    expect(gespeichert?.tiebreakerDuration).toBe(8);
  });

  it('oben hin und zurück: das Finale behält seine Regel und die Dauer bleibt', () => {
    zeige(abweichendImFinale);
    waehle(alle(), 'goldenGoal');
    waehle(alle(), 'shootout');

    expect(regel('final')).toBe('overtime-then-shootout');
    expect(regel('semifinal')).toBe('shootout');
    expect(dauerfeld('overtimeDuration')).toBeTruthy();
  });

  it('Grenzfall: oben genau auf die Regel des Finales und zurück – das Finale behält sie, der Block bleibt offen', () => {
    zeige(abweichendImFinale);
    waehle(alle(), 'overtime-then-shootout');
    expect(klapper().getAttribute('aria-expanded')).toBe('true');
    waehle(alle(), 'shootout');

    expect(regel('final')).toBe('overtime-then-shootout');
    expect(regel('semifinal')).toBe('shootout');
  });

  it('Platzierungsspiele werden bei offenem Block wie jede andere Runde behandelt', () => {
    zeige({ preset: 'top-4', tiebreaker: 'shootout', tiebreakerByRound: { final: 'goldenGoal', semifinal: 'shootout', placement: 'shootout' } });
    waehle(alle(), 'overtime-then-shootout');

    expect(runde('semifinal').value).toBe('shootout');
    expect(runde('placement').value).toBe('shootout');
    expect(runde('final').value).toBe('goldenGoal');
  });

  it('gemischt (Golden Goal und Verlängerung) heißt die eine Dauer neutral', () => {
    zeige({ preset: 'top-4', tiebreaker: 'goldenGoal', tiebreakerByRound: { final: 'overtime-then-shootout' } });
    expect(dauerfeld('mixedDuration')).toBeTruthy();
  });

  it('nutzt keine wirksame Runde Verlängerung oder Golden Goal, steht keine Dauer da', () => {
    zeige({ preset: 'final-only', tiebreaker: 'goldenGoal', tiebreakerByRound: { final: 'shootout', placement: 'shootout' } });
    expect(screen.queryByRole('spinbutton')).toBeNull();
  });
});

describe('ohne gespeicherte Regel', () => {
  it('zeigt, wonach wirklich gespielt wird, und speichert beim Öffnen nichts', () => {
    const start: FinalsConfig = { preset: 'top-4' };
    zeige(start);

    expect(alle().value).toBe(regel('final'));
    expect(alle().value).toBe('overtime-then-shootout');
    expect(gespeichert).toBe(start);
  });

  it('Strafstoßschießen lässt sich dann wählen', () => {
    zeige();
    waehle(alle(), 'shootout');
    expect(regel('final')).toBe('shootout');
  });
});

describe('Satz zum Ausgang nach Verlängerung oder Golden Goal', () => {
  const satz = () => screen.queryAllByText(k('finalsConfig.tiebreaker.thenShootout'));

  it('fehlt, wenn alles per Strafstoßschießen entschieden wird', () => {
    zeige({ preset: 'top-4', tiebreaker: 'shootout' });
    expect(satz()).toHaveLength(0);
  });

  it.each(['overtime-then-shootout', 'goldenGoal'] as const)('steht bei %s genau einmal, auch aufgeklappt', (mode) => {
    zeige({ preset: 'top-4', tiebreaker: mode });
    fireEvent.click(klapper());
    expect(satz()).toHaveLength(1);
  });

  it('steht auch, wenn nur eine Runde Verlängerung hat', () => {
    zeige(abweichendImFinale);
    expect(satz()).toHaveLength(1);
  });
});

describe('Rückfrage und Tastatur', () => {
  it('der Fokus liegt zuerst auf „Abbrechen“ und bleibt dort', async () => {
    zeige(abweichendImFinale);
    fireEvent.click(klapper());
    await new Promise((fertig) => { setTimeout(fertig, 80); });

    expect(document.activeElement).toBe(screen.getByRole('button', { name: k('actions.cancel') }));
  });
});
