/**
 * Kacheln „Turnier in Zahlen“ (@DR-066, @DR-062, @DR-069): vier nebeneinander, getönt mit Akzentkante, Zahl groß, Wort
 * darunter. Zahl und Wort sind ein Absatz (Vorlesen: „24 Spiele“), Fläche und Kante sind Artefakt. Maße: `printStatistics`.
 */
import { printColors, printPage } from '../../../design-tokens/print';
import { printStatistics } from '../../../design-tokens/print-statistics';
import { fontOf } from '../fonts';
import type { PdfAccent } from '../pdfOptions';
import type { PdfSurface } from '../surface/types';
import { statisticsContentWidth } from './statisticsTables';
import { rgbOf } from './writeLine';

export interface StatTile {
  value: string;
  label: string;
}

export function drawStatisticsTiles(surface: PdfSurface, tiles: readonly StatTile[], top: number, accent: PdfAccent): void {
  const { tileCount, tileGap, tileHeight, tileBar } = printStatistics;
  const width = (statisticsContentWidth(surface) - (tileCount - 1) * tileGap) / tileCount;
  tiles.forEach((tile, i) => {
    const x = printPage.margin.left + i * (width + tileGap);
    surface.artifact(() => {
      surface.setFillColor(rgbOf(accent.tint));
      surface.rect(x, top, width, tileHeight, 'F');
      surface.setFillColor(rgbOf(accent.line));
      surface.rect(x, top + tileHeight - tileBar, width, tileBar, 'F');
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
