/**
 * Tabellen des Statistik-Reports auf der Zeichenschicht (Task 16, @ET-053, @ET-054; Struktur @DR-058-Muster): Kopf und Streifen als Flächen,
 * die Kopfzellen „Gelb“, „Gelb-Rot“ und „Rot“ in Kartenfarbe (Karten-Farben nur für Karten), Texte in Lesereihenfolge. Spaltenbreiten sind
 * fest; was nicht in die Zelle passt, bricht um, die Zeile wird höher. Eine Tabelle über mehrere Seiten ist je Seite eine `Table`
 * mit wiederholtem Kopf (`TH`, scope Spalte); jede Zeile hat gleich viele Zellen. Rein zeichnend: die Maße stehen in `printStatistics`.
 */
import { printColors, printPage, printStroke, printUnit } from '../../../design-tokens/print';
import { printStatistics } from '../../../design-tokens/print-statistics';
import { fontOf } from '../fonts';
import { pdfKartenFarben } from '../kartenFarben';
import { centeredBaseline } from '../model/text';
import type { PdfSurface, Rgb } from '../surface/types';

export type CardKind = 'yellow' | 'yellowRed' | 'red';

export interface StatColumn {
  label: string;
  /** Breite in mm. */
  width: number;
  /** Kopfzelle in Kartenfarbe. */
  card?: CardKind;
}

export interface StatTable {
  columns: readonly StatColumn[];
  rows: ReadonlyArray<readonly string[]>;
}

interface Measured {
  lines: string[][];
  height: number;
}

const lineHeight = (): number => printStatistics.tablePt * printStatistics.lineEm * printUnit.mmPerPt;
const rightPad = (column: StatColumn, head: boolean): number => (head && column.card === 'yellowRed' ? printStatistics.cornerFactor : 1) * printStatistics.cellPadding;

/** Zeilen je Zelle und Höhe der Zeile (mindestens eine Zeile, auch bei leeren Zellen). */
function measure(surface: PdfSurface, columns: readonly StatColumn[], cells: readonly string[], head: boolean): Measured {
  surface.setFont(fontOf(surface), head ? 'bold' : 'normal');
  surface.setFontSize(printStatistics.tablePt);
  const lines = columns.map((column, i) => {
    const text = cells[i] ?? '';
    return text === '' ? [] : surface.splitText(text, column.width - printStatistics.cellPadding - rightPad(column, head));
  });
  const count = Math.max(1, ...lines.map(l => l.length));
  return { lines, height: count * lineHeight() + 2 * printStatistics.cellPadding };
}

const cardFill = (kind: CardKind): Rgb => (kind === 'red' ? pdfKartenFarben.red : pdfKartenFarben.yellow);

/** Flächen der Zeile: Streifen oder Kopf, darüber die Kartenfarben mit Trennlinie und Ecke bei „Gelb-Rot“. Alles Artefakt. */
function drawRowGraphics(surface: PdfSurface, columns: readonly StatColumn[], top: number, height: number, fill: Rgb | undefined, head: boolean): void {
  const left = printPage.margin.left;
  if (fill) {
    surface.setFillColor(fill);
    surface.rect(left, top, columns.reduce((sum, c) => sum + c.width, 0), height, 'F');
  }
  if (!head) {
    return;
  }
  let x = left;
  for (const column of columns) {
    if (column.card) {
      surface.setFillColor(cardFill(column.card));
      surface.rect(x, top, column.width, height, 'F');
      if (column.card === 'yellowRed') {
        // weiße Trennlinie an der linken Kante („Gelb“ und „Gelb-Rot“ bleiben zwei Zellen), rote Ecke im verbreiterten rechten Rand
        const corner = rightPad(column, true);
        surface.setDrawColor(printColors.paper);
        surface.setLineWidth(printStroke.thead);
        surface.line(x, top, x, top + height);
        surface.setFillColor(pdfKartenFarben.red);
        surface.triangle(x + column.width, top, x + column.width, top + height, x + column.width - corner, top + height, 'F');
      }
    }
    x += column.width;
  }
}

/** Texte einer Zeile als Zellen (`TH` oder `TD`), jede Zelle ein Element, auch die leere. */
function drawRowCells(surface: PdfSurface, columns: readonly StatColumn[], measured: Measured, top: number, head: boolean): void {
  const family = fontOf(surface);
  let x = printPage.margin.left;
  columns.forEach((column, i) => {
    const lines = measured.lines[i] ?? [];
    const color = head && column.card ? (column.card === 'red' ? pdfKartenFarben.textOnRed : pdfKartenFarben.textOnYellow) : printColors.ink;
    const cellX = x + printStatistics.cellPadding;
    surface.tagged(head ? 'TH' : 'TD', head ? { scope: 'Column' } : {}, () => {
      surface.setFont(family, head ? 'bold' : 'normal');
      surface.setFontSize(printStatistics.tablePt);
      surface.setTextColor(color);
      lines.forEach((line, k) => surface.text(line, cellX, centeredBaseline(top + measured.height / 2 + (k - (lines.length - 1) / 2) * lineHeight(), printStatistics.tablePt)));
    });
    x += column.width;
  });
}

/**
 * Zeichnet die Tabelle ab `top` auf der aktuellen Seite und läuft bei Bedarf auf neue Seiten (Kopf wiederholt).
 * Rückgabe: Unterkante der Tabelle auf der letzten Seite.
 */
export function drawStatisticsTable(surface: PdfSurface, table: StatTable, top: number): number {
  const head = measure(surface, table.columns, table.columns.map(c => c.label), true);
  const rows = table.rows.map(cells => measure(surface, table.columns, cells, false));
  const limit = surface.pageSize().height - printStatistics.bottomMargin;
  let y = top;
  let next = 0;
  do {
    let used = y + head.height;
    const pageRows: number[] = [];
    while (next < rows.length && (pageRows.length === 0 || used + (rows[next]?.height ?? 0) <= limit)) {
      used += rows[next]?.height ?? 0;
      pageRows.push(next);
      next += 1;
    }
    // Flächen zuerst (Artefakt), dann die Struktur mit allen Texten
    drawRowGraphics(surface, table.columns, y, head.height, [...printStatistics.headFill], true);
    let rowTop = y + head.height;
    for (const index of pageRows) {
      drawRowGraphics(surface, table.columns, rowTop, rows[index]?.height ?? 0, index % 2 === 0 ? [...printStatistics.zebraFill] : undefined, false);
      rowTop += rows[index]?.height ?? 0;
    }
    surface.tagged('Table', {}, () => {
      surface.tagged('TR', {}, () => drawRowCells(surface, table.columns, head, y, true));
      let cursor = y + head.height;
      for (const index of pageRows) {
        const measured = rows[index];
        if (measured) {
          const at = cursor;
          surface.tagged('TR', {}, () => drawRowCells(surface, table.columns, measured, at, false));
          cursor += measured.height;
        }
      }
    });
    y = used;
    if (next < rows.length) {
      surface.addPage();
      y = printStatistics.continueTop;
    }
  } while (next < rows.length);
  return y;
}
