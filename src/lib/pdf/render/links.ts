/**
 * Links im PDF (T7a, @DR-038): Link-Flächen des Seitenmodells als Annotationen und die Unterstreichung einer Beschriftung
 * als genau ein Strich. Ohne Online-Teilen gibt es keine Fläche, also keinen Link.
 */
import type { PdfSurface } from '../surface/types';
import { printColors } from '../../../design-tokens/print';
import { printSheetHead } from '../../../design-tokens/print-sheet';
import type { HLine, LinkArea } from '../model/types';
import { drawStroke } from './writeLine';

/** Eine Link-Annotation je Fläche. */
export function drawLinks(surface: PdfSurface, links: readonly LinkArea[]): void {
  for (const link of links) {
    // Die Beschreibung (`Contents`) für Vorlese-Programme setzt Task 13 (@DR-061); der jsPDF-Adapter schreibt sie nicht
    surface.link(link.x, link.y, link.w, link.h, link.url, '');
  }
}

/** Unterstreichung: ein einziger Strich unter der ganzen Beschriftung (nicht in Stücken). */
export function drawUnderline(surface: PdfSurface, line: HLine): void {
  drawStroke(surface, line, printSheetHead.underlineStroke, [...printColors.ink]);
}
