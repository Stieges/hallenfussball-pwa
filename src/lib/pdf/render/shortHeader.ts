/**
 * Kurzkopf der Folgeseiten (B-28a3-3b, K3, Fixrunde W1): Turniername und Altersklasse über dem Satzspiegel, dünne
 * Linie. Er gilt für jede Seite ab der zweiten, auch beim Umbruch von Gruppenspielen, Tabellen und Finalrunde.
 * Der Titel bricht innerhalb der Satzbreite um, höchstens zwei Zeilen, die zweite Zeile wird bei Bedarf gekürzt.
 * Nur Zeichnen; die Zeilen misst `shortHeadTitleLines` vor dem Seitenmaß.
 */
import type { PdfSurface } from '../surface/types';
import { printColors, printGap, printMetrics, printStroke, printType } from '../../../design-tokens/print';
import type { PageGeometry } from '../layout';
import { fontOf } from '../fonts';
import { printSheetHead } from '../../../design-tokens/print-sheet';
import { printHeader } from '../../../design-tokens/print-header';
import { drawLinks } from './links';
import { drawQrSymbol, qrSide } from './qrCode';
import { clipToWidth } from './textFit';

/**
 * Kurzkopf der Folgeseiten: Titelzeilen (umbrochen); der Untertitel je Seite nennt Altersklasse, Datum und den Abschnitt, der
 * oben auf der Seite steht (G8, `PageModel.section`).
 */
export interface ShortHeadText {
  titleLines: string[];
  /** Zuschauer-QR rechts im Kurzkopf (@DR-003, mindestens 20 mm); Titel und Untertitel enden links davon. */
  qr?: boolean[][];
  /** Zuschauer-Adresse: der QR jeder Folgeseite ist ein Link (@DR-038). */
  qrUrl?: string;
  /** Beschreibung des Links für Vorlese-Programme (@DR-061). */
  describeLink?: (url: string) => string;
}

/** Breite der QR-Spalte im Kurzkopf samt Abstand zum Text; 0 ohne QR. */
export function shortQrColumn(modules: boolean[][] | undefined): number {
  return modules ? qrSide(modules.length, printHeader.qrEdgeShort) + printHeader.qrColumnGap : 0;
}

/** Höchstens so viele Titelzeilen; mehr wird gekürzt. */
const MAX_TITLE_LINES = 2;

/**
 * Titelzeilen des Kurzkopfs innerhalb der Satzbreite, höchstens zwei. Ist der Titel länger, endet die zweite Zeile mit „…“.
 */
export function shortHeadTitleLines(surface: PdfSurface, title: string, width: number): string[] {
  surface.setFont(fontOf(surface), 'bold');
  surface.setFontSize(printType.titleShort);
  const lines = surface.splitText(title, width);
  if (lines.length <= MAX_TITLE_LINES) {
    return lines;
  }
  let last = lines[MAX_TITLE_LINES - 1] ?? '';
  while (last.length > 0 && surface.textWidth(`${last}…`) > width) {
    last = last.slice(0, -1);
  }
  return [...lines.slice(0, MAX_TITLE_LINES - 1), `${last.trimEnd()}…`];
}

/**
 * Zeichnet den Kurzkopf der aktuellen Seite (ab der zweiten) als Erstes, vor ihrem Inhalt (@DR-039, Lesereihenfolge).
 * Struktur (Task 13, Entscheidung Q6, @DR-058): Titel, Untertitel, Linie und QR-Bild sind Artefakt (Wiederholung der Seite 1, kein Inhalt);
 * nur die Link-Fläche des QR bleibt als `Link` mit Beschreibung im Baum.
 */
export function drawShortHead(surface: PdfSurface, head: ShortHeadText, geo: PageGeometry, subtitle: string): void {
  surface.artifact(() => drawShortHeadPaper(surface, head, geo, subtitle));
  if (head.qr && head.qrUrl !== undefined) {
    const side = qrSide(head.qr.length, printHeader.qrEdgeShort);
    drawLinks(surface, [{ url: head.qrUrl, x: geo.left + geo.contentWidth - side, y: geo.top, w: side, h: side }], head.describeLink);
  }
}

function drawShortHeadPaper(surface: PdfSurface, head: ShortHeadText, geo: PageGeometry, subtitle: string): void {
  const extra = (head.titleLines.length - 1) * printMetrics.shortTitleAdvance;
  surface.setTextColor(printColors.ink);
  surface.setFont(fontOf(surface), 'bold');
  surface.setFontSize(printType.titleShort);
  // mittig im freien Platz neben dem QR (@DR-024), jede Zeile einzeln
  const free = geo.contentWidth - shortQrColumn(head.qr);
  const centerX = geo.left + free / 2;
  head.titleLines.forEach((line, index) => {
    surface.text(line, centerX, geo.top + printGap.shortHeadTitleBaseline + index * printMetrics.shortTitleAdvance, { align: printSheetHead.titleAlign });
  });
  surface.setFontSize(printType.subtitle);
  surface.text(clipToWidth(surface, subtitle, free), centerX, geo.top + printGap.shortHeadSubBaseline + extra, { align: printSheetHead.titleAlign });
  // Die Linie steht über dem Satzspiegel, auch wenn der QR den Kurzkopf höher macht
  const rule = geo.top + geo.shortHeadHeight - (printGap.shortHeadHeight - printGap.shortHeadRule);
  surface.setDrawColor(printColors.ink);
  surface.setLineWidth(printStroke.shortHead);
  surface.line(geo.left, rule, geo.left + geo.contentWidth, rule);
  if (head.qr) {
    const side = qrSide(head.qr.length, printHeader.qrEdgeShort);
    drawQrSymbol(surface, head.qr, printHeader.qrEdgeShort, geo.left + geo.contentWidth - side, geo.top);
  }
}
