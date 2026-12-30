/** Ein Auswahlfeld muss als solches erkennbar sein: eigener Pfeil in Token-Farbe, der keine Klicks abfängt. */
import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { Select } from '../Select';

const optionen = [{ value: 'a', label: 'A' }];
const pfeilVon = (container: HTMLElement) => container.querySelector<HTMLElement>('select + [aria-hidden="true"]');

describe('Select – Pfeil', () => {
  it('zeigt einen Pfeil, der für Vorlesehilfen unsichtbar ist und Klicks durchlässt', () => {
    const { container } = render(<Select value="a" options={optionen} />);
    const pfeil = pfeilVon(container)!;

    expect(pfeil.querySelector('svg')).not.toBeNull();
    expect(pfeil.style.pointerEvents).toBe('none');
    expect(pfeil.style.color).toMatch(/var\(--/);
  });

  // Tests und Skripte suchen Felder auch per Namensanfang (`[data-testid^="referee-select-"]`)
  it('der Pfeil trägt keine Kennung, die wie das Feld beginnt', () => {
    const { container } = render(<Select value="a" options={optionen} data-testid="referee-select-1" />);

    expect(container.querySelectorAll('[data-testid^="referee-select-"]')).toHaveLength(1);
  });
});
