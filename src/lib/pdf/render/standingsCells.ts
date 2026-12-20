/**
 * Zellen einer Tabelle mit Raster aus dem Modell lesen (Task 13, @DR-058): `StandingsTableBlock` hält Raster und Textstücke flach;
 * die Zellen ergeben sich aus den Linien. Waagerechte Linien trennen die Zeilen, senkrechte die Spalten; ein Textstück gehört in die
 * Zelle, in der sein Ankerpunkt (`x`, Grundlinie `y`) liegt. Rein, ohne Zeichnen. Die Folge der Textstücke bleibt wie im Modell, wenn
 * das Modell Zeile für Zeile und in jeder Zeile Spalte für Spalte ausgibt (so baut es `tablesModel`).
 */
import { printTableGrid } from '../../../design-tokens/print-sheet';
import type { Segment, TextRun } from '../model/types';

const EPS = printTableGrid.cellMatch;

/** Sortierte, zusammengefasste Werte. */
function distinct(values: number[]): number[] {
  return [...values].sort((a, b) => a - b).filter((value, index, all) => index === 0 || value - (all[index - 1] ?? value) > EPS);
}

/** Index des Streifens, in dem `value` liegt (Grenzen `edges`, mindestens zwei). */
function bandOf(edges: readonly number[], value: number): number {
  const last = edges.length - 2;
  for (let i = 0; i <= last; i++) {
    if (value < (edges[i + 1] ?? Infinity) - EPS) {
      return Math.max(i, 0);
    }
  }
  return last;
}

/**
 * Zeilen und Spalten der Zellen: `rows[r][c]` sind die Textstücke der Zelle in Zeile `r` und Spalte `c`. Zeile 0 ist der Kopf.
 * Ohne Linien (keine Zeilen und Spalten erkennbar) kommt eine einzige Zelle mit allen Stücken.
 */
export function cellsOf(grid: readonly Segment[], runs: readonly TextRun[]): TextRun[][][] {
  const ys = distinct(grid.filter(s => Math.abs(s.y1 - s.y2) < EPS).map(s => s.y1));
  const xs = distinct(grid.filter(s => Math.abs(s.x1 - s.x2) < EPS).map(s => s.x1));
  if (ys.length < 2 || xs.length < 2) {
    return [[[...runs]]];
  }
  const rows: TextRun[][][] = Array.from({ length: ys.length - 1 }, () => Array.from({ length: xs.length - 1 }, () => []));
  for (const run of runs) {
    rows[bandOf(ys, run.y)]?.[bandOf(xs, run.x)]?.push(run);
  }
  return rows;
}
