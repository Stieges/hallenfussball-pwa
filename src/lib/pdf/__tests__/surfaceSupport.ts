/**
 * Test-Hilfe: ein Dokument der Zeichenschicht mit der eingebetteten Schrift (Plan PDFKit-Umstieg, Task 5). Ersetzt das
 * frühere `new jsPDF(...)` plus `registerPdfFonts(doc)` in Tests, die Breiten messen; der Adapter gilt nach `PDF_SURFACE`.
 */
import type { PdfFontMode } from '../fonts';
import { openSurfaceWithFonts } from '../surface/open';
import type { PdfSurface } from '../surface/types';

/** A4 hoch, eingebettete Schrift (lädt sie nicht, gilt die Standardschrift: `mode.fallback`). */
export async function testSurface(): Promise<{ surface: PdfSurface; mode: PdfFontMode }> {
  return openSurfaceWithFonts({ orientation: 'portrait', format: 'a4', tagged: false });
}
