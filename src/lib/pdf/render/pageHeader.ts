/**
 * Kopf von Seite 1 zeichnen (T7a, @DR-003, @DR-006, @DR-023, @DR-024, @DR-031, @DR-038): Grafiken, Titel, heller Eckdaten-
 * Block, Regelzeile, Zuschauer-QR mit unterstrichener Beschriftung und die Kopflinie in Akzent. 1:1 nach `HeaderBlock`.
 * Struktur (Task 13, @DR-058, @DR-061): Grafiken und QR als `Figure` mit Ersatztext, der Titel `H1`, Untertitel, jede Angabe der
 * Eckdaten, die Regelzeile und die Beschriftung des QR je ein `P`; Flächen und Linien sind Artefakt.
 */
import type { PdfSurface } from '../surface/types';
import { printHeader } from '../../../design-tokens/print-header';
import type { HeaderBlock } from '../model/types';
import type { PdfAccent } from '../pdfOptions';
import type { TextRun } from '../model/types';
import { drawLogo, type PlacedLogo } from './headerGraphics';
import { drawQrSymbol } from './qrCode';
import { drawFill, drawTagged } from './runs';
import { drawRule, drawStroke, rgbOf } from './writeLine';
import { printSheetHead } from '../../../design-tokens/print-sheet';

/** Schon geprüfte und bemessene Grafiken (`usableLogo`); fehlt eine, hat das Modell ihren Platz nicht vorgesehen (@DR-024). */
export interface HeaderPictures { left?: PlacedLogo; right?: PlacedLogo }

/** Ersatztexte des Kopfes: „Logo <Turnier>“ je Grafik, Beschreibung des QR. */
export interface HeaderAlt { logo: string; qr: string }

/** Titelband: die fetten Zeilen sind der Titel (`H1`), die folgenden normalen der Untertitel (`P`); die Folge bleibt wie im Modell. */
function drawTitleBand(surface: PdfSurface, runs: readonly TextRun[]): void {
  let from = 0;
  while (from < runs.length) {
    const bold = runs[from]?.weight === 'bold';
    let to = from;
    while (to < runs.length && (runs[to]?.weight === 'bold') === bold) {
      to += 1;
    }
    drawTagged(surface, bold ? 'H1' : 'P', runs.slice(from, to));
    from = to;
  }
}

export function drawPageHeader(surface: PdfSurface, block: HeaderBlock, pictures: HeaderPictures, qr: boolean[][] | undefined, accent: PdfAccent, alt: HeaderAlt): void {
  for (const place of block.images) {
    const logo = pictures[place.side];
    if (logo) {
      surface.tagged('Figure', { alt: alt.logo }, () => drawLogo(surface, logo, place.x, place.y));
    }
  }
  drawTitleBand(surface, block.title);
  drawFill(surface, block.facts.fill, accent);
  for (const cell of block.facts.cells) {
    drawTagged(surface, 'P', cell.runs);
    drawStroke(surface, cell.mark, printSheetHead.factMarkStroke, rgbOf(accent.line));
  }
  drawTagged(surface, 'P', block.rules);
  if (block.qr && qr) {
    const place = block.qr;
    surface.tagged('Figure', { alt: alt.qr }, () => drawQrSymbol(surface, qr, printHeader.qrEdge, place.box.x, place.box.y));
  }
  if (block.qrCaption) {
    drawTagged(surface, 'P', [block.qrCaption]);
  }
  drawRule(surface, block.rule, accent);
}
