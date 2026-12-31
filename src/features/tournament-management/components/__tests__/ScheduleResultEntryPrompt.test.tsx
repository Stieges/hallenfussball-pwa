/**
 * A-08f3e2 T2-UI (a): Verhaltenstests der Rückfragen der Schnelleingabe, echte DE-Texte.
 * @FU-093 (abgesetzt: Ja/Nein), @EK-004 (ohne Grund aus der Auswahl kein Speichern), @EK-037 („Sonstiges“ nur mit Freitext).
 */
import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render } from '@testing-library/react';

vi.unmock('i18next');
vi.unmock('react-i18next');

import { initRealDeI18n } from '../../../../test/realDeI18n';
import { ScheduleResultEntryPrompt } from '../ScheduleResultEntryPrompt';
import { cssVars } from '../../../../design-tokens';

await initRealDeI18n();

const reasonPrompt = { kind: 'reason' as const, matchNumber: 7, before: '2:1', after: '2:2' };

describe('ScheduleResultEntryPrompt', () => {
  it('ohne Rückfrage wird nichts angezeigt', () => {
    const { container } = render(<ScheduleResultEntryPrompt prompt={null} answerPrompt={vi.fn()} />);
    expect(container.textContent).toBe('');
  });

  it('@FU-093 abgesetzt: Frage wörtlich, „Ja“ → yes, „Nein“ → Abbruch', () => {
    const answer = vi.fn();
    const view = render(<ScheduleResultEntryPrompt prompt={{ kind: 'unskip', matchNumber: 9 }} answerPrompt={answer} />);
    expect(view.getByText('Spiel war abgesetzt – trotzdem Ergebnis eintragen?')).toBeTruthy();

    fireEvent.click(view.getByText('Ja'));
    fireEvent.click(view.getByText('Nein'));
    expect(answer.mock.calls).toEqual([['yes'], [null]]);
  });

  it('Grund-Auswahl zeigt bisher und neu', () => {
    const view = render(<ScheduleResultEntryPrompt prompt={reasonPrompt} answerPrompt={vi.fn()} />);
    expect(view.getByText('Ergebnis von Spiel 7 ändern')).toBeTruthy();
    expect(view.getByText('bisher 2:1 – neu 2:2')).toBeTruthy();
  });

  it('@EK-004 ohne Grund aus der Auswahl: App verlangt einen Grund, nichts gespeichert', () => {
    const answer = vi.fn();
    const view = render(<ScheduleResultEntryPrompt prompt={reasonPrompt} answerPrompt={answer} />);
    fireEvent.click(view.getByText('Speichern'));

    expect(view.getByTestId('result-entry-reason-error').textContent).toBe('Bitte einen Grund aus der Auswahl wählen');
    expect(answer).not.toHaveBeenCalled();
  });

  it('@EK-004 Gegenbeispiel: Grund „Schiedsrichter-Entscheidung“ gewählt → gespeichert mit referee_decision', () => {
    const answer = vi.fn();
    const view = render(<ScheduleResultEntryPrompt prompt={reasonPrompt} answerPrompt={answer} />);
    fireEvent.change(view.getByTestId('result-entry-reason'), { target: { value: 'referee_decision' } });
    fireEvent.click(view.getByText('Speichern'));

    expect(answer).toHaveBeenCalledWith('referee_decision');
  });

  it('@EK-042 @EK-072 „Sonstiges“: der Vorschlag „Spielabbruch“ trägt den Freitext ein → gespeichert „other: Spielabbruch“', () => {
    const answer = vi.fn();
    const view = render(<ScheduleResultEntryPrompt prompt={reasonPrompt} answerPrompt={answer} />);
    expect(view.queryByTestId('result-entry-abandoned')).toBeNull(); // nur beim Grund „Sonstiges“
    fireEvent.change(view.getByTestId('result-entry-reason'), { target: { value: 'other' } });
    const taste = view.getByTestId('result-entry-abandoned');
    expect(taste.textContent).toBe('Spielabbruch');
    expect(taste.style.minHeight).toBe(cssVars.touchTargets.minimum);
    fireEvent.click(taste);
    expect(answer).not.toHaveBeenCalled(); // die Taste füllt nur das Feld
    fireEvent.click(view.getByText('Speichern'));
    expect(answer).toHaveBeenCalledWith('other: Spielabbruch');
  });

  const sonstiges = (text: string) => {
    const answer = vi.fn();
    const view = render(<ScheduleResultEntryPrompt prompt={reasonPrompt} answerPrompt={answer} />);
    fireEvent.change(view.getByTestId('result-entry-reason'), { target: { value: 'other' } });
    fireEvent.change(view.getByTestId('result-entry-note'), { target: { value: text } });
    fireEvent.click(view.getByTestId('result-entry-abandoned'));
    const feld = () => (view.getByTestId('result-entry-note') as HTMLInputElement).value;
    return { answer, view, feld };
  };

  it('@EK-042 getippter Text bleibt: „Spielabbruch, …“; hf-k1ns zweites Antippen nimmt nur den Vorschlag zurück', () => {
    const { answer, view, feld } = sonstiges('  Verletzung in Minute 8 ');
    expect(feld()).toBe('Spielabbruch, Verletzung in Minute 8');
    fireEvent.click(view.getByTestId('result-entry-abandoned'));
    expect(feld()).toBe('Verletzung in Minute 8');
    expect(view.getByTestId('result-entry-abandoned').getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(view.getByText('Speichern'));
    expect(answer).toHaveBeenCalledWith('other: Verletzung in Minute 8');
  });

  it('hf-k1ns nur der Vorschlag getippt und wieder angetippt: Feld leer, ohne Freitext kein Speichern', () => {
    const { view, feld } = sonstiges('');
    expect(feld()).toBe('Spielabbruch');
    fireEvent.click(view.getByTestId('result-entry-abandoned'));
    expect(feld()).toBe('');
  });

  it('@EK-042 schon „spielabbruch …“ getippt: die Taste gilt als gewählt, ein Antippen lässt nur den Rest stehen', () => {
    expect(sonstiges('spielabbruch wegen Unfall').feld()).toBe('wegen Unfall');
  });

  it('@EK-042 langer Text wird nicht abgeschnitten', () => {
    const lang = 'x'.repeat(600);
    const { answer, view, feld } = sonstiges(lang);
    expect(feld()).toBe(`Spielabbruch, ${lang}`);
    expect(view.getByTestId('result-entry-note').getAttribute('maxlength')).toBeNull();
    fireEvent.click(view.getByText('Speichern'));
    expect(answer).toHaveBeenCalledWith(`other: Spielabbruch, ${lang}`);
  });

  it('@EK-037 „Sonstiges“ ohne Freitext: App verlangt einen Freitext; mit Freitext gespeichert', () => {
    const answer = vi.fn();
    const view = render(<ScheduleResultEntryPrompt prompt={reasonPrompt} answerPrompt={answer} />);
    fireEvent.change(view.getByTestId('result-entry-reason'), { target: { value: 'other' } });
    fireEvent.click(view.getByText('Speichern'));
    expect(view.getByTestId('result-entry-reason-error').textContent).toBe('Bitte den Grund beschreiben');
    expect(answer).not.toHaveBeenCalled();

    fireEvent.change(view.getByTestId('result-entry-note'), { target: { value: 'Spielbericht nachgereicht' } });
    fireEvent.click(view.getByText('Speichern'));
    expect(answer).toHaveBeenCalledWith('other: Spielbericht nachgereicht');
  });

  it('I-3 Grund-Auswahl und Freitext nutzen die Bausteine Select/Input (Schrift ≥ 16 px = fontSizes.lg), Freitext sichtbar beschriftet', () => {
    const view = render(<ScheduleResultEntryPrompt prompt={reasonPrompt} answerPrompt={vi.fn()} />);
    const select = view.getByTestId('result-entry-reason');
    expect(select.style.fontSize).toBe(cssVars.fontSizes.lg);
    expect(view.getByText('Grund')).toBeTruthy();
    fireEvent.change(select, { target: { value: 'other' } });
    expect(view.getByTestId('result-entry-note').style.fontSize).toBe(cssVars.fontSizes.lg);
    expect(view.getByText('Grund beschreiben')).toBeTruthy();
  });

  it('Abbrechen → Abbruch (null)', () => {
    const answer = vi.fn();
    const view = render(<ScheduleResultEntryPrompt prompt={reasonPrompt} answerPrompt={answer} />);
    fireEvent.click(view.getByText('Abbrechen'));
    expect(answer).toHaveBeenCalledWith(null);
  });

  describe('@EK-015 Warnblock für angepfiffene oder gespielte Folgespiele', () => {
    const folgen: { key: string; label: string; neu: string; bisher: string; status: 'running' | 'finished' }[] = [
      { key: 'a-A', label: 'Finale (Spiel 14)', neu: 'SG Mitte', bisher: 'FC Nord', status: 'running' as const },
      { key: 'b-A', label: 'Spiel um Platz 3 (Spiel 13)', neu: 'FC Nord', bisher: 'SG Mitte', status: 'running' as const },
    ];

    it('nennt je Folgespiel Team neu und bisher, dass laufende Spiele nicht automatisch geändert werden, und dass Speichern trotzdem möglich ist', () => {
      const view = render(<ScheduleResultEntryPrompt prompt={{ ...reasonPrompt, folgen }} answerPrompt={vi.fn()} />);
      const zeilen = view.getAllByTestId('result-entry-folgen-zeile').map((zeile) => zeile.textContent);
      expect(zeilen).toEqual(['Finale (Spiel 14): SG Mitte käme statt FC Nord (läuft)', 'Spiel um Platz 3 (Spiel 13): FC Nord käme statt SG Mitte (läuft)']);
      expect(view.getByTestId('result-entry-folgen').textContent).toContain('Spiele, die bereits laufen, werden nicht automatisch geändert.');
      expect(view.getByTestId('result-entry-folgen').textContent).toContain('Speichern ist trotzdem möglich.');
      expect(view.getByTestId('result-entry-folgen').getAttribute('role')).toBe('alert');
    });

    it('gespielte Folgespiele: der Satz „gespielt sind“; Speichern bleibt möglich (Grund wählen, Speichern → Antwort)', () => {
      const answer = vi.fn();
      const view = render(<ScheduleResultEntryPrompt prompt={{ ...reasonPrompt, folgen: folgen.map((f) => ({ ...f, status: 'finished' as const })) }} answerPrompt={answer} />);
      expect(view.getByTestId('result-entry-folgen').textContent).toContain('Spiele, die gespielt sind, werden nicht automatisch geändert.');
      fireEvent.change(view.getByTestId('result-entry-reason'), { target: { value: 'input_error' } });
      fireEvent.click(view.getByTestId('result-entry-save'));
      expect(answer).toHaveBeenCalledWith('input_error');
    });

    it('der Titel nennt die Lage: laufen / gespielt / gemischt neutral', () => {
      const titel = (liste: typeof folgen) => {
        const view = render(<ScheduleResultEntryPrompt prompt={{ ...reasonPrompt, folgen: liste }} answerPrompt={vi.fn()} />);
        const text = view.getByTestId('result-entry-folgen').textContent ?? '';
        view.unmount();
        return text;
      };
      expect(titel(folgen)).toContain('Folgespiele laufen schon');
      expect(titel(folgen.map((f) => ({ ...f, status: 'finished' as const })))).toContain('Folgespiele sind schon gespielt');
      expect(titel([folgen[0], { ...folgen[1], status: 'finished' as const }])).toContain('Folgespiele sind betroffen');
    });

    it('@EK-017 Gegenbeispiel: ohne Folgen kein Warnblock', () => {
      const view = render(<ScheduleResultEntryPrompt prompt={reasonPrompt} answerPrompt={vi.fn()} />);
      expect(view.queryByTestId('result-entry-folgen')).toBeNull();
    });
  });
});
