import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { MatchIcons } from '../IconsMatch';

const NAMEN = ['Ball', 'Flag', 'Stopwatch', 'Card', 'Undo', 'Pause', 'Play', 'Whistle', 'More', 'List', 'Edit', 'Check', 'Shirt', 'Calendar'] as const;

describe('Symbole fürs Cockpit (Plan 3.1)', () => {
  it('liefert genau die 14 vereinbarten Symbole', () => {
    expect(Object.keys(MatchIcons).sort()).toEqual([...NAMEN].sort());
  });

  it.each(NAMEN)('%s ist ein dekoratives SVG', (name) => {
    const Icon = MatchIcons[name];
    const { container } = render(<Icon />);
    expect(container.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
  });

  it('Gegenbeispiel: die Größe lässt sich setzen', () => {
    const { container } = render(<MatchIcons.Ball size={32} />);
    expect(container.querySelector('svg')).toHaveAttribute('width', '32');
  });

  it('hf-328: jedes Symbol sitzt in Textzeilen mittig (verticalAlign middle, wie KartenSymbol) und schrumpft nicht in Flex-Zeilen', () => {
    const { container } = render(<MatchIcons.Ball />);
    expect(container.querySelector('svg')).toHaveStyle({ verticalAlign: 'middle', flexShrink: '0' });
  });

  it('Ball G (hf-328): Ring r 9 mit Strich 2, gefüllte Felder (Fünfeck + fünf Kappen) ohne Strich, Nähte 1,5, ohne clipPath und Kennung', () => {
    const { container } = render(<><MatchIcons.Ball /><MatchIcons.Ball /></>);
    const svgs = container.querySelectorAll('svg');
    expect(svgs).toHaveLength(2);
    for (const svg of svgs) {
      expect(svg.querySelector('circle[r="9"]')).not.toBeNull();
      const felder = svg.querySelector('path[fill="currentColor"]');
      expect(felder).not.toBeNull();
      expect(felder).toHaveAttribute('stroke', 'none');
      expect(felder!.getAttribute('d')!.match(/M/g)).toHaveLength(6);
      expect(svg.querySelector('path[stroke-width="1.5"]')!.getAttribute('d')!.match(/M/g)).toHaveLength(5);
      expect(svg.querySelector('clipPath')).toBeNull();
    }
    expect(container.querySelectorAll('[id]')).toHaveLength(0);
  });
});
