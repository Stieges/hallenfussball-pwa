/**
 * Tabellen des Statistik-Berichts auf der Zeichenschicht (@DR-071: jede Zahl lässt sich ihrer Überschrift zuordnen; @DR-059
 * Kürzel vorgelesen; @DR-017 schwarzweiß; Struktur @DR-058). Zahlenspalten schmal und gleich breit direkt neben der
 * Namensspalte, mittig, mit feinen senkrechten Linien; die Ergebnisspalte zuletzt und fett; „0“ steht außer in der
 * Ergebnisspalte als „–“. Kopf und Streifen als graue Flächen, Text schwarz. Eine Tabelle über mehrere Seiten ist je
 * Seite eine `Table` mit wiederholtem Kopf. Erst messen, dann je Seite zeichnen (`statisticsFlow`); Maße: `printStatistics`.
 */
import { printColors, printPage, printStroke, printUnit } from '../../../design-tokens/print';
import { printStatistics } from '../../../design-tokens/print-statistics';
import { fontOf } from '../fonts';
import { centeredBaseline } from '../model/text';
import type { PdfSurface, Rgb } from '../surface/types';

export interface StatColumn {
  label: string;
  kind: 'rank' | 'name' | 'text' | 'number' | 'result';
  /** Ausgeschrieben vorgelesen, wenn die Überschrift ein Kürzel ist (@DR-059). */
  spoken?: string;
}

export interface StatTable {
  columns: StatColumn[];
  rows: string[][];
  /** Erklärt die Kürzel, direkt unter der Tabelle. */
  legend?: string;
}

export interface MeasuredStatTable {
  widths: number[];
  headLines: string[][];
  headHeight: number;
  rowLines: string[][][];
  rowHeights: number[];
  legendLines: string[];
  legendHeight: number;
}

const lineHeight = (pt: number): number => pt * printStatistics.lineEm * printUnit.mmPerPt;
/** Zuschlag gegen Rundung, damit das längste Wort einer Spalte nicht umbricht. */
const SLACK = printStatistics.widthSlack;

const isCentered = (column: StatColumn): boolean => column.kind !== 'name' && column.kind !== 'text';
const isFigure = (column: StatColumn): boolean => column.kind === 'number' || column.kind === 'result';

function cellText(column: StatColumn, value: string): string {
  return column.kind === 'number' && value === '0' ? '–' : value;
}

function setFace(surface: PdfSurface, bold: boolean, pt: number = printStatistics.tablePt): void {
  surface.setFont(fontOf(surface), bold ? 'bold' : 'normal');
  surface.setFontSize(pt);
  surface.setTextColor(printColors.ink);
}

/** Breite, die Überschrift und Zellen einer Spalte ohne Umbruch brauchen (mit Innenabstand). */
function naturalWidth(surface: PdfSurface, table: StatTable, index: number): number {
  const column = table.columns[index];
  setFace(surface, true);
  let widest = surface.textWidth(column.label);
  setFace(surface, column.kind === 'result');
  for (const row of table.rows) {
    widest = Math.max(widest, surface.textWidth(cellText(column, row[index] ?? '')));
  }
  return widest + 2 * printStatistics.cellPadding + SLACK;
}

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

function columnWidths(surface: PdfSurface, table: StatTable): number[] {
  const natural = table.columns.map((_, i) => naturalWidth(surface, table, i));
  const figureWidth = Math.max(printStatistics.numberMinWidth, ...natural.filter((_, i) => isFigure(table.columns[i])));
  const widths = table.columns.map((column, i) => {
    const own = natural[i] ?? 0;
    if (column.kind === 'rank') { return Math.max(own, printStatistics.rankMinWidth); }
    if (column.kind === 'name') { return clamp(own, printStatistics.nameMinWidth, printStatistics.nameMaxWidth); }
    if (column.kind === 'text') { return Math.min(own, printStatistics.textMaxWidth); }
    return figureWidth;
  });
  // Passt die Tabelle nicht in den Satzspiegel, geben Namens- und Textspalten nach.
  const content = surface.pageSize().width - printPage.margin.left - printPage.margin.right;
  let over = widths.reduce((sum, w) => sum + w, 0) - content;
  for (const kind of ['name', 'text'] as const) {
    table.columns.forEach((column, i) => {
      if (column.kind === kind && over > 0) {
        const cut = Math.min(over, (widths[i] ?? 0) - printStatistics.shrinkMinWidth);
        widths[i] = (widths[i] ?? 0) - Math.max(0, cut);
        over -= Math.max(0, cut);
      }
    });
  }
  return widths;
}

function wrap(surface: PdfSurface, text: string, width: number): string[] {
  return text === '' ? [] : surface.splitText(text, width - 2 * printStatistics.cellPadding);
}

