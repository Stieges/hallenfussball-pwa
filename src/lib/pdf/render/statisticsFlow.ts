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
import type { ChapterBlock } from '../statisticsChapters';
import type { PdfSurface } from '../surface/types';
import { drawStatisticsTableSlice, measureStatisticsTable, type MeasuredStatTable, type StatTable } from './statisticsTables';
import { drawStatisticsTiles } from './statisticsTiles';

export type PageItem = () => void;

const lineHeight = (pt: number): number => pt * printStatistics.lineEm * printUnit.mmPerPt;
const contentWidth = (surface: PdfSurface): number => surface.pageSize().width - printPage.margin.left - printPage.margin.right;
const footerBaseline = (surface: PdfSurface): number => surface.pageSize().height - printPage.margin.bottom - descentMm(printType.foot);

/** Textzeilen in Schwarz als ein Element; `y` ist die Grundlinie der ersten Zeile. */
export function drawTextBlock(
  surface: PdfSurface, type: 'H1' | 'H2' | 'P', lines: readonly string[], x: number, y: number,
  style: { pt: number; bold: boolean; center?: boolean },
): void {
  surface.setFont(fontOf(surface), style.bold ? 'bold' : 'normal');
  surface.setFontSize(style.pt);
  surface.setTextColor(printColors.ink);
  surface.tagged(type, {}, () => lines.forEach((line, i) =>
    surface.text(line, x, y + i * lineHeight(style.pt), style.center ? { align: 'center' } : undefined)));
}

export function wrapText(surface: PdfSurface, text: string, pt: number, bold: boolean): string[] {
  surface.setFont(fontOf(surface), bold ? 'bold' : 'normal');
  surface.setFontSize(pt);
  return surface.splitText(text, contentWidth(surface));
}

interface Heading {
  height: number;
  draw: (top: number) => void;
}

function heading(surface: PdfSurface, text: string): Heading {
  const pt = printStatistics.sectionPt;
  const lines = wrapText(surface, text, pt, true);
  const first = ascentMm(pt);
  return {
    height: first + (lines.length - 1) * lineHeight(pt) + printStatistics.sectionToTable,
    draw: top => drawTextBlock(surface, 'H2', lines, printPage.margin.left, top + first, { pt, bold: true }),
  };
}

class Pages {
  readonly pages: PageItem[][] = [[]];
  constructor(public cursor: number, readonly bottom: number) {}
  add(item: PageItem): void {
    this.pages[this.pages.length - 1]?.push(item);
  }
  break(): void {
    this.pages.push([]);
    this.cursor = printStatistics.continueTop;
  }
  fits(height: number): boolean {
    return this.cursor + height <= this.bottom;
  }
  /** Passt der Block hier nicht, aber auf eine leere Seite, beginnt er dort. */
  keepTogether(height: number): void {
    if (!this.fits(height) && height <= this.bottom - printStatistics.continueTop) {
      this.break();
    }
  }
}

function placeTiles(surface: PdfSurface, pages: Pages, block: ChapterBlock & { body: { kind: 'tiles' } }): void {
  const head = heading(surface, block.heading);
  pages.keepTogether(head.height + printStatistics.tileHeight);
  const top = pages.cursor;
  pages.add(() => { head.draw(top); drawStatisticsTiles(surface, block.body.tiles, top + head.height); });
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

/** Zeilen ab `from`, die unter `space` passen; die letzte Zeile nimmt die Legende mit. */
function rowsThatFit(measured: MeasuredStatTable, from: number, space: number): number {
  const count = measured.rowHeights.length;
  let used = 0;
  let to = from;
  while (to < count && used + (measured.rowHeights[to] ?? 0) <= space) {
    used += measured.rowHeights[to] ?? 0;
    to += 1;
  }
  return to === count && used + measured.legendHeight > space ? to - 1 : to;
}

function placeTable(surface: PdfSurface, pages: Pages, block: ChapterBlock, table: StatTable, introText: string | undefined): void {
  const measured = measureStatisticsTable(surface, table);
  const first = heading(surface, block.heading);
  const next = heading(surface, block.continuedHeading);
  const lead = intro(surface, introText);
  const rows = measured.rowHeights.reduce((sum, h) => sum + h, 0);
  const whole = first.height + lead.height + measured.headHeight + rows + measured.legendHeight;
  pages.keepTogether(whole);
  if (!pages.fits(whole) && !pages.fits(first.height + lead.height + measured.headHeight + (measured.rowHeights[0] ?? 0))) {
    pages.break();
  }
  const count = measured.rowHeights.length;
  let from = 0;
  let part = 0;
  do {
    const head = part === 0 ? first : next;
    const opening = part === 0 ? lead : intro(surface, undefined);
    const top = pages.cursor;
    const tableTop = top + head.height + opening.height;
    // Mindestens eine Zeile je Seite, sonst ginge es nie weiter.
    const to = Math.max(from + 1, rowsThatFit(measured, from, pages.bottom - tableTop - measured.headHeight));
    const range = { from, to: Math.min(to, count) };
    const legend = range.to === count;
    pages.add(() => {
      head.draw(top);
      opening.draw(top + head.height);
      drawStatisticsTableSlice(surface, table, measured, range, tableTop, { legend });
    });
    const height = measured.rowHeights.slice(range.from, range.to).reduce((sum, h) => sum + h, 0);
    pages.cursor = tableTop + measured.headHeight + height + (legend ? measured.legendHeight : 0) + printStatistics.sectionGap;
    from = range.to;
    part += 1;
    if (from < count) {
      pages.break();
    }
  } while (from < count);
}

/** Verteilt die Kapitel auf Seiten; `top` ist die Oberkante unter dem Kopf der ersten Seite. */
export function planStatisticsPages(surface: PdfSurface, blocks: readonly ChapterBlock[], top: number): PageItem[][] {
  const bottom = footerBaseline(surface) - ascentMm(printType.foot) - printStatistics.footerGap;
  const pages = new Pages(top, bottom);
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
): void {
  pages.forEach((items, index) => {
    if (index > 0) {
      surface.addPage();
    }
    for (const item of items) {
      item();
    }
    drawStatisticsFooter(surface, notice, pageLabel(index + 1, pages.length), index === 0);
  });
}
