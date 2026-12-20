/**
 * Zeichenschicht der PDFs (Plan PDFKit-Umstieg, Task 3; @PW-002): `PdfSurface` ist die einzige Schnittstelle, über die
 * Zeichenfunktionen, Seitenmodell-Messung und Aufrufer ein PDF zeichnen. Nur der Adapter hinter dieser Schnittstelle kennt
 * eine PDF-Bibliothek. Alle Maße in mm; bei Text ist `y` die Grundlinie.
 *
 * Die Namen folgen den Aufrufen, die der Code vor dem Umstieg an jsPDF richtete (26 `doc.*`-Methoden, `internal.pageSize`,
 * `triangle`), damit die Umstellung der Zeichenfunktionen fast nur ein Typwechsel ist.
 */
import type { jsPDF } from 'jspdf';
import type { PdfFormat, PdfOrientation } from '../layout';
import type { PdfFontBytes } from '../fonts';

export type Rgb = readonly [number, number, number];
/** Füllen, Umranden oder beides (wie die Stilkürzel von jsPDF). */
export type DrawStyle = 'F' | 'S' | 'FS';
export type StructType = 'Document' | 'H1' | 'H2' | 'H3' | 'P' | 'Sect' | 'Table' | 'TR' | 'TH' | 'TD' | 'Figure' | 'Link' | 'Span';

/** Angaben zu einem Strukturelement (`tagged`); der jsPDF-Adapter ignoriert sie. */
export interface StructAttrs {
  alt?: string;
  actualText?: string;
  scope?: 'Column' | 'Row';
  lang?: string;
}

/** Zusätze zum Text: Ausrichtung am Punkt (x) und Zeichenabstand. */
export interface TextOptions {
  align?: 'left' | 'center' | 'right';
  /** Zusätzlicher Abstand zwischen den Zeichen (Eckdaten-Beschriftung, Einheit wie die Schriftgröße in pt). */
  charSpace?: number;
}

export interface PdfSurface {
  // Zustand
  setFont(family: string, weight: 'normal' | 'bold'): void;
  setFontSize(pt: number): void;
  setTextColor(color: Rgb): void;
  setDrawColor(color: Rgb): void;
  setFillColor(color: Rgb): void;
  setLineWidth(mm: number): void;
  /** Sichert Schrift, Größe, Farben und Linienbreite und stellt sie nach `fn` wieder her (Messen mitten im Zeichnen). */
  withState<T>(fn: () => T): T;
  // Zeichnen: x, y in mm, y = Grundlinie bei Text
  text(text: string | string[], x: number, y: number, options?: TextOptions): void;
  textWidth(text: string): number;
  splitText(text: string, maxWidth: number): string[];
  line(x1: number, y1: number, x2: number, y2: number): void;
  rect(x: number, y: number, w: number, h: number, style: DrawStyle): void;
  roundedRect(x: number, y: number, w: number, h: number, radius: number, style: DrawStyle): void;
  circle(cx: number, cy: number, radius: number, style: DrawStyle): void;
  triangle(x1: number, y1: number, x2: number, y2: number, x3: number, y3: number, style: DrawStyle): void;
  image(data: Uint8Array | string, format: 'PNG' | 'JPEG', x: number, y: number, w: number, h: number): void;
  link(x: number, y: number, w: number, h: number, url: string, description: string): void;
  // Seiten
  addPage(): void;
  pageCount(): number;
  currentPage(): number;
  setPage(page: number): void;
  pageSize(): { width: number; height: number };
  // Struktur (jsPDF-Adapter: reine Durchreichung, kein Tag)
  tagged<T>(type: StructType, attrs: StructAttrs, draw: () => T): T;
  artifact<T>(draw: () => T): T;
  // Dokument
  setDocumentInfo(info: { title: string; lang: string }): void;
  /** Beendet das Dokument; genau einmal je Dokument. */
  finish(): Promise<Uint8Array>;
}

/** Wie `openSurface` ein Dokument anlegt (die Bibliothek wird erst dort geladen). */
export interface SurfaceOptions {
  orientation: PdfOrientation;
  format: PdfFormat;
  /** Schriftdaten; `undefined` = Standardschrift (Rückfall, @DR-027). */
  fonts: PdfFontBytes | undefined;
  /** Strukturbaum schreiben (nur der PDFKit-Adapter). */
  tagged: boolean;
  /** Text ohne Strukturelement wirft (Tests, nur der PDFKit-Adapter). */
  strictTags?: boolean;
  /** „?“-Ersatz für nicht druckbare Zeichen (@DR-012): läuft vor jedem Zeichnen und Messen. Vorgabe: unverändert. */
  sanitize?: (text: string) => string;
}

/**
 * Brücke bis Task 7 (Aufrufer speichern fertige Bytes): Aufrufer und Tests lesen das jsPDF-Dokument noch selbst
 * (`output`, `save`, `internal.pageSize`). Nur der jsPDF-Adapter trägt es.
 */
export function jspdfDocOf(surface: PdfSurface): jsPDF {
  const doc = (surface as { doc?: jsPDF }).doc;
  if (doc === undefined) {
    throw new Error('Dieses Dokument hat keine Bibliotheks-Brücke (PDF_SURFACE=pdfkit)');
  }
  return doc;
}
