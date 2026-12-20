/**
 * Strafstoßschießen um Platz 1 zeichnen (T7b, @DR-036): Überschrift, Beschriftungen und die vier Schreiblinien, ohne Kasten.
 */
import type { PdfSurface } from '../surface/types';
import type { ShootoutBlock } from '../model/types';
import { drawRuns } from './runs';
import { drawWriteLines } from './writeLine';

export function drawShootout(surface: PdfSurface, block: ShootoutBlock): void {
  drawRuns(surface, block.runs);
  drawWriteLines(surface, block.lines);
}
