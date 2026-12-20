/**
 * Platzierung zeichnen (T7b, @DR-005, @DR-009): Überschrift, Satz, Nummern bzw. Namen und je Platz eine Schreiblinie.
 */
import type { PdfSurface } from '../surface/types';
import type { RankingBlock } from '../model/types';
import { drawRuns } from './runs';
import { drawWriteLines } from './writeLine';

export function drawRanking(surface: PdfSurface, block: RankingBlock): void {
  drawRuns(surface, block.runs);
  drawWriteLines(surface, block.lines);
}
