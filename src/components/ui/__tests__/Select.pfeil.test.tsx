/** Ein Auswahlfeld muss als solches erkennbar sein: eigener Pfeil in Token-Farbe, der keine Klicks abfängt. */
import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { Select } from '../Select';

describe('Select – Pfeil', () => {
  it('zeigt einen Pfeil, der für Vorlesehilfen unsichtbar ist und Klicks durchlässt', () => {
    const { getByTestId } = render(<Select value="a" options={[{ value: 'a', label: 'A' }]} data-testid="feld" />);
    const pfeil = getByTestId('feld-pfeil');

    expect(pfeil.querySelector('svg')).not.toBeNull();
    expect(pfeil.getAttribute('aria-hidden')).toBe('true');
    expect(pfeil.style.pointerEvents).toBe('none');
    expect(pfeil.style.color).toMatch(/var\(--/);
  });

  it('ohne data-testid gibt es den Pfeil genauso', () => {
    const { container } = render(<Select value="a" options={[{ value: 'a', label: 'A' }]} />);
    expect(container.querySelector('select + [aria-hidden="true"] svg')).not.toBeNull();
  });
});
