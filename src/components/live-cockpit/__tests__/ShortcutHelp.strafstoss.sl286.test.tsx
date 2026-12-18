/** @SL-286 [App]: Die Übersicht unter „?“ hat einen Abschnitt „Strafstoßschießen“ mit E, T/Enter, D, Esc und Strg/Cmd+Z. */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { initRealDeI18n } from '../../../test/realDeI18n';
import { OEFFNEN_TASTE } from '../model/strafstossTaste';
import { ShortcutHelp } from '../areas/ShortcutHelp';

vi.unmock('i18next');
vi.unmock('react-i18next');
await initRealDeI18n();

describe('@SL-286 [App] Übersicht der Tastenkürzel', () => {
  it('@SL-286 Abschnitt „Strafstoßschießen“ nennt S, T/Enter, D, Esc und Strg/Cmd+Z', () => {
    render(<ShortcutHelp isOpen onClose={vi.fn()} />);
    const abschnitt = screen.getByTestId('shortcut-help-strafstoss');
    expect(within(abschnitt).getByRole('heading', { name: 'Strafstoßschießen' })).toBeInTheDocument();
    const tasten = within(abschnitt).getAllByRole('term').map((n) => n.textContent);
    expect(tasten).toEqual([OEFFNEN_TASTE, 'T / Enter', 'D', 'Esc', expect.stringMatching(/^(Strg|Cmd)\+Z$/)]);
  });
});
