/**
 * Kacheln „Turnier in Zahlen“ (@DR-066, @DR-062): vier nebeneinander, Zahl groß, Wort darunter. Zahl und Wort sind ein
 * Absatz (Vorlesen: „24 Spiele“), der Rahmen ist Artefakt. Maße: `printStatistics`.
 */
import { printColors, printPage } from '../../../design-tokens/print';
import { printStatistics } from '../../../design-tokens/print-statistics';
import { fontOf } from '../fonts';
import type { PdfSurface } from '../surface/types';

export interface StatTile {
  value: string;
  label: string;
}

export function drawStatisticsTiles(surface: PdfSurface, tiles: readonly StatTile[], top: number): void {
  const { tileCount, tileGap, tileHeight } = printStatistics;
  const content = surface.pageSize().width - printPage.margin.left - printPage.margin.right;
  const width = (content - (tileCount - 1) * tileGap) / tileCount;
  tiles.forEach((tile, i) => {
    const x = printPage.margin.left + i * (width + tileGap);
    surface.artifact(() => {
      surface.setDrawColor(printColors.ink);
      surface.setLineWidth(printStatistics.tileRule);
      surface.rect(x, top, width, tileHeight, 'S');
    });
    surface.tagged('P', {}, () => {
      surface.setTextColor(printColors.ink);
      surface.setFont(fontOf(surface), 'bold');
      surface.setFontSize(printStatistics.tileNumberPt);
      surface.text(tile.value, x + width / 2, top + printStatistics.tileNumberBaseline, { align: 'center' });
      surface.setFont(fontOf(surface), 'normal');
      surface.setFontSize(printStatistics.tileLabelPt);
      surface.text(tile.label, x + width / 2, top + printStatistics.tileLabelBaseline, { align: 'center' });
    });
  });
}
