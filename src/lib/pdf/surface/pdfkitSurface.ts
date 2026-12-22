/**
 * Adapter der Zeichenschicht auf PDFKit (@PW-002, @DR-060): setzt jeden Aufruf von `PdfSurface` in PDFKit-Aufrufe um. Maße in mm,
 * Text an der Grundlinie. PDFKit selbst rechnet in pt und setzt Text an der Oberkante (`pdfkitText.ts`).
 *
 * Eigenheiten, die der Adapter ausgleicht:
 *  - `font: null`: PDFKit lädt keine Standardschrift von selbst; Helvetica kommt aus `pdfkit/standard-fonts/*` (Rückfall).
 *  - Zustand (Schrift, Größe, Farben, Linienbreite) führt der Adapter selbst und schreibt ihn erst beim Zeichnen in die Seite;
 *    `withState` setzt nur Werte zurück, in der Seite entsteht dabei nichts.
 *  - Gemessen wird an einem zweiten, nie beendeten Dokument: Messen schreibt nichts in die Seite und bettet keine Schrift ein.
 *  - PDFKit bricht Zeilen anders um und kürzt mit „…“: der Adapter bricht selbst um und setzt jede Zeile mit `lineBreak: false`.
 *  - `sanitize` (@DR-012) läuft vor jedem Text, jeder Messung und jedem Umbruch.
 *  - Titel und Sprache werden beim Beenden gesetzt (`info.Title`, Katalog `Lang`); keine Personendaten (@BM-059).
 *
 * Struktur und Markierungen (`tagged`, `artifact`, PDF/UA) liegen in `pdfkitStructure.ts`, die CIDSet-Umgehung in `pdfkitCidSet.ts`.
 * Diese Datei lädt `open.ts` nur per `import()` (@PW-004).
 */
import PDFDocument from 'pdfkit';
import * as pdfkitModule from 'pdfkit';
import helvetica from 'pdfkit/standard-fonts/Helvetica';
import helveticaBold from 'pdfkit/standard-fonts/HelveticaBold';
import { PDF_FONT } from '../fonts';
import { withoutCidSetBug } from './pdfkitCidSet';
import { createPlainStructure, createStructure, type StructureDoc } from './pdfkitStructure';
import { baselineToTop, concatChunks, decodeBase64, fromPt, LINE_HEIGHT_FACTOR, mm, splitLine, splitParagraphs } from './pdfkitText';
import type { DrawStyle, PdfSurface, Rgb, StructAttrs, StructType, SurfaceOptions } from './types';

type FontWeight = 'normal' | 'bold';
type Doc = InstanceType<typeof PDFDocument>;

/** Teile von PDFKit 0.21, die @types/pdfkit (0.17) nicht kennt. */
interface PdfkitInternals {
  _font: { ascender: number };
  _root: { data: Record<string, unknown> };
}

const STANDARD_NAMES: Readonly<Record<FontWeight, string>> = { normal: 'Helvetica', bold: 'Helvetica-Bold' };
const EMBEDDED_NAMES: Readonly<Record<FontWeight, string>> = { normal: 'pdfSans-normal', bold: 'pdfSans-bold' };
const STANDARD_FAMILY = 'helvetica';
const PAGE_SIZE: Readonly<Record<SurfaceOptions['format'], string>> = { a4: 'A4', a3: 'A3', a2: 'A2' };

const sameRgb = (a: Rgb | undefined, b: Rgb): boolean => a?.[0] === b[0] && a[1] === b[1] && a[2] === b[2];

/** Ein PDFKit-Dokument mit den festen Optionen des Adapters; `autoFirstPage: false` für das Messdokument. */
function newDocument(options: SurfaceOptions, autoFirstPage: boolean, tagged: boolean): Doc {
  // @types/pdfkit (0.17) kennt `font: null` und `subset: 'PDF/UA'` aus 0.21 nicht
  const all = { font: null, size: PAGE_SIZE[options.format], layout: options.orientation, margin: 0, autoFirstPage, displayTitle: true, pdfVersion: '1.7', ...(tagged ? { tagged: true, subset: 'PDF/UA' } : {}) };
  return new PDFDocument(all as unknown as PDFKit.PDFDocumentOptions);
}

