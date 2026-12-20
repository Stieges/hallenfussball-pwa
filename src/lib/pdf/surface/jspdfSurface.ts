/**
 * Adapter der Zeichenschicht auf jsPDF (Phase A des PDFKit-Umstiegs, @PW-002): dünne Hülle, die jeden Aufruf der Schnittstelle
 * `PdfSurface` an jsPDF reicht. Maße in mm. `tagged` und `artifact` rufen nur `draw` (jsPDF schreibt keine Struktur), `link`
 * schreibt `description` nicht (jsPDF kennt kein `Contents`). Der „?“-Ersatz (`sanitize`, @DR-012) sitzt hier vor jedem Text,
 * jeder Messung und jedem Umbruch: gemessen wird dasselbe, was gedruckt wird.
 *
 * Diese Datei lädt `open.ts` nur per `import()`; kein anderer Teil der App importiert sie statisch (@PW-004).
 */
import { jsPDF } from 'jspdf';
import { PDF_FONT } from '../fonts';
import type { DrawStyle, PdfSurface, Rgb, StructAttrs, StructType, SurfaceOptions, TextOptions } from './types';

/** Sprachcodes, die jsPDF kennt. */
type LanguageCode = Parameters<jsPDF['setLanguage']>[0];

/** Die Zeichenschicht samt dem darunterliegenden jsPDF-Dokument (Brücke bis Task 7, siehe `jspdfDocOf`). */
export interface JspdfSurface extends PdfSurface {
  readonly doc: jsPDF;
}

function cleaned(text: string | string[], sanitize: (text: string) => string): string | string[] {
  return typeof text === 'string' ? sanitize(text) : text.map(sanitize);
}

const sameRgb = (a: Rgb, b: Rgb): boolean => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];

/** Legt ein jsPDF-Dokument an, registriert die Schrift und hüllt es in die Zeichenschicht. */
export function createJspdfSurface(options: SurfaceOptions): Promise<JspdfSurface> {
  const doc = new jsPDF({ orientation: options.orientation, unit: 'mm', format: options.format });
  if (options.fonts !== undefined) {
    doc.addFileToVFS(PDF_FONT.files.normal, options.fonts.normal);
    doc.addFont(PDF_FONT.files.normal, PDF_FONT.family, 'normal');
    doc.addFileToVFS(PDF_FONT.files.bold, options.fonts.bold);
    doc.addFont(PDF_FONT.files.bold, PDF_FONT.family, 'bold');
  }
  const sanitize = options.sanitize ?? ((text: string): string => text);
  // Zustand selbst führen: die Getter von jsPDF runden Farben ab (70 wird 68), das Wiederherstellen wäre sonst verfälscht
  const start = doc.getFont();
  const state = { font: { family: start.fontName, style: start.fontStyle }, size: doc.getFontSize(), text: [0, 0, 0] as Rgb, draw: [0, 0, 0] as Rgb, fill: [0, 0, 0] as Rgb, width: doc.getLineWidth() };

  const surface: JspdfSurface = {
    doc,
    setFont(family, weight) {
      state.font = { family, style: weight };
      doc.setFont(family, weight);
    },
    setFontSize(pt) {
      state.size = pt;
      doc.setFontSize(pt);
    },
    setTextColor(color) {
      state.text = color;
      doc.setTextColor(...color);
    },
    setDrawColor(color) {
      state.draw = color;
      doc.setDrawColor(...color);
    },
    setFillColor(color) {
      state.fill = color;
      doc.setFillColor(...color);
    },
    setLineWidth(mm) {
      state.width = mm;
      doc.setLineWidth(mm);
    },
    withState<T>(fn: () => T): T {
      const saved = { ...state, font: { ...state.font } };
      try {
        return fn();
      } finally {
        // Nur Geändertes zurücksetzen: jsPDF schreibt Farben und Linienbreite sofort in den Seitenstrom.
        if (state.font.family !== saved.font.family || state.font.style !== saved.font.style) {
          surface.setFont(saved.font.family, saved.font.style as 'normal' | 'bold');
        }
        if (state.size !== saved.size) {surface.setFontSize(saved.size);}
        if (!sameRgb(state.text, saved.text)) {surface.setTextColor(saved.text);}
        if (!sameRgb(state.draw, saved.draw)) {surface.setDrawColor(saved.draw);}
        if (!sameRgb(state.fill, saved.fill)) {surface.setFillColor(saved.fill);}
        if (state.width !== saved.width) {surface.setLineWidth(saved.width);}
      }
    },
    text(text: string | string[], x: number, y: number, textOptions?: TextOptions) {
      doc.text(cleaned(text, sanitize), x, y, textOptions);
    },
    textWidth: text => doc.getTextWidth(sanitize(text)),
    splitText: (text, maxWidth) => doc.splitTextToSize(sanitize(text), maxWidth) as string[],
    line: (x1, y1, x2, y2) => void doc.line(x1, y1, x2, y2),
    rect: (x, y, w, h, style: DrawStyle) => void doc.rect(x, y, w, h, style),
    roundedRect: (x, y, w, h, radius, style: DrawStyle) => void doc.roundedRect(x, y, w, h, radius, radius, style),
    circle: (cx, cy, radius, style: DrawStyle) => void doc.circle(cx, cy, radius, style),
    triangle: (x1, y1, x2, y2, x3, y3, style: DrawStyle) => void doc.triangle(x1, y1, x2, y2, x3, y3, style),
    image: (data, format, x, y, w, h) => void doc.addImage(data, format, x, y, w, h),
    link: (x, y, w, h, url) => { doc.link(x, y, w, h, { url }); },
    addPage: () => void doc.addPage(),
    pageCount: () => doc.getNumberOfPages(),
    currentPage: () => doc.getCurrentPageInfo().pageNumber,
    setPage: page => void doc.setPage(page),
    pageSize: () => ({ width: doc.internal.pageSize.getWidth(), height: doc.internal.pageSize.getHeight() }),
    tagged: <T>(_type: StructType, _attrs: StructAttrs, draw: () => T): T => draw(),
    artifact: <T>(draw: () => T): T => draw(),
    setDocumentInfo(info) {
      doc.setDocumentProperties({ title: info.title });
      doc.setLanguage(info.lang as LanguageCode);
    },
    finish: () => Promise.resolve(new Uint8Array(doc.output('arraybuffer'))),
  };
  return Promise.resolve(surface);
}
