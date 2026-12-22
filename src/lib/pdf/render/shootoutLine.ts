/**
 * Strafstoßschießen um Platz 1 zeichnen (T7b, @DR-036; Struktur Task 13, @DR-058): Überschrift (`H2`), Beschriftungen (`P`) und die
 * vier Schreiblinien (Artefakt), ohne Kasten. Der Doppelpunkt zwischen den Trefferlinien ist Zierrat.
 */
import type { PdfSurface } from '../surface/types';
import { printTail } from '../../../design-tokens/print-sheet';
import type { ShootoutBlock } from '../model/types';
import { drawRuns, drawTagged, isColon } from './runs';
import { drawWriteLines } from './writeLine';

export function drawShootout(surface: PdfSurface, block: ShootoutBlock): void {
  const heading = block.runs.filter(run => run.pt === printTail.titlePt && run.weight === 'bold' && !isColon(run));
  const rest = block.runs.filter(run => !heading.includes(run));
  drawTagged(surface, 'H2', heading);
  surface.tagged('P', {}, () => drawRuns(surface, rest, isColon));
  drawWriteLines(surface, block.lines);
}
