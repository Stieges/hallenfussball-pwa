/**
 * @OB-038 „ein älteres, dicker gezeichnetes Symbol neben einem neuen → beide gleich dick, auf demselben Raster“: die vier Winkel
 * wechseln einander ab (auf-/zuklappen, zurück/weiter) und sind deshalb alle im 24er-Raster mit Strich 2 gezeichnet.
 */
import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { Icons } from '../Icons';

describe('@OB-038 Winkel', () => {
  // Pfad je Richtung (lucide-static 1.96.0): sonst bliebe ein vertauschter Winkel unbemerkt
  it.each([
    ['ChevronLeft', 'm15 18-6-6 6-6'],
    ['ChevronRight', 'm9 18 6-6-6-6'],
    ['ChevronUp', 'm18 15-6-6-6 6'],
    ['ChevronDown', 'm6 9 6 6 6-6'],
  ] as const)('%s: richtige Richtung, 24er-Raster, Strich 2, dekorativ', (name, pfad) => {
    const Winkel = Icons[name];
    const svg = render(<Winkel />).container.querySelector('svg')!;
    expect([...svg.querySelectorAll('path')].map((p) => p.getAttribute('d'))).toEqual([pfad]);
    expect(svg.getAttribute('viewBox')).toBe('0 0 24 24');
    expect(svg.getAttribute('stroke-width')).toBe('2');
    expect(svg.getAttribute('aria-hidden')).toBe('true');
  });
});
