/** @EK-072: englisch bedient heißt die Taste „Match abandoned“, gespeichert wird weiter „other: Spielabbruch“ (hf-9ld9). */
import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render } from '@testing-library/react';

vi.unmock('i18next');
vi.unmock('react-i18next');

import i18next from 'i18next';
import { initRealDeI18n } from '../../../../test/realDeI18n';
import enTournament from '../../../../i18n/locales/en/tournament.json';
import { ScheduleResultEntryPrompt } from '../ScheduleResultEntryPrompt';

await initRealDeI18n();
i18next.addResourceBundle('en', 'tournament', enTournament, true, true);
await i18next.changeLanguage('en');

describe('Taste „Spielabbruch“ englisch', () => {
  it('übersetzte Beschriftung, fester gespeicherter Text', () => {
    const answer = vi.fn();
    const view = render(<ScheduleResultEntryPrompt prompt={{ kind: 'reason', matchNumber: 8, before: '1:0', after: '2:0' }} answerPrompt={answer} />);
    fireEvent.change(view.getByTestId('result-entry-reason'), { target: { value: 'other' } });
    expect(view.getByTestId('result-entry-abandoned').textContent).toBe('Match abandoned');
    fireEvent.click(view.getByTestId('result-entry-abandoned'));
    fireEvent.click(view.getByTestId('result-entry-save'));
    expect(answer).toHaveBeenCalledWith('other: Spielabbruch');
  });

  it('getippter Text bleibt hinter dem festen, deutschen Text', () => {
    const answer = vi.fn();
    const view = render(<ScheduleResultEntryPrompt prompt={{ kind: 'reason', matchNumber: 8, before: '1:0', after: '2:0' }} answerPrompt={answer} />);
    fireEvent.change(view.getByTestId('result-entry-reason'), { target: { value: 'other' } });
    fireEvent.change(view.getByTestId('result-entry-note'), { target: { value: 'injury in minute 8' } });
    fireEvent.click(view.getByTestId('result-entry-abandoned'));
    fireEvent.click(view.getByTestId('result-entry-save'));
    expect(answer).toHaveBeenCalledWith('other: Spielabbruch, injury in minute 8');
  });
});
