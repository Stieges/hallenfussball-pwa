/**
 * @DR-064: `joinedTexts` setzt Stücke einer Zeile zusammen, die sich berühren (so liest ein Test die Zeile als Ganzes, egal ob
 * die Bibliothek sie in einem oder mehreren Stücken schreibt). Stücke mit Lücke, anderer Grundlinie oder Größe bleiben getrennt.
 */
import { describe, expect, it } from 'vitest';
import { joinedTexts, type LayoutText } from './pdfjsLayout';

const piece = (str: string, x: number, w: number, y = 10, size = 10.5, bold = false): LayoutText => ({ str, x, y, size, bold, w, font: 'f' });

describe('@DR-064 joinedTexts', () => {
  it('Stücke, die sich berühren, werden eine Zeile; Ort und Schrift des ersten bleiben', () => {
    const lines = joinedTexts([piece('Modus:', 15, 13.4, 10, 10.5, true), piece(' ', 28.4, 1), piece('2 Gruppen', 29.5, 20)]);

    expect(lines.map(l => l.str)).toEqual(['Modus: 2 Gruppen']);
    expect(lines[0].x).toBe(15);
    expect(lines[0].bold).toBe(true);
    expect(lines[0].w).toBeCloseTo(34.5, 5);
  });

  it('Gegenprobe: Lücke (zwei Tabellenspalten), andere Grundlinie oder andere Größe bleiben getrennt', () => {
    expect(joinedTexts([piece('Nr.', 15, 4), piece('Zeit', 40, 5)]).map(l => l.str)).toEqual(['Nr.', 'Zeit']);
    expect(joinedTexts([piece('a', 15, 4, 10), piece('b', 19, 4, 14)]).map(l => l.str)).toEqual(['a', 'b']);
    expect(joinedTexts([piece('a', 15, 4, 10, 10.5), piece('b', 19, 4, 10, 14)]).map(l => l.str)).toEqual(['a', 'b']);
  });

  it('die Reihenfolge der Eingabe ist gleichgültig', () => {
    expect(joinedTexts([piece('b', 19, 4), piece('a', 15, 4)]).map(l => l.str)).toEqual(['ab']);
  });
});
