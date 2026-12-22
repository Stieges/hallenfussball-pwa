/**
 * Seitenfluss des Statistik-Berichts (@DR-068): Ein Kapitel, das auf eine Seite passt, wird nicht getrennt; ein längeres
 * läuft weiter, mit Tabellenkopf und „– Fortsetzung“ auf jeder Folgeseite; eine Überschrift steht nie ohne Kopf und erste
 * Zeile. Erst werden alle Seiten geplant (so steht „Seite x von y“ fest), dann gezeichnet, je Seite mit Fußzeile (@BM-058).
 */
import { printColors, printPage, printType, printUnit } from '../../../design-tokens/print';
import { printStatistics } from '../../../design-tokens/print-statistics';
import { fontOf } from '../fonts';
import { ascentMm, descentMm } from '../layout';
import { centeredBaseline } from '../model/text';
import type { PdfAccent } from '../pdfOptions';
import type { ChapterBlock } from '../statisticsChapters';
import type { PdfSurface } from '../surface/types';
import { drawTextBlock, planHeading, wrapText } from './statisticsHead';
import {
  drawStatisticsLegend, drawStatisticsTableSlice, measureStatisticsLegend, measureStatisticsTable, statisticsContentWidth,
  type StatTable,
} from './statisticsTables';
import { drawStatisticsTiles } from './statisticsTiles';

export type PageItem = () => void;

/** Wo der Inhalt beginnt und in welcher Farbe: erste Seite unter dem Kopfband, Folgeseiten unter dem kleinen Kopf. */
export interface FlowFrame {
  top: number;
  continueTop: number;
  accent: PdfAccent;
}

const lineHeight = (pt: number): number => pt * printStatistics.lineEm * printUnit.mmPerPt;
const footerBaseline = (surface: PdfSurface): number => surface.pageSize().height - printPage.margin.bottom - descentMm(printType.foot);

class Pages {
  readonly pages: PageItem[][] = [[]];
  cursor: number;
  constructor(readonly frame: FlowFrame, readonly bottom: number) {
    this.cursor = frame.top;
  }
  add(item: PageItem): void {
    this.pages[this.pages.length - 1]?.push(item);
  }
  break(): void {
    this.pages.push([]);
    this.cursor = this.frame.continueTop;
  }
  fits(height: number): boolean {
    return this.cursor + height <= this.bottom;
  }
  /** Passt der Block hier nicht, aber auf eine leere Seite, beginnt er dort. */
  keepTogether(height: number): void {
    if (!this.fits(height) && height <= this.bottom - this.frame.continueTop) {
      this.break();
    }
  }
}

function placeTiles(surface: PdfSurface, pages: Pages, block: ChapterBlock & { body: { kind: 'tiles' } }): void {
  const { accent } = pages.frame;
  const head = planHeading(surface, block.heading, accent);
  pages.keepTogether(head.height + printStatistics.tileHeight);
  const top = pages.cursor;
  pages.add(() => { head.draw(top); drawStatisticsTiles(surface, block.body.tiles, top + head.height, accent); });
  pages.cursor = top + head.height + printStatistics.tileHeight + printStatistics.sectionGap;
}

interface Intro {
  height: number;
  draw: (top: number) => void;
}

function intro(surface: PdfSurface, text: string | undefined): Intro {
  if (text === undefined) {
    return { height: 0, draw: () => undefined };
  }
  const pt = printStatistics.tablePt;
  const lines = wrapText(surface, text, pt, false);
  return {
    height: lines.length * lineHeight(pt) + printStatistics.introGap,
    draw: top => drawTextBlock(surface, 'P', lines, printPage.margin.left, centeredBaseline(top + lineHeight(pt) / 2, pt), { pt, bold: false }),
  };
}

const sum = (heights: readonly number[], from: number, to: number): number => heights.slice(from, to).reduce((s, h) => s + h, 0);

/** Ende (exklusiv) der Zeilen ab `from`, die unter `space` passen. */
function endOfColumn(heights: readonly number[], from: number, space: number): number {
  let to = from;
  while (to < heights.length && sum(heights, from, to + 1) <= space) {
    to += 1;
  }
  return to;
}

/** Spaltenenden bei voller linker, dann rechter Spalte; mindestens eine Zeile, sonst ginge es nie weiter. */
function fillColumns(heights: readonly number[], from: number, columns: number, space: number): number[] {
  const ends: number[] = [];
  let start = from;
  for (let column = 0; column < columns; column++) {
    start = Math.max(endOfColumn(heights, start, space), column === 0 ? Math.min(from + 1, heights.length) : start);
    ends.push(start);
  }
  return ends;
}

const tallest = (heights: readonly number[], from: number, ends: readonly number[]): number =>
  Math.max(...ends.map((end, i) => sum(heights, i === 0 ? from : ends[i - 1] ?? from, end)));

/**
 * Zeilen dieser Seite je Spalte. Der letzte Teil einer zweispaltigen Liste wird gleich verteilt und braucht Platz für die
 * Legende; reicht er nicht, wandern Zeilen auf die nächste Seite.
 */
function splitPart(heights: readonly number[], from: number, columns: number, space: number, legend: number): number[] {
  const ends = fillColumns(heights, from, columns, space);
  const count = heights.length;
  if (ends[ends.length - 1] !== count) {
    return ends;
  }
  if (columns === 2) {
    const balanced = [from + Math.ceil((count - from) / 2), count];
    if (tallest(heights, from, balanced) + legend <= space) {
      return balanced;
    }
  }
  if (tallest(heights, from, ends) + legend <= space) {
    return ends;
  }
  const shorter = fillColumns(heights, from, columns, space - legend);
  if (shorter[shorter.length - 1] === count && count - from > 1) {
    return fillColumns(heights.slice(0, count - 1), from, columns, space - legend);
  }
  return shorter;
}

