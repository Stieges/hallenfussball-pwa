/**
 * Tabelle mit Raster zeichnen (T7b, @DR-035; im Endstand auch Finalrunde @DR-054 und Siegerehrung @DR-052; Struktur Task 13,
 * @DR-058, @DR-059): helle Flächen für Kopf, Spalten und Zebra, das graue Raster, Akzentlinien zwischen den Runden, die kräftige Linie
 * unter dem Kopf der Torschützenliste, das Gruppenzeichen im Kopf und alle Texte in Lesereihenfolge. Das Modell hat alles gemessen;
 * hier steht keine Rechnung. Die Tabelle ist eine `Table`; die Zellen ergeben sich aus dem Raster (`standingsCells.ts`): die erste
 * Zeile `TH` (scope Spalte), alle weiteren `TD`, leere Zellen eingeschlossen. Der Buchstabe im Gruppenzeichen ist Zierrat
 * (die Gruppe nennt schon der Kopf der Teamspalte).
 */
import type { PdfSurface } from '../surface/types';
import { printColors } from '../../../design-tokens/print';
import { printCeremony } from '../../../design-tokens/print-endstand';
import { printRule, printTableGrid } from '../../../design-tokens/print-sheet';
import type { Segment, StandingsTableBlock } from '../model/types';
import type { PdfAccent } from '../pdfOptions';
import { drawCell, drawFill, drawGroupMark, drawRuns, isColon } from './runs';
import { cellsOf } from './standingsCells';
import { rgbOf, type Rgb } from './writeLine';

function drawSegments(surface: PdfSurface, segments: readonly Segment[], width: number, color: Rgb): void {
  surface.setDrawColor(color);
  surface.setLineWidth(width);
  for (const segment of segments) {
    surface.line(segment.x1, segment.y1, segment.x2, segment.y2);
  }
}

export function drawStandings(surface: PdfSurface, block: StandingsTableBlock, accent: PdfAccent): void {
  for (const fill of block.fills) {
    drawFill(surface, fill, accent);
  }
  drawSegments(surface, block.grid, printTableGrid.stroke, [...printTableGrid.color]);
  drawSegments(surface, block.accent ?? [], printRule.round, rgbOf(accent.line));
  drawSegments(surface, block.heavy ?? [], printCeremony.scorerHeadRule, [...printColors.ink]);
  if (block.group) {
    drawGroupMark(surface, block.group, accent);
  }
  // Das Gruppenzeichen steht im Modell als erstes Textstück (vor dem Kopf): es bleibt an seiner Stelle, aber als Artefakt
  const mark = block.group?.text;
  const rest = mark === undefined ? block.runs : block.runs.filter(run => run !== mark);
  if (mark !== undefined) {
    surface.artifact(() => drawRuns(surface, [mark]));
  }
  surface.tagged('Table', {}, () => {
    cellsOf([...block.grid, ...(block.accent ?? []), ...(block.heavy ?? [])], rest).forEach((cells, rowIndex) => {
      surface.tagged('TR', {}, () => {
        for (const runs of cells) {
          // Der Doppelpunkt der Tabelle ohne Ergebnisse (Spalte „Tore“) steht zum Eintragen da: Zierrat
          drawCell(surface, rowIndex === 0 ? 'TH' : 'TD', runs, rowIndex === 0 ? { scope: 'Column' } : {}, isColon);
        }
      });
    });
  });
}
