/**
 * Fett oder normal aus dem fertigen PDF (B-28a3-3b Punkt 5). pdfjs liefert für beide Schnitte denselben Schriftnamen,
 * deshalb wird jedes Textstück mit beiden Schnitten neu gemessen: der Schnitt, dessen Breite zur gelesenen Breite passt,
 * ist der richtige. Nur für Tests.
 */
import { PDF_FONT } from '../fonts';
import { testSurface } from './surfaceSupport';
import type { LayoutText } from './pdfjsLayout';

/** Ordnet jedem Textstück zu, ob es im Schnitt „bold“ steht. */
export async function fettMap(texts: LayoutText[]): Promise<Map<LayoutText, boolean>> {
  const { surface } = await testSurface();
  const map = new Map<LayoutText, boolean>();
  for (const t of texts) {
    const text = t.str.trim();
    surface.setFontSize(t.size);
    surface.setFont(PDF_FONT.family, 'bold');
    const breiteFett = surface.textWidth(text);
    surface.setFont(PDF_FONT.family, 'normal');
    const breiteNormal = surface.textWidth(text);
    map.set(t, Math.abs(breiteFett - t.w) < Math.abs(breiteNormal - t.w));
  }
  return map;
}
