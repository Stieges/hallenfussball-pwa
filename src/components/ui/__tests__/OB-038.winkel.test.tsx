/**
 * @OB-038 „ein älteres, dicker gezeichnetes Symbol neben einem neuen → beide gleich dick, auf demselben Raster“: die vier Winkel
 * wechseln einander ab (auf-/zuklappen, zurück/weiter) und sind deshalb alle im 24er-Raster mit Strich 2 gezeichnet.
 */
import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { Icons } from '../Icons';

describe('@OB-038 Winkel', () => {
  it.each(['ChevronLeft', 'ChevronRight', 'ChevronUp', 'ChevronDown'] as const)('%s: 24er-Raster, Strich 2, dekorativ', (name) => {
    const Winkel = Icons[name];
    const svg = render(<Winkel />).container.querySelector('svg')!;
    expect(svg.getAttribute('viewBox')).toBe('0 0 24 24');
    expect(svg.getAttribute('stroke-width')).toBe('2');
    expect(svg.getAttribute('aria-hidden')).toBe('true');
  });
});
