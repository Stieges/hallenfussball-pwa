/**
 * Öffnet ein Dokument der Zeichenschicht (@PW-002, @PW-004): lädt den Adapter und damit die PDF-Bibliothek erst jetzt,
 * per `import()`, nie beim Öffnen von Startseite, Assistent, Cockpit oder Zuschauer-Seite. In Tests wählt die Umgebungsvariable
 * `PDF_SURFACE` (`jspdf` | `pdfkit`) den Adapter; sie wird bei jedem Aufruf gelesen und nur im Testmodus beachtet (der
 * Browserbau braucht so kein `process`).
 */
import { bindFontFamily, fontModeOf, loadPdfFonts, type PdfFontBytes, type PdfFontMode } from '../fonts';
import { printable } from '../printable';
import type { PdfFormat, PdfOrientation } from '../layout';
import type { PdfSurface, SurfaceOptions } from './types';

export interface OpenSurfaceOptions {
  orientation: PdfOrientation;
  format: PdfFormat;
  /** Schriftdaten; `undefined` = Standardschrift (Rückfall). */
  fonts: PdfFontBytes | undefined;
  tagged: boolean;
  strictTags?: boolean;
}

export interface OpenedSurface {
  surface: PdfSurface;
  mode: PdfFontMode;
}

/** Welcher Adapter gilt: im Testmodus nach `PDF_SURFACE` (Vorgabe jsPDF), im Browserbau immer jsPDF, bis Task 19 den Wechsel vollzieht. */
function surfaceKind(): 'jspdf' | 'pdfkit' {
  if (import.meta.env.MODE !== 'test') {
    return 'jspdf';
  }
  const wanted = process.env['PDF_SURFACE'];
  if (wanted === undefined || wanted === '' || wanted === 'jspdf') {
    return 'jspdf';
  }
  if (wanted === 'pdfkit') {
    return 'pdfkit';
  }
  throw new Error(`PDF_SURFACE=${wanted} ist unbekannt (erlaubt: jspdf, pdfkit)`);
}

/** Legt das Dokument an. Die Bibliothek lädt erst hier; gleiche Rückgabeform wie früher `openDocument` (`surface` statt `doc`). */
export async function openSurface(options: OpenSurfaceOptions): Promise<OpenedSurface> {
  const kind = surfaceKind();
  const mode = fontModeOf(options.fonts);
  const surfaceOptions: SurfaceOptions = { ...options, sanitize: text => printable(text, mode.covers) };
  const surface = kind === 'pdfkit'
    ? await (await import('./pdfkitSurface')).createPdfkitSurface(surfaceOptions)
    : await (await import('./jspdfSurface')).createJspdfSurface(surfaceOptions);
  bindFontFamily(surface, options.fonts);
  return { surface, mode };
}

/** Wie `openSurface`, lädt aber zuerst die Schrift (lädt sie nicht, gilt die Standardschrift, @DR-027). */
export async function openSurfaceWithFonts(options: Omit<OpenSurfaceOptions, 'fonts'>): Promise<OpenedSurface> {
  return openSurface({ ...options, fonts: await loadPdfFonts() });
}
