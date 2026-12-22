/**
 * Tabellen des Statistik-Berichts auf der Zeichenschicht (@DR-071: jede Zahl lässt sich ihrer Überschrift zuordnen; @DR-059
 * Kürzel vorgelesen; @DR-017 Text schwarz; @DR-069 Turnierfarbe als Akzent; Struktur @DR-058). Feste Spaltenbreiten, die
 * übrigen Spalten teilen sich den Rest gleich; Zahlen mittig mit feinen senkrechten Linien, die Ergebnisspalte fett; „0“
 * steht außer in der Ergebnisspalte als „–“. Kopf und jede zweite Zeile (die erste weiß) im hellen Ton, Akzentlinie unter
 * Kopf und letzter Zeile. Erst messen, dann je Seite zeichnen (`statisticsFlow`); Maße: `printStatistics`.
 */
import { printColors, printPage, printStroke, printUnit } from '../../../design-tokens/print';
import { printTableGrid } from '../../../design-tokens/print-sheet';
import { printStatistics } from '../../../design-tokens/print-statistics';
import { fontOf } from '../fonts';
import { centeredBaseline } from '../model/text';
import type { PdfAccent } from '../pdfOptions';
import type { PdfSurface } from '../surface/types';
import { rgbOf } from './writeLine';

export interface StatColumn {
  label: string;
  kind: 'rank' | 'name' | 'text' | 'number' | 'result';
  /** Ausgeschrieben vorgelesen, wenn die Überschrift ein Kürzel ist (@DR-059). */
  spoken?: string;
  /** Feste Breite in mm, bei mittigen Spalten die Untergrenze; Spalten ohne Breite teilen sich den Rest gleich. */
  width?: number;
}

export interface StatTable {
  columns: StatColumn[];
  rows: string[][];
  /** Zeilen der Legende direkt unter der Tabelle. */
  legend?: string[];
  /** Zwei Hälften nebeneinander, erst links, dann rechts zu lesen. */
  twoColumn?: boolean;
  /** Die zweispaltige Liste darf unten auf der laufenden Seite beginnen und weiterlaufen (@DR-068). */
  mayStartMidPage?: boolean;
}

export interface MeasuredStatTable {
  widths: number[];
  /** Jedes Wort der Namens- und Textspalten passt ungeteilt in seine Spalte. */
  wordsFit: boolean;
  headLines: string[][];
  headHeight: number;
  rowLines: string[][][];
  rowHeights: number[];
}

export interface MeasuredLegend {
  lines: string[];
  height: number;
}

const lineHeight = (pt: number): number => pt * printStatistics.lineEm * printUnit.mmPerPt;

export const statisticsContentWidth = (surface: PdfSurface): number =>
  surface.pageSize().width - printPage.margin.left - printPage.margin.right;

const isCentered = (column: StatColumn): boolean => column.kind !== 'name' && column.kind !== 'text';
const isWordColumn = (column: StatColumn): boolean => column.kind === 'name' || column.kind === 'text';

function cellText(column: StatColumn, value: string): string {
  return column.kind === 'number' && value === '0' ? '–' : value;
}

function setFace(surface: PdfSurface, bold: boolean, pt: number = printStatistics.tablePt): void {
  surface.setFont(fontOf(surface), bold ? 'bold' : 'normal');
  surface.setFontSize(pt);
  surface.setTextColor(printColors.ink);
}

/** Innenabstand: Zahlen stehen mittig und brauchen weniger Luft als linksbündige Namen. */
const padding = (column: StatColumn): number => (isCentered(column) ? printStatistics.figurePadding : printStatistics.cellPadding);

