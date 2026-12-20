/**
 * `surfaceMeasure` (Plan PDFKit-Umstieg, Task 4; @DR-033, @DR-064): misst über die Zeichenschicht dieselbe Breite wie vorher
 * `jspdfMeasure` über das jsPDF-Dokument, und lässt Schrift, Größe und Farben des Dokuments unverändert.
 */
import { describe, expect, it } from 'vitest';
import { fontOf } from '../../fonts';
import { testSurface } from '../../__tests__/surfaceSupport';
import { surfaceMeasure } from '../measure';

const TOL = 0.01;

async function viaSurface() {
  const { surface } = await testSurface();
  return { surface, measure: surfaceMeasure(surface, fontOf(surface)) };
}

describe('surfaceMeasure (Zeichenschicht statt jsPDF-Dokument)', () => {
  // Werte gemessen mit dem bisherigen `jspdfMeasure` (Inter, jsPDF) vor dem Umbau in Task 4
  it.each([
    ['FC Nord', 14, 'bold', 19.63980034722222],
    ['Live-Ergebnisse', 14, 'bold', 39.41947157118055],
    ['Hallencup Süd', 9, 'normal', 22.004858398437495],
    ['09:00', 14, 'normal', 14.136604817708331],
  ] as const)('„%s“ bei %i pt (%s): gleiche Breite wie der bisherige jsPDF-Messer, auf 0,01 mm', async (text, pt, weight, before) => {
    const { measure } = await viaSurface();

    expect(Math.abs(measure.width(text, pt, weight) - before)).toBeLessThanOrEqual(TOL);
  });

  it('Gegenbeispiel: fett ist breiter als normal (die Messung unterscheidet die Schnitte)', async () => {
    const { measure } = await viaSurface();

    expect(measure.width('FC Nord', 14, 'bold')).toBeGreaterThan(measure.width('FC Nord', 14, 'normal'));
  });

  it('Schrift und Größe des Dokuments sind nach dem Messen wie vorher', async () => {
    const { surface, measure } = await viaSurface();
    surface.setFont(fontOf(surface), 'normal');
    surface.setFontSize(9);
    const before = surface.textWidth('Hallencup');
    measure.width('Live-Ergebnisse', 30, 'bold');

    expect(surface.textWidth('Hallencup')).toBeCloseTo(before, 9);
  });
});
