/**
 * FortsetzenZeile (Plan Spiel fortsetzen, PR-4; @SL-269, @SL-270, @SL-265 Z. 3): „Spiel 11 · Ende 2:1 · [Spiel 11 fortsetzen] noch 25 s“ als Baustein.
 * Ebene `[Komponente]`: Texte und Zahlen kommen vom Aufrufer; geprüft werden Aufbau, Zugänglichkeit, Tippziel und Tipp.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FortsetzenZeile } from '../FortsetzenZeile';

const zeigeZeile = (onFortsetzen = vi.fn()) => {
  render(<FortsetzenZeile symbol={<svg data-testid="symbol" />} ende="Spiel 11 · Ende 2:1" taste="Spiel 11 fortsetzen" rest="noch 25 s" onFortsetzen={onFortsetzen} />);
  return onFortsetzen;
};

describe('FortsetzenZeile', () => {
  it('[Komponente] @SL-269 zeigt den Titel „Spiel 11 · Ende 2:1“, die Taste „Spiel 11 fortsetzen“ und die Restfrist „noch 25 s“ in dieser Reihenfolge', () => {
    zeigeZeile();
    const zeile = screen.getByTestId('match-continue-row');
    expect(zeile).toHaveTextContent('Spiel 11 · Ende 2:1');
    expect(screen.getByTestId('match-continue-row-button')).toHaveTextContent('Spiel 11 fortsetzen');
    expect(screen.getByTestId('match-continue-row-rest')).toHaveTextContent('noch 25 s');
    expect(screen.getByTestId('symbol')).toBeInTheDocument();
    const text = zeile.textContent ?? '';
    expect(text.indexOf('Ende 2:1')).toBeLessThan(text.indexOf('Spiel 11 fortsetzen'));
    expect(text.indexOf('Spiel 11 fortsetzen')).toBeLessThan(text.indexOf('noch 25 s'));
  });

  it('[Komponente] ohne Kennung (Plan 3.3, #641 S1) die Restfrist gehört nicht zum Namen der Taste (keine Ansage jede Sekunde), sondern ist ihre Beschreibung', () => {
    zeigeZeile();
    const taste = screen.getByRole('button', { name: 'Spiel 11 fortsetzen' });
    expect(taste).toHaveAccessibleDescription('noch 25 s');
    expect(screen.getByTestId('match-continue-row-rest')).toHaveAttribute('aria-hidden', 'true');
  });

  it('[Komponente] @SL-270 ein Tipp auf die Taste ruft „fortsetzen“ genau einmal', async () => {
    const onFortsetzen = zeigeZeile();
    await userEvent.click(screen.getByTestId('match-continue-row-button'));
    expect(onFortsetzen).toHaveBeenCalledTimes(1);
  });
});
