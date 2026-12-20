/**
 * Tabelle mit Raster zeichnen (T7b, @DR-035; im Endstand auch Finalrunde @DR-054 und Siegerehrung @DR-052): helle Flächen für Kopf,
 * Spalten und Zebra, das graue Raster, Akzentlinien zwischen den Runden, die kräftige Linie unter dem Kopf der Torschützenliste, das
 * Gruppenzeichen im Kopf und alle Texte in Lesereihenfolge. Das Modell hat alles gemessen; hier steht keine Rechnung.
 */
import type { PdfSurface } from '../surface/types';
import { printColors } from '../../../design-tokens/print';
import { printCeremony } from '../../../design-tokens/print-endstand';
import { printRule, printTableGrid } from '../../../design-tokens/print-sheet';
import type { Segment, StandingsTableBlock } from '../model/types';
import type { PdfAccent } from '../pdfOptions';
import { drawFill, drawGroupMark, drawRuns } from './runs';
import { rgbOf, type Rgb } from './writeLine';

function drawSegments(surface: PdfSurface, segments: readonly Segment[], width: number, color: Rgb): void {
  surface.setDrawColor(color);
  surface.setLineWidth(width);
  for (const segment of segments) {
    surface.line(segment.x1, segment.y1, segment.x2, segment.y2);
  }
}

export function drawStandings(surface: PdfSurface, block: StandingsTableBlock, accent: PdfAccent): void {
  for (const fill of block.fills) {
    drawFill(surface, fill, accent);
  }
  drawSegments(surface, block.grid, printTableGrid.stroke, [...printTableGrid.color]);
  drawSegments(surface, block.accent ?? [], printRule.round, rgbOf(accent.line));
  drawSegments(surface, block.heavy ?? [], printCeremony.scorerHeadRule, [...printColors.ink]);
  if (block.group) {
    drawGroupMark(surface, block.group, accent);
  }
  drawRuns(surface, block.runs);
}
