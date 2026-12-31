/**
 * Zeile der Finalrunde eines beendeten oder ausgefallenen Spiels mit feststehenden Teams (@DR-074, @DR-001). Rein. Ohne
 * Schreiblinien und Herkunft steht der Inhalt mittig: Der Block der Ergebnisspalte (Ziffern, „nach Verlängerung“ bzw.
 * Strafstoß-Ergebnis mit Beschriftung, Kennzeichen) hat oben und unten gleich viel Luft, mindestens `printMatchTable.edgeAir`.
 * Nummer, Zeit, Feld, Teams und Schiedsrichter teilen die Mitte der Hauptziffern, damit Ergebnis und Paarung auf einer Höhe
 * gelesen werden. Neben dem Ergebnis (Spalte `shootout`) steht das Strafstoß-Ergebnis mit Beschriftung mittig zu den Ziffern.
 *
 * Alle Lagen zuerst relativ zur Mitte der Hauptziffern (nach unten positiv), dann an die Zeile gelegt.
 */
import { printType } from '../../../design-tokens/print';
import { printFinals, printMatchRow, printMatchTable, printWriteLine } from '../../../design-tokens/print-sheet';
import { column, nameLinesIn, refereeLinesIn, type RowSource, type RowTexts } from './matchRows';
import type { TextMeasure } from './measure';
import { advanceMm, ascent, centeredBaseline, inkBottom, inkTop, run } from './text';
import type { ColumnModel, MatchRowModel, TextRun } from './types';

/** Beendet oder ausgefallen und beide Teams fest: Dann gibt es weder Schreiblinien noch Herkunft. */
export function isDoneRow(src: RowSource): boolean {
  return (src.state.kind === 'final' || src.state.kind === 'skipped') && src.homeOrigin === undefined && src.awayOrigin === undefined;
}

/** Halbe Versalhöhe: so weit liegt die Grundlinie unter der Mitte. */
const half = (pt: number): number => centeredBaseline(0, pt);

/**
 * Ergebnisinhalt relativ zur Mitte der Hauptziffern. `up`/`down`: Tinte in der Spalte „Ergebnis“, nach ihr steht der Block mittig;
 * `besideUp`/`besideDown`: Tinte daneben (Spalte `shootout`), sie muss nur in die Zeile passen.
 */
interface Block { runs: TextRun[]; up: number; down: number; besideUp: number; besideDown: number }

function resultBlock(src: RowSource, cols: ColumnModel[], texts: RowTexts): Block {
  const result = column(cols, 'result');
  const cx = (result?.x ?? 0) + (result?.w ?? 0) / 2;
  if (src.state.kind !== 'final') {
    const pt = texts.skippedPt((result?.w ?? 0) - 2 * printMatchTable.nameInner);
    return { runs: [run(texts.skipped, cx, half(pt), pt, 'bold', 'center')], up: half(pt), down: half(pt) + inkBottom(texts.skipped, pt), besideUp: 0, besideDown: 0 };
  }
  const { scoreA, scoreB, penalty, afterOvertime } = src.state;
  const digits = half(printType.result);
  const runs = [
    run(String(scoreA), cx - printMatchTable.scoreGap, digits, printType.result, 'bold', 'right'),
    run(':', cx, half(printType.resultColon), printType.resultColon, 'bold', 'center'),
    run(String(scoreB), cx + printMatchTable.scoreGap, digits, printType.result, 'bold', 'left'),
  ];
  const up = digits;
  let down = digits;
  let besideUp = 0;
  let besideDown = 0;
  const beside = column(cols, 'shootout');
  const gap = printMatchTable.stackGap;
  const small = printFinals.smallPt;
  if (penalty) {
    // Neben dem Ergebnis: Stand und Beschriftung als eigener Block mittig zu den Ziffern; darunter: unter den Ziffern
    const valueCap = 2 * half(printType.body);
    const toLabel = printFinals.textGap + ascent(small);
    const height = valueCap + toLabel + inkBottom(texts.shootout, small);
    let value = beside ? valueCap - height / 2 : digits + printMatchTable.secondGap + valueCap;
    if (beside && src.markText !== undefined) {
      // Die Beschriftung endet auf der Grundlinie der Ziffern und so um `secondGap` über dem Kennzeichen, das in der Nachbarspalte
      // beginnt: seitlich ist zwischen den beiden Wörtern kaum Platz
      value -= Math.max(0, value + toLabel + inkBottom(texts.shootout, small) - digits);
    }
    const label = value + toLabel;
    const x = beside ? beside.x + printWriteLine.nameInset + (2 * printWriteLine.small + printWriteLine.smallColon) / 2 : cx;
    runs.push(run(`${penalty.a} : ${penalty.b}`, x, value, printType.body, 'bold', 'center'));
    runs.push(beside ? run(texts.shootout, beside.x + beside.w, label, small, 'normal', 'right') : run(texts.shootout, cx, label, small, 'normal', 'center'));
    if (beside) {
      besideUp = valueCap - value;
      besideDown = label + inkBottom(texts.shootout, small);
    } else {
      down = label + inkBottom(texts.shootout, small);
    }
  } else if (afterOvertime) {
    const base = beside ? half(small) : digits + printMatchTable.secondGap + inkTop(texts.overtime, small);
    runs.push(beside ? run(texts.overtime, beside.x + beside.w, base, small, 'normal', 'right') : run(texts.overtime, cx, base, small, 'normal', 'center'));
    if (beside) {
      besideUp = inkTop(texts.overtime, small) - base;
      besideDown = base + inkBottom(texts.overtime, small);
    } else {
      down = base + inkBottom(texts.overtime, small);
    }
  }
  if (src.markText !== undefined) {
    // Direkt unter den Ziffern mit deren Abstand, unter einer zweiten Zeile im Zeilenabstand
    const base = Math.max(digits + printMatchTable.secondGap, down + gap) + inkTop(src.markText, printType.mark);
    runs.push(run(src.markText, cx, base, printType.mark, 'normal', 'center'));
    down = base + inkBottom(src.markText, printType.mark);
  }
  return { runs, up, down, besideUp, besideDown };
}

