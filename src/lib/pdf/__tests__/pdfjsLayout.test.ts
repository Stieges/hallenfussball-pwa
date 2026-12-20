/**
 * Selbsttest des Maß-Werkzeugs `pdfjsLayout.ts` (B-28a3-1): ein Mini-PDF mit bekannten Maßen über das echte jsPDF.
 * Rechteck 12 × 8 mm bei (20, 30) und Text 15 pt fett. Gegenbeispiel: 11 × 8 mm darf nicht als 12 × 8 gelten.
 */
import { describe, expect, it } from 'vitest';
import { createJspdfSurface } from '../surface/jspdfSurface';
import { colorsUsed, readLayout, rectsIn, textIn, type LayoutPage } from './pdfjsLayout';

const TOL = 0.1;

/** Alle Adapter der Zeichenschicht; ab Task 11 kommt PDFKit dazu (das Messwerkzeug gilt für jeden). */
const ADAPTERS = [{ name: 'jsPDF', create: () => createJspdfSurface({ orientation: 'portrait', format: 'a4', fonts: undefined, tagged: false }) }];

async function miniPdf(create: () => ReturnType<typeof createJspdfSurface>, rectWidthMm: number): Promise<Uint8Array> {
  const surface = await create();
  surface.setFillColor([0, 0, 0]);
  surface.rect(20, 30, rectWidthMm, 8, 'F');
  surface.setFont('helvetica', 'bold');
  surface.setFontSize(15);
  surface.text('Mini', 20, 60);
  return surface.finish();
}

async function pageOf(create: () => ReturnType<typeof createJspdfSurface>, rectWidthMm: number): Promise<LayoutPage> {
  const [page] = await readLayout(await miniPdf(create, rectWidthMm));
  if (!page) {throw new Error('Mini-PDF ohne Seite');}
  return page;
}

describe.each(ADAPTERS)('Maß-Werkzeug pdfjsLayout (Selbsttest am Mini-PDF, $name)', ({ create }) => {
  it('Rechteck 12 × 8 mm bei (20, 30) und Text 15 pt fett auf ±0,1 genau', async () => {
    const page = await pageOf(create, 12);
    const [rect] = rectsIn(page, { x: 19, y: 29, w: 14, h: 10 });

    expect(rect, 'Rechteck gefunden').toBeDefined();
    expect(rect?.w).toBeCloseTo(12, 0);
    expect(Math.abs((rect?.w ?? 0) - 12)).toBeLessThanOrEqual(TOL);
    expect(Math.abs((rect?.h ?? 0) - 8)).toBeLessThanOrEqual(TOL);
    expect(Math.abs((rect?.x ?? 0) - 20)).toBeLessThanOrEqual(TOL);
    expect(Math.abs((rect?.y ?? 0) - 30)).toBeLessThanOrEqual(TOL);

    const [text] = textIn(page, { x: 19, y: 50, w: 20, h: 14 });
    expect(text?.str).toBe('Mini');
    expect(Math.abs((text?.size ?? 0) - 15)).toBeLessThanOrEqual(0.05);
    expect(text?.bold).toBe(true);
    expect(Math.abs((text?.x ?? 0) - 20)).toBeLessThanOrEqual(TOL);
  });

  it('Gegenbeispiel: Rechteck 11 × 8 mm wird nicht als 12 × 8 gemeldet', async () => {
    const page = await pageOf(create, 11);
    const breit = rectsIn(page, { x: 19, y: 29, w: 14, h: 10 }).some(r => Math.abs(r.w - 12) <= TOL);

    expect(breit).toBe(false);
  });

  it('Farben: schwarze Füllung erscheint als #000000', async () => {
    const page = await pageOf(create, 12);

    expect(colorsUsed(page)).toContain('#000000');
  });
});
