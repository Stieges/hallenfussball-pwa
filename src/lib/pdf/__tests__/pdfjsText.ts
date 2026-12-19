/**
 * Prüf-Werkzeug zweiter Art (B-28a2): Text aus dem fertigen PDF über pdfjs-dist (B5 aus dem a0-Review).
 * Form `CapturedDoc` (Seiten als Textstücke); die Tests von `renderSchedulePdf` und der Dialoge lesen darüber.
 */
import { join } from 'node:path';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';

/** Text eines fertigen PDFs: Dateiname, Seitenmaße (mm) und Textstücke je Seite in Zeichenreihenfolge (`pages[0]` = Seite 1). */
export interface CapturedDoc {
  filename: string;
  pageWidth: number;
  pageHeight: number;
  pages: string[][];
}

/** Textstücke je Seite aus den Bytes eines PDFs. Die Bytes werden kopiert: pdfjs übergibt sie an den Worker. */
export async function extractPdfText(bytes: Uint8Array, filename = ''): Promise<CapturedDoc> {
  const document = await pdfjs.getDocument({ data: bytes.slice(), useSystemFonts: false }).promise;
  const pages: string[][] = [];
  let pageWidth = 0;
  let pageHeight = 0;
  for (let n = 1; n <= document.numPages; n++) {
    const page = await document.getPage(n);
    const viewport = page.getViewport({ scale: 1 });
    // pdfjs misst in Punkt (1/72 Zoll), CapturedDoc in mm.
    pageWidth = (viewport.width * 25.4) / 72;
    pageHeight = (viewport.height * 25.4) / 72;
    const content = await page.getTextContent();
    pages.push(content.items.flatMap(item => ('str' in item && item.str !== '' ? [item.str] : [])));
  }
  return { filename, pageWidth, pageHeight, pages };
}

/** Sprache aus dem Dokumentkatalog (`/Lang (de)`), unkomprimiert geschrieben. */
export function pdfLanguage(bytes: Uint8Array): string | undefined {
  return /\/Lang\s*\(([A-Za-z-]+)\)/.exec(Buffer.from(bytes).toString('latin1'))?.[1];
}

/** Leerraum weg: Zeilenumbrüche in Zellen zählen nicht als Textbruch. */
export function squash(text: string): string {
  return text.replace(/\s+/g, '');
}

/** Standardschriften von pdfjs (nur für PDFs ohne eingebettete Schrift nötig, z. B. das Mini-PDF der Prüfer-Selbsttests). */
const STANDARD_FONTS = `${join(import.meta.dirname, '../../../../node_modules/pdfjs-dist/standard_fonts')}/`;

/**
 * Lesetext je Seite, wie ein Programm ihn aus der Datei zieht (pdfjs `getTextContent`): Stücke in Seitenstrom-Reihenfolge,
 * Zeilenende als Leerraum, alles Leere zu einem Leerzeichen zusammengezogen. Klebt eine Bibliothek zwei einzeln gesetzte Wörter
 * ohne Zwischenraum zusammen, steht dort „FCNord“ statt „FC Nord“.
 */
export async function leseTexte(bytes: Uint8Array): Promise<string[]> {
  const doc = await pdfjs.getDocument({ data: bytes.slice(), useSystemFonts: false, standardFontDataUrl: STANDARD_FONTS }).promise;
  const seiten: string[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const items = (await (await doc.getPage(n)).getTextContent()).items;
    seiten.push(items.map(i => ('str' in i ? i.str + (i.hasEOL ? ' ' : '') : '')).join('').replace(/\s+/g, ' ').trim());
  }
  return seiten;
}

/** Seiten → Textstücke in Seitenstrom-Reihenfolge, Leerstücke weg; ersetzt den Mitschnitt von `doc.text` (Plan PDFKit-Umstieg, Task 2). */
export async function pdfPageTexts(bytes: Uint8Array): Promise<string[][]> {
  return (await extractPdfText(bytes)).pages.map(page => page.filter(t => t.trim() !== ''));
}
