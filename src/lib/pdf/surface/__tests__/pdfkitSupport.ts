/**
 * Hilfen der PDFKit-Tests (Plan PDFKit-Umstieg, Task 9 bis 12): Dokument mit den Optionen des Adapters anlegen, Bytes sammeln,
 * mit pdfjs lesen. Nur Tests; hier (und in `surface/`) darf `pdfkit` importiert werden (@PW-002).
 */
import PDFDocument from 'pdfkit';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { fileURLToPath } from 'node:url';
import regular from '../../fontData/regular';
import bold from '../../fontData/bold';

const STANDARD_FONTS = fileURLToPath(new URL('../../../../../node_modules/pdfjs-dist/standard_fonts/', import.meta.url));

/** base64 → Bytes (wie der Adapter, ohne `atob` im Node-Test zu brauchen). */
export const fromBase64 = (data: string): Uint8Array => new Uint8Array(Buffer.from(data, 'base64'));

export const TTF = { normal: fromBase64(regular), bold: fromBase64(bold) } as const;

export type TestDoc = InstanceType<typeof PDFDocument> & { bytes: () => Promise<Uint8Array> };

/** Ein Dokument mit den Optionen aus A2 (`font: null`, getaggt, PDF/UA, 1.7) und den beiden Schnitten als `r` und `b`. */
export function newDoc(options: Record<string, unknown> = {}): TestDoc {
  // @types/pdfkit (0.17) kennt `font: null` und `subset: 'PDF/UA'` aus 0.21 nicht: die Optionen gehen als Objekt hinein
  const all = { font: null, size: 'A4', margin: 0, tagged: true, subset: 'PDF/UA', pdfVersion: '1.7', lang: 'de', compress: false, ...options };
  const doc = new PDFDocument(all as unknown as PDFKit.PDFDocumentOptions) as TestDoc;
  const chunks: Uint8Array[] = [];
  doc.on('data', (chunk: Uint8Array) => chunks.push(chunk));
  const ended = new Promise<void>(resolve => doc.on('end', () => resolve()));
  doc.bytes = async (): Promise<Uint8Array> => {
    doc.end();
    await ended;
    return new Uint8Array(Buffer.concat(chunks));
  };
  doc.registerFont('r', TTF.normal);
  doc.registerFont('b', TTF.bold);
  return doc;
}

/** Die Bytes als Text (Latin-1), zum Suchen von Schlüsseln im unkomprimierten Dokument. */
export const asText = (bytes: Uint8Array): string => Buffer.from(bytes).toString('latin1');

export async function openPdf(bytes: Uint8Array): Promise<pdfjs.PDFDocumentProxy> {
  return pdfjs.getDocument({ data: bytes.slice(), useSystemFonts: false, standardFontDataUrl: STANDARD_FONTS }).promise;
}
