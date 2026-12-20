/**
 * Finalrunde zeichnen (T7b, @DR-019, @DR-037; Struktur Task 13, @DR-058): Spaltenkopf, je Runde Rundentrenner und Rundenname,
 * dann die Zeilen wie die Gruppenspiele (Zebra, Texte in Lesereihenfolge, Schreib- und Namenslinien). Die K.-o.-Zeilen darüber sind
 * ein Textblock (`P`). Die Finalrunde ist eine `Table`; der Rundenname steht als Kopfzelle (scope Zeile) in einer eigenen `TR`.
 */
import type { PdfSurface } from '../surface/types';
import type { FinalsBlock, TextBlock } from '../model/types';
import type { PdfA11yTexts } from '../a11yTexts';
import type { PdfAccent } from '../pdfOptions';
import { drawHead, drawRow } from './matchRowsDraw';
import { drawCell, drawTagged } from './runs';
import { drawRule } from './writeLine';

export function drawText(surface: PdfSurface, block: TextBlock): void {
  drawTagged(surface, 'P', block.runs);
}

export function drawFinals(surface: PdfSurface, block: FinalsBlock, accent: PdfAccent, a11y: PdfA11yTexts): void {
  surface.tagged('Table', {}, () => {
    drawHead(surface, block.head, accent, a11y);
    for (const round of block.rounds) {
      if (round.rule) {
        drawRule(surface, round.rule, accent);
      }
      surface.tagged('TR', {}, () => drawCell(surface, 'TH', round.title, { scope: 'Row', colSpan: block.head.columns.length }));
      for (const row of round.rows) {
        drawRow(surface, row, accent, block.head.columns);
      }
    }
  });
}