/** Breite, die Überschrift und Zellen einer Spalte brauchen: ganze Texte (`whole`) oder nur ihr längstes Wort. */
function neededWidth(surface: PdfSurface, table: StatTable, index: number, whole: boolean): number {
  const column = table.columns[index];
  const parts = (text: string): string[] => (whole ? [text] : text.split(' '));
  setFace(surface, true);
  let widest = Math.max(...parts(column.label).map(p => surface.textWidth(p)));
  setFace(surface, column.kind === 'result');
  for (const row of table.rows) {
    widest = Math.max(widest, ...parts(cellText(column, row[index] ?? '')).map(p => surface.textWidth(p)));
  }
  return widest + 2 * padding(column) + printStatistics.widthSlack;
}

/**
 * Feste Breiten wie angegeben, der Rest gleich verteilt. Braucht ein Wort mehr Platz als seine Namens- oder Textspalte hat,
 * geben zuerst die geteilten Spalten nach (bis zu ihrer Überschrift, mindestens `numberMinWidth`).
 */
function columnWidths(surface: PdfSurface, table: StatTable, total: number): { widths: number[]; wordsFit: boolean } {
  // Eine feste Breite ist die Untergrenze: eine Zahlenspalte wird nie schmaler als Überschrift und Zellen (@DR-071).
  const fixed = new Map<number, number>(table.columns.flatMap((column, i) => (column.width === undefined ? []
    : [[i, isCentered(column) ? Math.max(column.width, neededWidth(surface, table, i, true)) : column.width]])));
  const sharedCount = (): number => table.columns.length - fixed.size;
  const fixedSum = (): number => [...fixed.values()].reduce((sum, w) => sum + w, 0);
  const share = (): number => (total - fixedSum()) / Math.max(1, sharedCount());
  const floor = Math.max(printStatistics.numberMinWidth, ...table.columns.flatMap((column, i) =>
    (column.width === undefined && !isWordColumn(column) ? [neededWidth(surface, table, i, true)] : [])));
  const needs = table.columns.map((column, i) => (isWordColumn(column) ? neededWidth(surface, table, i, false) : 0));
  needs.forEach((need, i) => {
    const current = fixed.get(i) ?? share();
    if (need > current) {
      const others = sharedCount() - (fixed.has(i) ? 0 : 1);
      const room = total - (fixedSum() - (fixed.get(i) ?? 0)) - others * floor;
      fixed.set(i, Math.max(current, Math.min(need, room)));
    }
  });
  const rest = share();
  const widths = table.columns.map((_, i) => fixed.get(i) ?? rest);
  return { widths, wordsFit: needs.every((need, i) => need <= (widths[i] ?? 0) + printStatistics.widthSlack) };
}

function wrap(surface: PdfSurface, column: StatColumn, text: string, width: number): string[] {
  return text === '' ? [] : surface.splitText(text, width - 2 * padding(column));
}

const heightOf = (lines: readonly string[][]): number =>
  Math.max(1, ...lines.map(l => l.length)) * lineHeight(printStatistics.tablePt) + 2 * printStatistics.cellPadding;

export function measureStatisticsTable(surface: PdfSurface, table: StatTable, total: number = statisticsContentWidth(surface)): MeasuredStatTable {
  const { widths, wordsFit } = columnWidths(surface, table, total);
  setFace(surface, true);
  const headLines = table.columns.map((column, i) => wrap(surface, column, column.label, widths[i] ?? 0));
  const rowLines = table.rows.map(row => table.columns.map((column, i) => {
    setFace(surface, column.kind === 'result');
    return wrap(surface, column, cellText(column, row[i] ?? ''), widths[i] ?? 0);
  }));
  return { widths, wordsFit, headLines, headHeight: heightOf(headLines), rowLines, rowHeights: rowLines.map(heightOf) };
}

export function measureStatisticsLegend(surface: PdfSurface, legend: readonly string[] = []): MeasuredLegend {
  setFace(surface, false, printStatistics.legendPt);
  const lines = legend.flatMap(entry => surface.splitText(entry, statisticsContentWidth(surface)));
  return { lines, height: lines.length === 0 ? 0 : printStatistics.legendGap + lines.length * lineHeight(printStatistics.legendPt) };
}