/** Zweispaltig nur, wenn jedes Wort in die halbe Breite passt; sonst eine Tabelle über die ganze Breite. */
function layoutOf(surface: PdfSurface, table: StatTable) {
  const full = statisticsContentWidth(surface);
  if (table.twoColumn === true) {
    const half = (full - printStatistics.columnGap) / 2;
    const measured = measureStatisticsTable(surface, table, half);
    if (measured.wordsFit) {
      return { measured, columns: 2, offset: half + printStatistics.columnGap };
    }
  }
  return { measured: measureStatisticsTable(surface, table, full), columns: 1, offset: 0 };
}

function placeTable(surface: PdfSurface, pages: Pages, block: ChapterBlock, table: StatTable, introText: string | undefined): void {
  const { accent } = pages.frame;
  const { measured, columns, offset } = layoutOf(surface, table);
  const { rowHeights, headHeight } = measured;
  const count = rowHeights.length;
  const legend = measureStatisticsLegend(surface, table.legend);
  const first = planHeading(surface, block.heading, accent);
  const next = planHeading(surface, block.continuedHeading, accent);
  const lead = intro(surface, introText);
  const body = columns === 2
    ? Math.max(sum(rowHeights, 0, Math.ceil(count / 2)), sum(rowHeights, Math.ceil(count / 2), count))
    : sum(rowHeights, 0, count);
  const whole = first.height + lead.height + headHeight + body + legend.height;
  // @DR-068: ein Kapitel, das auf eine Seite passt, wird nicht getrennt – außer der zweispaltigen Torschützenliste.
  if (!(columns === 2 && table.mayStartMidPage === true)) {
    pages.keepTogether(whole);
  }
  if (!pages.fits(whole) && !pages.fits(first.height + lead.height + headHeight + (rowHeights[0] ?? 0))) {
    pages.break();
  }
  let from = 0;
  let part = 0;
  do {
    const head = part === 0 ? first : next;
    const opening = part === 0 ? lead : intro(surface, undefined);
    const top = pages.cursor;
    const tableTop = top + head.height + opening.height;
    const ends = splitPart(rowHeights, from, columns, pages.bottom - tableTop - headHeight, legend.height);
    const start = from;
    const end = ends[ends.length - 1] ?? count;
    const height = tallest(rowHeights, start, ends);
    const last = end >= count;
    pages.add(() => {
      head.draw(top);
      opening.draw(top + head.height);
      ends.forEach((to, column) => {
        const begin = column === 0 ? start : ends[column - 1] ?? start;
        if (to > begin || column === 0) {
          drawStatisticsTableSlice(surface, table, measured, { from: begin, to }, { left: printPage.margin.left + column * offset, top: tableTop, accent });
        }
      });
      if (last) {
        drawStatisticsLegend(surface, legend, tableTop + headHeight + height);
      }
    });
    pages.cursor = tableTop + headHeight + height + (last ? legend.height : 0) + printStatistics.sectionGap;
    from = end;
    part += 1;
    if (from < count) {
      pages.break();
    }
  } while (from < count);
}

/** Verteilt die Kapitel auf Seiten. */
export function planStatisticsPages(surface: PdfSurface, blocks: readonly ChapterBlock[], frame: FlowFrame): PageItem[][] {
  const bottom = footerBaseline(surface) - ascentMm(printType.foot) - printStatistics.footerGap;
  const pages = new Pages(frame, bottom);
  for (const block of blocks) {
    if (block.body.kind === 'tiles') {
      placeTiles(surface, pages, { ...block, body: block.body });
    } else {
      placeTable(surface, pages, block, block.body.table, block.body.intro);
    }
  }
  return pages.pages;
}

/**
 * Fußzeile (@BM-058): links klein und grau der Hinweis, rechts die Seitenzahl. Auf Seite 1 ist der Hinweis echter Text
 * (einmal vorgelesen), auf Folgeseiten Artefakt wie jede wiederkehrende Fußzeile; die Seitenzahl ist immer Artefakt.
 */
function drawStatisticsFooter(surface: PdfSurface, notice: string, pageLabel: string, first: boolean): void {
  const y = footerBaseline(surface);
  const draw = (): void => {
    surface.setFont(fontOf(surface), 'normal');
    surface.setFontSize(printType.foot);
    surface.setTextColor([...printStatistics.noticeInk]);
    surface.text(notice, printPage.margin.left, y);
  };
  if (first) {
    surface.tagged('P', {}, draw);
  } else {
    surface.artifact(draw);
  }
  surface.artifact(() => {
    surface.setTextColor(printColors.ink);
    surface.text(pageLabel, surface.pageSize().width - printPage.margin.right, y, { align: 'right' });
  });
}

export function drawStatisticsPages(
  surface: PdfSurface, pages: readonly PageItem[][], notice: string, pageLabel: (page: number, total: number) => string,
  runHead: () => void,
): void {
  pages.forEach((items, index) => {
    if (index > 0) {
      surface.addPage();
      runHead();
    }
    for (const item of items) {
      item();
    }
    drawStatisticsFooter(surface, notice, pageLabel(index + 1, pages.length), index === 0);
  });
}
