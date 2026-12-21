/**
 * Spieltabelle zeichnen (T7a, @DR-004, @DR-019, @DR-034; Struktur Task 13, @DR-058, @DR-059): Spaltenkopf, Zebra-Flächen,
 * Stundentrenner, Texte jeder Zeile in Lesereihenfolge (Nummer, Zeit, Gruppe, Heim, Ergebnis, Gast, Schiedsrichter) und die
 * Schreiblinien. Das Modell hat alles gemessen; hier steht keine Rechnung. Jede Tabelle ist eine `Table`: der Spaltenkopf eine `TR` mit
 * `TH` (scope Spalte), jedes Spiel eine `TR` mit je einer `TD` je Spalte, auch wenn sie leer ist. Linien und Flächen sind Artefakt.
 */
import type { PdfSurface } from '../surface/types';
import type { ColumnKey, ColumnModel, MatchHeadModel, MatchRowModel, MatchRowsBlock, TextRun } from '../model/types';
import type { PdfA11yTexts } from '../a11yTexts';
import { printTableGrid } from '../../../design-tokens/print-sheet';
import type { PdfAccent } from '../pdfOptions';
import { assertPartition } from './partition';
import { drawCell, drawFill, drawGroupMark, isColon } from './runs';
import { drawRule, drawWriteLines } from './writeLine';

/** Texte einer Zeile als eine geschlossene Folge: Nummer, Zeit, Feld, Gruppe, Heim, Ergebnis, Gast, Schiedsrichter (@DR-039). */
export function rowRuns(row: MatchRowModel): TextRun[] {
  return [row.nr, row.time, ...(row.field ? [row.field] : []), ...(row.group ? [row.group.text] : []), ...row.home.runs, ...row.cell.runs, ...row.away.runs, ...(row.referee ?? [])];
}

/** Welcher Spalte ein Textstück des Kopfes gehört: die Spalte, in der sein Ankerpunkt liegt. */
function columnOf(columns: readonly ColumnModel[], run: TextRun): ColumnModel | undefined {
  return columns.find(column => run.x >= column.x - printTableGrid.cellMatch && run.x <= column.x + column.w + printTableGrid.cellMatch);
}

/** Die Textstücke der Zelle einer Spalte; `rowRuns` setzt sie in derselben Folge wie die Spalten zusammen. */
function cellRuns(row: MatchRowModel, key: ColumnKey, columns: readonly ColumnModel[]): readonly TextRun[] {
  switch (key) {
    case 'nr': return [row.nr];
    case 'time': return [row.time];
    case 'field': return row.field ? [row.field] : [];
    case 'group': return row.group ? [row.group.text] : [];
    case 'home': return row.home.runs;
    // Die Paare „Verlängerung/Strafstoßschießen“ stehen neben dem Ergebnis in der eigenen Spalte, darunter in der Ergebnisspalte
    case 'result': return row.cell.runs.filter(run => columnOf(columns, run)?.key !== 'shootout');
    case 'shootout': return row.cell.runs.filter(run => columnOf(columns, run)?.key === 'shootout');
    case 'away': return row.away.runs;
    case 'referee': return row.referee ?? [];
  }
}

/** Zeichnet eine Spielzeile; `columns` sind die Spalten der Tabelle (jede bekommt eine Zelle). */
export function drawRow(surface: PdfSurface, row: MatchRowModel, accent: PdfAccent, columns: readonly ColumnModel[]): void {
  if (row.zebra) {
    drawFill(surface, { kind: 'zebra', ...row.box }, accent);
  }
  if (row.ruleAbove) {
    drawRule(surface, row.ruleAbove, accent);
  }
  if (row.group) {
    drawGroupMark(surface, row.group, accent);
  }
  // Die Zellen zusammen sind genau die Stücke der Zeile: sonst fehlte ein Wort im PDF (hf-709)
  const cells = columns.map(column => cellRuns(row, column.key, columns));
  assertPartition(cells, rowRuns(row), `Spiel ${row.number}`);
  surface.tagged('TR', {}, () => {
    columns.forEach((column, index) => {
      // Der Doppelpunkt zwischen leeren Schreiblinien ist Zierrat; zwischen zwei Ziffern gehört er zum Ergebnis
      const decorative = (column.key === 'result' || column.key === 'shootout') && row.cell.kind === 'lines' ? isColon : undefined;
      drawCell(surface, 'TD', cells[index] ?? [], {}, decorative);
    });
  });
  drawWriteLines(surface, row.lines);
}

/**
 * Spaltenkopf als `TR` mit einer `TH` je Spalte (scope Spalte). Die Kurzform „SR“ trägt den ausgeschriebenen Ersatztext
 * „Schiedsrichter“ (@DR-059); auf dem Papier bleibt sie wie sie ist.
 */
export function drawHead(surface: PdfSurface, head: MatchHeadModel, accent: PdfAccent, a11y: PdfA11yTexts): void {
  const labelsOf = head.columns.map(column => head.labels.filter(label => columnOf(head.columns, label) === column));
  assertPartition(labelsOf, head.labels, 'Spaltenkopf');
  surface.tagged('TR', {}, () => {
    head.columns.forEach((column, index) => {
      const labels = labelsOf[index] ?? [];
      const abbreviated = column.key === 'referee' && labels.some(label => label.text === a11y.refereeShort);
      drawCell(surface, 'TH', labels, { scope: 'Column', ...(abbreviated ? { actualText: a11y.refereeColumn } : {}) });
    });
  });
  drawRule(surface, head.rule, accent);
}

/** Zeichnet einen Block Gruppenspiele mit seinem Spaltenkopf als eine `Table` (jede Seite hat ihre eigene, @DR-058). */
export function drawMatchRows(surface: PdfSurface, block: MatchRowsBlock, accent: PdfAccent, a11y: PdfA11yTexts): void {
  surface.tagged('Table', {}, () => {
    drawHead(surface, block.head, accent, a11y);
    for (const row of block.rows) {
      drawRow(surface, row, accent, block.head.columns);
    }
  });
}