/** Wie weit Namen und Schiedsrichter-Eintrag über und unter ihre Mitte reichen. */
function sidesReach(src: RowSource, cols: ColumnModel[], measure: TextMeasure): number {
  const reach = (lines: number, pt: number): number => (lines === 0 ? 0 : ((lines - 1) / 2) * advanceMm(pt, printMatchRow.lineHeight) + ascent(pt) - half(pt));
  const home = column(cols, 'home');
  const away = column(cols, 'away');
  const referee = column(cols, 'referee');
  return Math.max(
    reach(Math.max(home ? nameLinesIn(src.home, home, measure).length : 1, away ? nameLinesIn(src.away, away, measure).length : 1), printType.body),
    referee ? reach(refereeLinesIn(src.referee, referee, measure, printFinals.refInset).length, printMatchTable.refPt) : 0
  );
}

/**
 * Höhe der Zeile: mindestens `height` (die Höhe mit Schreiblinien, damit sich die Seite möglichst nicht ändert), höher nur, wenn
 * der Ergebnisblock samt Luft oder mehrzeilige Namen sonst nicht passen. Die Beschriftungen zählen hier mit Unterlänge.
 */
export function doneRowHeight(src: RowSource, cols: ColumnModel[], measure: TextMeasure, height: number): number {
  // Für die Höhe stehen Platzhalter mit Ober- und Unterlänge für die übersetzten Wörter
  const texts: RowTexts = { skipped: 'Ag', overtime: 'Ag', shootout: 'Ag', skippedPt: () => printType.result };
  const block = resultBlock(src, cols, texts);
  const air = printMatchTable.edgeAir;
  const blockH = block.up + block.down;
  const names = sidesReach(src, cols, measure);
  // Was neben dem Ergebnis über den mittigen Block hinausragt, braucht oben bzw. unten zusätzlich Luft
  const beside = Math.max(0, block.besideUp - block.up, block.besideDown - block.down);
  return Math.max(height, blockH + 2 * (air + beside), blockH + 2 * (air + names - block.up), 2 * (block.up + names + air) - blockH);
}

/** Baut die Zeile an `top` mit `height` aus `doneRowHeight`. */
export function buildDoneRow(
  src: RowSource, cols: ColumnModel[], top: number, height: number, zebra: boolean, texts: RowTexts, measure: TextMeasure, bounds: { left: number; width: number }
): MatchRowModel {
  const block = resultBlock(src, cols, texts);
  const mid = top + (height - block.up - block.down) / 2 + block.up;
  const get = (key: ColumnModel['key']): ColumnModel => column(cols, key) ?? { key, x: 0, w: 0 };
  const centered = (text: string, x: number, pt: number, weight: 'normal' | 'bold', align: TextRun['align']): TextRun => run(text, x, mid + half(pt), pt, weight, align);
  const lineRuns = (lines: string[], x: number, pt: number, align: TextRun['align']): TextRun[] =>
    lines.map(text => centered(text, x, pt, 'normal', align)).map((r, i) => ({ ...r, y: r.y + (i - (lines.length - 1) / 2) * advanceMm(pt, printMatchRow.lineHeight) }));
  const side = (name: string, key: 'home' | 'away'): MatchRowModel['home'] => {
    const col = get(key);
    const lines = nameLinesIn(name, col, measure);
    const x = key === 'home' ? col.x + col.w - printMatchTable.nameInner : col.x + printMatchTable.nameInner;
    return { name: lines, runs: lineRuns(lines, x, printType.body, key === 'home' ? 'right' : 'left') };
  };
  const nr = get('nr');
  const runs = block.runs.map(r => ({ ...r, y: mid + r.y }));
  const marks = src.markText === undefined ? [] : [src.markText];
  const cell: MatchRowModel['cell'] = src.state.kind === 'final'
    ? { kind: 'score', a: String(src.state.scoreA), b: String(src.state.scoreB), marks, runs }
    : { kind: 'text', text: texts.skipped, runs };
  const model: MatchRowModel = {
    matchId: src.matchId,
    number: src.number,
    box: { x: bounds.left, y: top, w: bounds.width, h: height },
    zebra,
    nr: centered(String(src.number), nr.x + nr.w / 2, printType.nr, 'normal', 'center'),
    time: centered(src.time, get('time').x + printFinals.timeInset, printType.time, 'bold', 'left'),
    home: side(src.home, 'home'),
    cell,
    away: side(src.away, 'away'),
    lines: [],
  };
  const refCol = column(cols, 'referee');
  const refLines = refCol ? refereeLinesIn(src.referee, refCol, measure, printFinals.refInset) : [];
  if (refCol && refLines.length > 0) { model.referee = lineRuns(refLines, refCol.x + printFinals.refInset, printMatchTable.refPt, 'left'); }
  const fieldCol = column(cols, 'field');
  if (fieldCol && src.field !== undefined) { model.field = centered(src.field, fieldCol.x + fieldCol.w / 2, printType.nr, 'normal', 'center'); }
  return model;
}
