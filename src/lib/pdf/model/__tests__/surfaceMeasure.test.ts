/**
 * `surfaceMeasure` (Plan PDFKit-Umstieg, Task 4; @DR-033, @DR-064): misst über die Zeichenschicht dieselbe Breite wie vorher
 * `jspdfMeasure` über das jsPDF-Dokument, und lässt Schrift, Größe und Farben des Dokuments unverändert.
 */
import { jsPDF } from 'jspdf';
import { describe, expect, it } from 'vitest';
import { fontOf, registerPdfFonts } from '../../fonts';
import { openSurfaceWithFonts } from '../../surface/open';
import { jspdfMeasure, surfaceMeasure } from '../measure';

const TOL = 0.01;

async function viaSurface() {
  const { surface } = await openSurfaceWithFonts({ orientation: 'portrait', format: 'a4', tagged: false });
  return { surface, measure: surfaceMeasure(surface, fontOf(surface)) };
}

describe('surfaceMeasure (Zeichenschicht statt jsPDF-Dokument)', () => {
  it.each([
    ['FC Nord', 14, 'bold'],
    ['Live-Ergebnisse', 14, 'bold'],
    ['Hallencup Süd', 9, 'normal'],
    ['09:00', 14, 'normal'],
  ] as const)('„%s“ bei %i pt (%s): gleiche Breite wie der bisherige jsPDF-Messer, auf 0,01 mm', async (text, pt, weight) => {
    const doc = new jsPDF({ unit: 'mm', format: 'a4' });
    await registerPdfFonts(doc);
    const before = jspdfMeasure(doc, fontOf(doc)).width(text, pt, weight);
    const { measure } = await viaSurface();

    expect(measure.width(text, pt, weight)).toBeGreaterThan(0);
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
