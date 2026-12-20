/**
 * Adapter jsPDF der Zeichenschicht (@PW-002): Vertragstests plus die Eigenheiten dieses Adapters (`sanitize`, Bild,
 * Brücke zum jsPDF-Dokument).
 */
import { describe, expect, it } from 'vitest';
import { fixtureLogo } from '../../__tests__/pdfLogoFixture';
import { readLayout } from '../../__tests__/pdfjsLayout';
import { createJspdfSurface } from '../jspdfSurface';
import { jspdfDocOf } from '../types';
import { runSurfaceContract } from './surface.contract';

const options = { orientation: 'portrait', format: 'a4', fonts: undefined, tagged: false } as const;

runSurfaceContract('jsPDF', () => createJspdfSurface(options));

describe('jsPDF-Adapter: Eigenheiten', () => {
  it('sanitize läuft vor Text, Messung und Umbruch: gemessen wird, was gedruckt wird (@DR-012)', async () => {
    const surface = await createJspdfSurface({ ...options, sanitize: text => text.replace(/⚽/g, '?') });
    surface.setFont('helvetica', 'normal');
    surface.setFontSize(12);
    surface.text('A ⚽ B', 10, 10);
    const [page] = await readLayout(await surface.finish());

    expect(page?.texts.map(t => t.str).join('')).toContain('A ? B');
    expect(surface.textWidth('⚽⚽⚽')).toBe(surface.textWidth('???'));
    expect(surface.splitText('⚽⚽⚽', 1000)).toEqual(['???']);
  });

  it('image zeichnet ein Bild in den angegebenen Maßen', async () => {
    const surface = await createJspdfSurface(options);
    const logo = fixtureLogo(2);
    surface.image(logo.data, logo.format, 20, 30, 24, 12);
    const [page] = await readLayout(await surface.finish());

    expect(page?.images).toHaveLength(1);
    expect(page?.images[0]?.w).toBeCloseTo(24, 1);
    expect(page?.images[0]?.h).toBeCloseTo(12, 1);
  });

  it('die Brücke liefert das jsPDF-Dokument zur Zeichenschicht', async () => {
    const surface = await createJspdfSurface(options);

    expect(jspdfDocOf(surface)).toBe(surface.doc);
    expect(() => jspdfDocOf({} as never)).toThrow();
  });
});