/** Legt ein PDFKit-Dokument an, registriert die Schriften und hüllt es in die Zeichenschicht. */
export function createPdfkitSurface(options: SurfaceOptions): Promise<PdfSurface> {
  (pdfkitModule as unknown as { registerStdFonts(...data: object[]): void }).registerStdFonts(helvetica, helveticaBold);
  const doc = newDocument(options, true, options.tagged);
  const meter = newDocument(options, false, false);
  if (options.tagged) {withoutCidSetBug(doc);}
  const structure = options.tagged ? createStructure(doc as unknown as StructureDoc, options.strictTags === true) : createPlainStructure();
  if (options.fonts !== undefined) {
    for (const weight of ['normal', 'bold'] as const) {
      const bytes = decodeBase64(options.fonts[weight]);
      doc.registerFont(EMBEDDED_NAMES[weight], bytes);
      meter.registerFont(EMBEDDED_NAMES[weight], bytes);
    }
  }
  const sanitize = options.sanitize ?? ((text: string): string => text);
  const chunks: Uint8Array[] = [];
  doc.on('data', (chunk: Uint8Array) => chunks.push(chunk));
  const ended = new Promise<void>(resolve => doc.on('end', () => resolve()));

  const state = { family: STANDARD_FAMILY as string, weight: 'normal' as FontWeight, size: 16, text: [0, 0, 0] as Rgb, draw: [0, 0, 0] as Rgb, fill: [0, 0, 0] as Rgb, width: 0.2 };
  /** Was in der aktuellen Seite schon steht; jede neue Seite beginnt leer. */
  let written: { fill?: Rgb; stroke?: Rgb; width?: number } = {};
  let pages = 1;
  let finished: Promise<Uint8Array> | undefined;

  const fontName = (family: string, weight: FontWeight): string => {
    // Ohne Schriftdaten gilt die eingebettete Familie als Standardschrift (Rückfall, wie bei jsPDF)
    if (family === PDF_FONT.family) {return options.fonts === undefined ? STANDARD_NAMES[weight] : EMBEDDED_NAMES[weight];}
    if (family === STANDARD_FAMILY) {return STANDARD_NAMES[weight];}
    throw new Error(`PDFKit-Adapter: unbekannte Schriftfamilie „${family}“ (erlaubt: ${PDF_FONT.family}, ${STANDARD_FAMILY})`);
  };
  const applyFill = (color: Rgb): void => {
    if (!sameRgb(written.fill, color)) {
      doc.fillColor([...color]);
      written = { ...written, fill: color };
    }
  };
  const applyStroke = (): void => {
    if (!sameRgb(written.stroke, state.draw)) {
      doc.strokeColor([...state.draw]);
      written = { ...written, stroke: state.draw };
    }
    if (written.width !== state.width) {
      doc.lineWidth(mm(state.width));
      written = { ...written, width: state.width };
    }
  };
  /** Das Messdokument mit Schrift und Größe des Zustands; die Seite bleibt unberührt. */
  const metered = (): Doc => meter.font(fontName(state.family, state.weight)).fontSize(state.size);
  const widthMm = (text: string): number => fromPt(metered().widthOfString(sanitize(text)));
  const paint = (style: DrawStyle): void => {
    if (style !== 'S') {applyFill(state.fill);}
    if (style !== 'F') {applyStroke();}
    if (style === 'F') {doc.fill();} else if (style === 'S') {doc.stroke();} else {doc.fillAndStroke();}
  };

  const surface: PdfSurface = {
    setFont(family, weight) {
      fontName(family, weight);
      state.family = family;
      state.weight = weight;
    },
    setFontSize(pt) {
      state.size = pt;
    },
    setTextColor(color) {
      state.text = color;
    },
    setDrawColor(color) {
      state.draw = color;
    },
    setFillColor(color) {
      state.fill = color;
    },
    setLineWidth(width) {
      state.width = width;
    },
    withState<T>(fn: () => T): T {
      const saved = { ...state };
      try {
        return fn();
      } finally {
        Object.assign(state, saved);
      }
    },
    text(text, x, y, textOptions) {
      const lines = (typeof text === 'string' ? [text] : text).flatMap(entry => splitParagraphs(sanitize(entry)));
      const charSpace = textOptions?.charSpace ?? 0;
      const ascender = (metered() as unknown as PdfkitInternals)._font.ascender;
      const step = fromPt(state.size * LINE_HEIGHT_FACTOR);
      doc.font(fontName(state.family, state.weight)).fontSize(state.size);
      lines.forEach((line, index) => {
        if (line === '') {return;}
        // Ausrichtung am Punkt wie bei jsPDF ohne die Sperrung; `charSpace` ist mm je Zeichen
        const width = fromPt(meter.widthOfString(line));
        const left = textOptions?.align === 'center' ? x - width / 2 : textOptions?.align === 'right' ? x - width : x;
        applyFill(state.text);
        structure.text(() => doc.text(line, mm(left), baselineToTop(mm(y + index * step), ascender, state.size), { lineBreak: false, characterSpacing: mm(charSpace) }));
      });
    },
    textWidth: widthMm,
    splitText: (text, maxWidth) => splitParagraphs(sanitize(text)).flatMap(paragraph => splitLine(widthMm, paragraph, maxWidth)),
    line(x1, y1, x2, y2) {
      structure.graphic(() => {
        applyStroke();
        doc.moveTo(mm(x1), mm(y1)).lineTo(mm(x2), mm(y2)).stroke();
      });
    },
    rect(x, y, w, h, style) {
      structure.graphic(() => {
        doc.rect(mm(x), mm(y), mm(w), mm(h));
        paint(style);
      });
    },
    roundedRect(x, y, w, h, radius, style) {
      structure.graphic(() => {
        doc.roundedRect(mm(x), mm(y), mm(w), mm(h), mm(radius));
        paint(style);
      });
    },
    circle(cx, cy, radius, style) {
      structure.graphic(() => {
        doc.circle(mm(cx), mm(cy), mm(radius));
        paint(style);
      });
    },
    triangle(x1, y1, x2, y2, x3, y3, style) {
      structure.graphic(() => {
        doc.polygon([mm(x1), mm(y1)], [mm(x2), mm(y2)], [mm(x3), mm(y3)]);
        paint(style);
      });
    },
    image(data, _format, x, y, w, h) {
      const source = typeof data === 'string' ? (data.startsWith('data:') ? data : decodeBase64(data)) : data;
      // PDFKit-Typen nehmen ArrayBuffer, nicht Uint8Array; Kopie in einen eigenen Puffer
      structure.graphic(() => doc.image(typeof source === 'string' ? source : new Uint8Array(source).buffer, mm(x), mm(y), { width: mm(w), height: mm(h) }));
    },
    link(x, y, w, h, url, description) {
      // `Contents` muss ein String-Objekt sein, sonst schreibt PDFKit es nicht (A5)
      structure.link(parent => {
        const linkOptions = { Contents: new String(description), ...(parent === undefined ? {} : { structParent: parent }) } as unknown as PDFKit.Mixins.AnnotationOption;
        doc.link(mm(x), mm(y), mm(w), mm(h), url, linkOptions);
      });
    },
    addPage() {
      doc.addPage();
      pages += 1;
      written = {};
    },
    pageCount: () => pages,
    currentPage: () => pages,
    pageSize: () => ({ width: fromPt(doc.page.width), height: fromPt(doc.page.height) }),
    tagged: <T>(type: StructType, attrs: StructAttrs, draw: () => T): T => structure.tagged(type, attrs, draw),
    artifact: <T>(draw: () => T): T => structure.artifact(draw),
    setDocumentInfo(info) {
      doc.info.Title = info.title;
      (doc as unknown as PdfkitInternals)._root.data['Lang'] = new String(info.lang);
    },
    finish() {
      finished ??= (async (): Promise<Uint8Array> => {
        structure.finish();
        doc.end();
        await ended;
        return concatChunks(chunks);
      })();
      return finished;
    },
  };
  return Promise.resolve(surface);
}