export function drawStatisticsLegend(surface: PdfSurface, legend: MeasuredLegend, top: number): void {
  if (legend.lines.length === 0) {
    return;
  }
  const step = lineHeight(printStatistics.legendPt);
  surface.tagged('P', {}, () => {
    setFace(surface, false, printStatistics.legendPt);
    legend.lines.forEach((line, i) => surface.text(line, printPage.margin.left,
      centeredBaseline(top + printStatistics.legendGap + (i + 1 / 2) * step, printStatistics.legendPt)));
  });
}

interface Box {
  left: number;
  top: number;
  accent: PdfAccent;
}

/** Senkrechte Trennlinien und die Akzentlinien unter Kopf und letzter Zeile, Artefakt. */
function drawRules(surface: PdfSurface, widths: readonly number[], box: Box, headHeight: number, bottom: number): void {
  const total = widths.reduce((sum, w) => sum + w, 0);
  surface.artifact(() => {
    surface.setDrawColor([...printTableGrid.color]);
    surface.setLineWidth(printStatistics.columnRule);
    let x = box.left;
    for (const width of widths.slice(0, -1)) {
      x += width;
      surface.line(x, box.top, x, bottom);
    }
    surface.setDrawColor(rgbOf(box.accent.line));
    surface.setLineWidth(printStroke.thead);
    surface.line(box.left, box.top + headHeight, box.left + total, box.top + headHeight);
    surface.line(box.left, bottom, box.left + total, bottom);
  });
}

interface RowDraw {
  cells: readonly string[][];
  top: number;
  height: number;
  head: boolean;
}

function drawCells(surface: PdfSurface, columns: readonly StatColumn[], widths: readonly number[], row: RowDraw, left: number): void {
  let x = left;
  columns.forEach((column, i) => {
    const width = widths[i] ?? 0;
    const lines = row.cells[i] ?? [];
    const center = isCentered(column);
    const at = center ? x + width / 2 : x + printStatistics.cellPadding;
    const attrs = row.head ? { scope: 'Column' as const, ...(column.spoken === undefined ? {} : { actualText: column.spoken }) } : {};
    surface.tagged(row.head ? 'TH' : 'TD', attrs, () => {
      setFace(surface, row.head || column.kind === 'result');
      lines.forEach((line, k) => surface.text(
        line, at,
        centeredBaseline(row.top + row.height / 2 + (k - (lines.length - 1) / 2) * lineHeight(printStatistics.tablePt), printStatistics.tablePt),
        center ? { align: 'center' } : undefined,
      ));
    });
    x += width;
  });
}

/** Zeichnet Kopf und die Zeilen `[from, to)` ab der linken oberen Ecke. Rückgabe: Unterkante. */
export function drawStatisticsTableSlice(
  surface: PdfSurface, table: StatTable, measured: MeasuredStatTable, rowRange: { from: number; to: number }, box: Box,
): number {
  const { widths, headHeight, rowHeights } = measured;
  const total = widths.reduce((sum, w) => sum + w, 0);
  const rows: RowDraw[] = [{ cells: measured.headLines, top: box.top, height: headHeight, head: true }];
  let y = box.top + headHeight;
  for (let index = rowRange.from; index < rowRange.to; index++) {
    rows.push({ cells: measured.rowLines[index] ?? [], top: y, height: rowHeights[index] ?? 0, head: false });
    y += rowHeights[index] ?? 0;
  }
  // Flächen und Linien zuerst (Artefakt), dann die Struktur mit allen Texten. Kopf und jede zweite Zeile getönt.
  surface.artifact(() => {
    surface.setFillColor(rgbOf(box.accent.tint));
    rows.forEach((row, i) => {
      if (row.head || i % 2 === 0) { surface.rect(box.left, row.top, total, row.height, 'F'); }
    });
  });
  drawRules(surface, widths, box, headHeight, y);
  surface.tagged('Table', {}, () => {
    for (const row of rows) {
      surface.tagged('TR', {}, () => drawCells(surface, table.columns, widths, row, box.left));
    }
  });
  return y;
}
