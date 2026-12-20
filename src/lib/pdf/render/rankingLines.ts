/**
 * Platzierung zeichnen (T7b, @DR-005, @DR-009; Struktur Task 13, @DR-058): Überschrift (`H2`), Satz, Nummern bzw. Namen (je ein `P`)
 * und je Platz eine Schreiblinie (Artefakt).
 */
import type { PdfSurface } from '../surface/types';
import { printType } from '../../../design-tokens/print';
import type { RankingBlock } from '../model/types';
import { drawTagged } from './runs';
import { drawWriteLines } from './writeLine';

export function drawRanking(surface: PdfSurface, block: RankingBlock): void {
  // Die Überschrift ist das Stück in der Überschrift-Größe (nur auf der ersten Teilseite der Liste); der Rest ist Inhalt der Liste
  const heading = block.runs.filter(run => run.pt === printType.h2);
  const rest = block.runs.filter(run => run.pt !== printType.h2);
  // Lesereihenfolge = Reihenfolge des Modells: die Überschrift steht dort vor allen anderen Stücken
  drawTagged(surface, 'H2', heading);
  drawTagged(surface, 'P', rest);
  drawWriteLines(surface, block.lines);
}
