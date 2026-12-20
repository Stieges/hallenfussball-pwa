/**
 * Seite „Siegerehrung“ auszeichnen (Task 14, @DR-052, @DR-058, @DR-059): die Überschriften („Platzierung“, „Torschützen“) sind `H2`, jeder
 * Platz ein Absatz (`P`, Nummer und Name zusammen), die Fußnote ein Absatz. Die Torschützenliste ist eine `Table`: der Kopf Rang | Verein |
 * Nr. | Tore eine `TR` mit `TH` (scope Spalte), jede Zeile eine `TR` mit einer `TD` je Spalte (auch wenn der Rang bei Gleichstand fehlt).
 * Die Spalte eines Textstücks ergibt sich aus der Lage seines Ankerpunkts: er stimmt mit dem des Kopfstücks der Spalte überein.
 * Linien und Flächen (Raster, Zebra) zeichnet `standingsDraw.ts` vorher als Artefakt.
 */
import type { PdfSurface } from '../surface/types';
import { printTableGrid } from '../../../design-tokens/print-sheet';
import type { CeremonyPart, TextRun } from '../model/types';
import { drawCell, drawTagged } from './runs';

/** Spalte, deren Kopfstück denselben Anker (`x`) hat wie `run`; sonst die letzte davor. */
function columnIndex(head: readonly TextRun[], run: TextRun): number {
  const exact = head.findIndex(cell => Math.abs(cell.x - run.x) <= printTableGrid.cellMatch);
  if (exact >= 0) {
    return exact;
  }
  const before = head.filter(cell => cell.x <= run.x + printTableGrid.cellMatch).length;
  return Math.max(before - 1, 0);
}

function drawScorerTable(surface: PdfSurface, head: CeremonyPart, rows: readonly CeremonyPart[]): void {
  surface.tagged('Table', {}, () => {
    surface.tagged('TR', {}, () => head.runs.forEach(run => drawCell(surface, 'TH', [run], { scope: 'Column' })));
    for (const row of rows) {
      const cells: TextRun[][] = head.runs.map(() => []);
      for (const run of row.runs) {
        cells[columnIndex(head.runs, run)]?.push(run);
      }
      surface.tagged('TR', {}, () => cells.forEach(runs => drawCell(surface, 'TD', runs)));
    }
  });
}

export function drawCeremony(surface: PdfSurface, parts: readonly CeremonyPart[]): void {
  let index = 0;
  while (index < parts.length) {
    const current = parts[index];
    if (current === undefined) {
      break;
    }
    if (current.part === 'head') {
      let end = index + 1;
      while (parts[end]?.part === 'scorer') {
        end += 1;
      }
      drawScorerTable(surface, current, parts.slice(index + 1, end));
      index = end;
      continue;
    }
    drawTagged(surface, current.part === 'title' ? 'H2' : 'P', current.runs);
    index += 1;
  }
}