const heightOf = (lines: readonly string[][]): number =>
  Math.max(1, ...lines.map(l => l.length)) * lineHeight(printStatistics.tablePt) + 2 * printStatistics.cellPadding;

export function measureStatisticsTable(surface: PdfSurface, table: StatTable): MeasuredStatTable {
  const widths = columnWidths(surface, table);
  setFace(surface, true);
  const headLines = table.columns.map((column, i) => wrap(surface, column.label, widths[i] ?? 0));
  const rowLines = table.rows.map(row => table.columns.map((column, i) => {
    setFace(surface, column.kind === 'result');
    return wrap(surface, cellText(column, row[i] ?? ''), widths[i] ?? 0);
  }));
  let legendLines: string[] = [];
  if (table.legend !== undefined) {
    setFace(surface, false, printStatistics.legendPt);
    legendLines = surface.splitText(table.legend, surface.pageSize().width - printPage.margin.left - printPage.margin.right);
  }
  return {
    widths,
    headLines,
    headHeight: heightOf(headLines),
    rowLines,
    rowHeights: rowLines.map(heightOf),
    legendLines,
    legendHeight: legendLines.length === 0 ? 0 : printStatistics.legendGap + legendLines.length * lineHeight(printStatistics.legendPt),
  };
}

/** Fläche der Zeile (Kopf oder Streifen), Artefakt. */
function fillRow(surface: PdfSurface, total: number, top: number, height: number, fill: Rgb): void {
  surface.artifact(() => {
    surface.setFillColor(fill);
    surface.rect(printPage.margin.left, top, total, height, 'F');
  });
}

/** Kopflinien oben und unten sowie die senkrechten Trennlinien zwischen den Spalten, Artefakt. */
function drawRules(surface: PdfSurface, widths: readonly number[], top: number, headHeight: number, bottom: number): void {
  const left = printPage.margin.left;
  const total = widths.reduce((sum, w) => sum + w, 0);
  surface.artifact(() => {
    surface.setDrawColor(printColors.ink);
    surface.setLineWidth(printStroke.thead);
    surface.line(left, top, left + total, top);
    surface.line(left, top + headHeight, left + total, top + headHeight);
    surface.setLineWidth(printStatistics.columnRule);
    let x = left;
    for (const width of widths.slice(0, -1)) {
      x += width;
      surface.line(x, top, x, bottom);
    }
  });
}

interface RowDraw {
  cells: readonly string[][];
  top: number;
  height: number;
  head: boolean;
}

function drawCells(surface: PdfSurface, columns: readonly StatColumn[], widths: readonly number[], row: RowDraw): void {
  let x = printPage.margin.left;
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

/** Zeichnet Kopf und die Zeilen `[from, to)` ab `top`, mit Legende, wenn verlangt. Rückgabe: Unterkante. */
export function drawStatisticsTableSlice(
  surface: PdfSurface, table: StatTable, measured: MeasuredStatTable,
  rowRange: { from: number; to: number }, top: number, options: { legend: boolean },
): number {
  const { widths, headHeight, rowHeights } = measured;
  const total = widths.reduce((sum, w) => sum + w, 0);
  const rows: RowDraw[] = [{ cells: measured.headLines, top, height: headHeight, head: true }];
  let y = top + headHeight;
  for (let index = rowRange.from; index < rowRange.to; index++) {
    rows.push({ cells: measured.rowLines[index] ?? [], top: y, height: rowHeights[index] ?? 0, head: false });
    y += rowHeights[index] ?? 0;
  }
  // Flächen und Linien zuerst (Artefakt), dann die Struktur mit allen Texten
  fillRow(surface, total, top, headHeight, [...printStatistics.headFill]);
  rows.slice(1).forEach((row, i) => {
    if ((rowRange.from + i) % 2 === 0) { fillRow(surface, total, row.top, row.height, [...printStatistics.zebraFill]); }
  });
  drawRules(surface, widths, top, headHeight, y);
  surface.tagged('Table', {}, () => {
    for (const row of rows) {
      surface.tagged('TR', {}, () => drawCells(surface, table.columns, widths, row));
    }
  });
  if (options.legend && measured.legendLines.length > 0) {
    const step = lineHeight(printStatistics.legendPt);
    surface.tagged('P', {}, () => {
      setFace(surface, false, printStatistics.legendPt);
      measured.legendLines.forEach((line, i) => surface.text(line, printPage.margin.left, centeredBaseline(y + printStatistics.legendGap + (i + 1 / 2) * step, printStatistics.legendPt)));
    });
    y += measured.legendHeight;
  }
  return y;
}
