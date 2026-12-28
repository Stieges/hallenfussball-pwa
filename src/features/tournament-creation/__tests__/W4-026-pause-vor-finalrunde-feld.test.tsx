/**
 * Bündel B11 (Beads hf-xos.11): @W4-026 „Vor der Finalrunde liegt eine einstellbare Pause“ – Teil „einstellbar“:
 * der Assistent bietet das Feld „Pause bis Finalrunde“ an, vorbelegt mit 5 Minuten, und gibt jeden Wert zurück,
 * auch 0 (Record `2026-09-27_wizard-zeitrahmen-fairness`). Aus dem Gherkin abgeleitet.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';

vi.unmock('i18next');
vi.unmock('react-i18next');
import { initRealDeI18n } from '../../../test/realDeI18n';
await initRealDeI18n();

import { I18nextProvider } from 'react-i18next';
import { createRealI18n } from '../../../test/realI18n';
import { GameTimeConfig } from '../components/GameTimeConfig';

/** Der Baustein „Pause bis Finalrunde“: Beschriftung und Wert stehen im selben Block. */
const block = (): HTMLElement => {
  const parent = screen.getByText('Pause bis Finalrunde').parentElement;
  if (!parent) {
    throw new Error('Block „Pause bis Finalrunde“ fehlt');
  }
  return parent;
};

describe('@W4-026:teil Assistent: Feld „Pause bis Finalrunde“', () => {
  it('@W4-026:teil ohne Änderung steht die Pause vor der Finalrunde auf 5 Minuten', () => {
    render(<GameTimeConfig formData={{}} onUpdate={vi.fn()} phase="finals" />);
    expect(within(block()).getByText(/^5\b/)).toBeInTheDocument();
  });

  it('@W4-026:teil die Turnierleitung stellt 0 Minuten ein: der Assistent übernimmt 0, ohne es zu verhindern', () => {
    const onUpdate = vi.fn();
    render(<GameTimeConfig formData={{ breakBetweenPhases: 1 }} onUpdate={onUpdate} phase="finals" />);
    fireEvent.click(within(block()).getByRole('button', { name: '−' }));
    expect(onUpdate).toHaveBeenCalledWith('breakBetweenPhases', 0);
  });

  it('@W4-026:teil Gegenbeispiel: bei 0 Minuten ist „weniger“ gesperrt, mehr als 0 lässt sich wieder einstellen', () => {
    const onUpdate = vi.fn();
    render(<GameTimeConfig formData={{ breakBetweenPhases: 0 }} onUpdate={onUpdate} phase="finals" />);
    expect(within(block()).getByRole('button', { name: '−' })).toBeDisabled();
    fireEvent.click(within(block()).getByRole('button', { name: '+' }));
    expect(onUpdate).toHaveBeenCalledWith('breakBetweenPhases', 1);
  });
});

describe('@W4-026 Assistent: Hinweis unter der Pause vor der Finalrunde', () => {
  it.each([
    ['de', 'Müsste ein Team sonst direkt weiterspielen, verlängert die App diese Pause.'],
    ['en', 'If a team would otherwise play again right away, the app extends this break.'],
  ] as const)('%s', async (language, hint) => {
    render(<I18nextProvider i18n={await createRealI18n(language)}><GameTimeConfig formData={{}} onUpdate={vi.fn()} phase="finals" /></I18nextProvider>);
    expect(screen.getByText(hint)).toBeInTheDocument();
  });
});
