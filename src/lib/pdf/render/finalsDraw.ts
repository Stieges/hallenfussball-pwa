/**
 * Finalrunde zeichnen (T7b, @DR-019, @DR-037; Struktur Task 13, @DR-058): Spaltenkopf, je Runde Rundentrenner und Rundenname,
 * dann die Zeilen wie die Gruppenspiele (Zebra, Texte in Lesereihenfolge, Schreib- und Namenslinien). Die K.-o.-Zeilen darüber sind
 * ein Textblock (`P`). Die Finalrunde ist eine `Table`; der Rundenname steht als Kopfzelle (scope Zeile) in einer eigenen `TR`.
 */
import type { PdfSurface } from '../surface/types';
import type { FinalsBlock, TextBlock, TextRun } from '../model/types';
import type { PdfA11yTexts } from '../a11yTexts';
import type { PdfAccent } from '../pdfOptions';
import { drawHead, drawRow } from './matchRowsDraw';
import { drawCell, drawTagged } from './runs';
import { drawRule } from './writeLine';

export function drawText(surface: PdfSurface, block: TextBlock): void {
  drawTagged(surface, 'P', block.runs);
}

export function drawFinals(surface: PdfSurface, block: FinalsBlock, accent: PdfAccent, a11y: PdfA11yTexts): void {
  // @W4-026: die Pause vor der Finalrunde ist keine Zeile der Tabelle, sondern ein Absatz davor
  if (block.pauseAbove) {
    drawTagged(surface, 'P', block.pauseAbove);
  }
  surface.tagged('Table', {}, () => {
    drawHead(surface, block.head, accent, a11y);
    const drawPause = (runs: TextRun[] | undefined): void => {
      if (runs) {
        surface.tagged('TR', {}, () => drawCell(surface, 'TD', runs, { colSpan: block.head.columns.length }));
      }
    };
    for (const round of block.rounds) {
      drawPause(round.pauseBefore);
      if (round.rule) {
        drawRule(surface, round.rule, accent);
      }
      surface.tagged('TR', {}, () => drawCell(surface, 'TH', round.title, { scope: 'Row', colSpan: block.head.columns.length }));
      round.rows.forEach((row, index) => {
        drawPause(round.rowPauses?.[index]);
        drawRow(surface, row, accent, block.head.columns);
      });
    }
  });
}
