/**
 * Finalrunde zeichnen (T7b, @DR-019, @DR-037): Spaltenkopf, je Runde Rundentrenner und Rundenname, dann die Zeilen wie die
 * Gruppenspiele (Zebra, Texte in Lesereihenfolge, Schreib- und Namenslinien). Die K.-o.-Zeilen darüber sind ein Textblock.
 */
import type { PdfSurface } from '../surface/types';
import type { FinalsBlock, TextBlock } from '../model/types';
import type { PdfAccent } from '../pdfOptions';
import { drawRow } from './matchRowsDraw';
import { drawRuns } from './runs';
import { drawRule } from './writeLine';

export function drawText(surface: PdfSurface, block: TextBlock): void {
  drawRuns(surface, block.runs);
}

export function drawFinals(surface: PdfSurface, block: FinalsBlock, accent: PdfAccent): void {
  drawRuns(surface, block.head.labels);
  drawRule(surface, block.head.rule, accent);
  for (const round of block.rounds) {
    if (round.rule) {
      drawRule(surface, round.rule, accent);
    }
    drawRuns(surface, round.title);
    for (const row of round.rows) {
      drawRow(surface, row, accent);
    }
  }
}
