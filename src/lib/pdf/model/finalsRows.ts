/**
 * Zeilen der Finalrunde (@DR-019, @DR-034, @DR-037). Rein. Anders als bei den Gruppenspielen sitzt der Inhalt einer Zeile auf der
 * Schreiblinie: Nummer, Zeit, Name und die Ziffern eines Ergebnisses teilen eine Grundlinie knapp über ihr. Darunter steht
 * klein (7,5 pt) die Herkunft eines offenen Platzes („Sieger Spiel 25“) bzw. die Beschriftung kleiner Linien.
 *
 * Formeln (Tokens in `print-sheet.ts`): Linie = Oberkante + `above`, `above` = max(`minWriteSpace`, Namenszeilen über der Grundlinie);
 * darunter `below` (Herkunft samt Abstand). Stehen zwei kleine Paare (Verlängerung, Strafstoßschießen), liegt das zweite eine
 * Stufe tiefer, damit über jeder Linie 5 mm frei bleiben und die Beschriftungen sich nicht berühren. Fehlt die Spalte `shootout`
 * (@DR-037: die Namenslinie bliebe sonst unter 50 mm), stehen die kleinen Paare unter den Linien fürs Ergebnis, mittig auf ihnen
 * und mit 5 mm Schreibraum über jeder Linie; die Zeile ist dann um diese Stufe höher.
 *
 * Beendete und ausgefallene Spiele mit feststehenden Teams stehen mittig in der Zeile (`finalsDoneRow.ts`, @DR-074).
 */
import { printType } from '../../../design-tokens/print';
import { printFinals, printMatchRow, printMatchTable, printWriteLine } from '../../../design-tokens/print-sheet';
import { buildDoneRow, doneRowHeight, isDoneRow } from './finalsDoneRow';
import {
  cellOf, column, nameLinesIn, refereeLinesIn,
  type RowSource, type RowTexts,
} from './matchRows';
import type { TextMeasure } from './measure';
import { advanceMm, ascent, centeredBaseline, descent, run } from './text';
import type { ColumnModel, MatchRowModel, SideModel, TextRun, WriteLine } from './types';

/** Höhe von Herkunft bzw. Beschriftung unter einer Linie: Abstand, Schrift, Luft zum Zeilenboden. */
const textBelow = (): number => printFinals.textGap + ascent(printFinals.smallPt) + descent(printFinals.smallPt);
const below = (): number => textBelow() + printFinals.bottomPad;
/** Abstand der Linien zweier kleiner Paare: Beschriftung des ersten plus Schreibraum über dem zweiten. */
const pairStep = (): number => textBelow() + printWriteLine.minWriteSpace;

/** Die kleinen Linien stehen unter dem Ergebnis, weil es keine Spalte neben ihm gibt. */
const stackedBelow = (src: RowSource, cols: ColumnModel[]): boolean => src.small.length > 0 && column(cols, 'shootout') === undefined;
/** Zusätzliche Höhe der Zeile für die Paare: unter dem Ergebnis eine Stufe Schreibraum, jedes weitere Paar eine Stufe. */
const extraHeight = (src: RowSource, cols: ColumnModel[]): number =>
  (stackedBelow(src, cols) ? printWriteLine.minWriteSpace : 0) + Math.max(0, src.small.length - 1) * pairStep();

/**
 * Grundlinie des Kennzeichens unter der Schreiblinie, mm; `undefined` ohne Kennzeichen. Von oben nach unten: Ergebnis,
 * „nach Verlängerung“ bzw. Strafstoß-Ergebnis mit Beschriftung (wie `smallOf`, neben oder unter dem Ergebnis), Kennzeichen.
 */
function markDrop(src: RowSource, cols: ColumnModel[]): number | undefined {
  if (src.state.kind !== 'final' || src.markText === undefined) { return undefined; }
  const { penalty, afterOvertime } = src.state;
  const first = stackedBelow(src, cols) ? printWriteLine.minWriteSpace : 0;
  // Tiefste Unterkante über dem Kennzeichen, von der Schreiblinie aus: zuerst die Ziffern (auf der Grundlinie, ohne Unterlänge)
  const bottoms = [-printFinals.baselineRise];
  src.small.forEach((kind, i) => {
    const y = first + i * pairStep();
    if (kind === 'shootout' && penalty) { bottoms.push(y + textBelow()); }
    if (kind === 'overtime' && afterOvertime === true) { bottoms.push(y - printFinals.baselineRise + descent(printFinals.smallPt)); }
  });
  return Math.max(...bottoms) + printMatchTable.stackGap + ascent(printType.mark);
}

/** Zeilenzahl eines Teamnamens in seiner Spalte; 0 bei offenem Platz (Herkunft statt Name). */
function nameCount(name: string, origin: string | undefined, col: ColumnModel | undefined, measure: TextMeasure): number {
  return origin !== undefined || col === undefined ? 0 : nameLinesIn(name, col, measure).length;
}

/** Abstand Oberkante → Schreiblinie, Höhe der Zeile und, mit Kennzeichen, dessen Grundlinie unter der Schreiblinie. */
export function finalsRowMetrics(src: RowSource, cols: ColumnModel[], measure: TextMeasure): { above: number; height: number; mark?: number } {
  const referee = column(cols, 'referee');
  const lines = Math.max(
    nameCount(src.home, src.homeOrigin, column(cols, 'home'), measure),
    nameCount(src.away, src.awayOrigin, column(cols, 'away'), measure),
    referee ? refereeLinesIn(src.referee, referee, measure, printFinals.refInset).length : 0,
    1
  );
  const adv = advanceMm(printType.body, printMatchRow.lineHeight);
  const above = Math.max(printWriteLine.minWriteSpace, printFinals.baselineRise + (lines - 1) * adv + ascent(printType.body) + printFinals.bottomPad);
  const height = above + below() + extraHeight(src, cols);
  if (isDoneRow(src)) { return { above, height: doneRowHeight(src, cols, measure, height) }; }
  const mark = markDrop(src, cols);
  if (mark === undefined) { return { above, height }; }
  return { above, height: Math.max(height, above + mark + descent(printType.mark) + printMatchTable.stackGap), mark };
}

function sideOf(name: string, origin: string | undefined, col: ColumnModel, key: 'home' | 'away', lineY: number, measure: TextMeasure): { side: SideModel; line?: WriteLine } {
  const right = key === 'home';
  if (origin !== undefined) {
    const x1 = right ? col.x + printFinals.nameOuter : col.x + printWriteLine.nameInset;
    const x2 = right ? col.x + col.w - printWriteLine.nameInset : col.x + col.w - printFinals.nameOuter;
    const text = run(origin, x1, lineY + printFinals.textGap + ascent(printFinals.smallPt), printFinals.smallPt, 'normal');
    return { side: { name: [], origin, runs: [text] }, line: { kind: 'name', x1, x2, y: lineY } };
  }
  const lines = nameLinesIn(name, col, measure);
  const adv = advanceMm(printType.body, printMatchRow.lineHeight);
  const x = right ? col.x + col.w - printMatchTable.nameInner : col.x + printMatchTable.nameInner;
  const runs = lines.map((text, i) => run(text, x, lineY - printFinals.baselineRise - (lines.length - 1 - i) * adv, printType.body, 'normal', right ? 'right' : 'left'));
  return { side: { name: lines, runs } };
}

/** Kleine Paare in der Spalte `shootout`: je Art eine Stufe; bei einem beendeten Spiel steht der Wert bzw. der Zusatz statt der Linien. */
function smallOf(src: RowSource, cols: ColumnModel[], lineY: number, texts: RowTexts): { lines: WriteLine[]; runs: TextRun[] } {
  const lines: WriteLine[] = [];
  const runs: TextRun[] = [];
  const stacked = stackedBelow(src, cols);
  const col = stacked ? column(cols, 'result') : column(cols, 'shootout');
  if (!col || src.state.kind === 'skipped') { return { lines, runs }; }
  const done = src.state.kind === 'final' ? src.state : undefined;
  // Neben dem Ergebnis steht das Paar links in der Spalte, 3,75 mm von der Kante (Abstand ≥ 4 mm zu den Linien beidseits); darunter mittig
  const mid = stacked ? col.x + col.w / 2 : col.x + printWriteLine.nameInset + (2 * printWriteLine.small + printWriteLine.smallColon) / 2;
  const first = stacked ? printWriteLine.minWriteSpace : 0;
  const half = printWriteLine.small + printWriteLine.smallColon / 2;
  src.small.forEach((kind, i) => {
    const value = kind === 'overtime' ? undefined : done?.penalty;
    const note = kind === 'overtime' && done?.afterOvertime === true;
    if (done && !value && !note) { return; }
    const y = lineY + first + i * pairStep();
    const label = kind === 'overtime' ? texts.overtime : texts.shootout;
    // Verlängerung: nur der Zusatz, an der Stelle des Wertes – der Stand steht schon als Ergebnis da (@OB-097)
    if (note) {
      const noteY = y - printFinals.baselineRise;
      runs.push(stacked ? run(label, mid, noteY, printFinals.smallPt, 'normal', 'center') : run(label, col.x + col.w, noteY, printFinals.smallPt, 'normal', 'right'));
      return;
    }
    if (value) {
      runs.push(run(`${value.a} : ${value.b}`, mid, y - printFinals.baselineRise, printType.body, 'bold', 'center'));
    } else {
      lines.push({ kind: 'small', x1: mid - half, x2: mid - half + printWriteLine.small, y }, { kind: 'small', x1: mid + half - printWriteLine.small, x2: mid + half, y });
      runs.push(run(':', mid, y - printMatchTable.colonLift, printType.mark, 'bold', 'center'));
    }
    // Die lange Beschriftung endet neben dem Ergebnis rechtsbündig an der Spalte (Abstand zur Herkunft des Gasts), darunter mittig
    const labelY = y + printFinals.textGap + ascent(printFinals.smallPt);
    runs.push(stacked ? run(label, mid, labelY, printFinals.smallPt, 'normal', 'center') : run(label, col.x + col.w, labelY, printFinals.smallPt, 'normal', 'right'));
  });
  return { lines, runs };
}

/** Baut eine Zeile der Finalrunde an `top`; die Höhe kommt aus `finalsRowMetrics`. */
export function buildFinalsRow(
  src: RowSource, cols: ColumnModel[], top: number, zebra: boolean, texts: RowTexts, measure: TextMeasure, bounds: { left: number; width: number }
): MatchRowModel {
  const { above, height, mark } = finalsRowMetrics(src, cols, measure);
  if (isDoneRow(src)) { return buildDoneRow(src, cols, top, height, zebra, texts, measure, bounds); }
  const lineY = top + above;
  const base = lineY - printFinals.baselineRise;
  const get = (key: ColumnModel['key']): ColumnModel => column(cols, key) ?? { key, x: 0, w: 0 };
  const nr = get('nr');
  const time = get('time');
  const home = sideOf(src.home, src.homeOrigin, get('home'), 'home', lineY, measure);
  const away = sideOf(src.away, src.awayOrigin, get('away'), 'away', lineY, measure);
  const { cell, lines } = cellOf(src, cols, texts, {
    lineY,
    centerY: base - capHalf(),
    markY: lineY + (mark ?? 0),
  });
  const small = smallOf(src, cols, lineY, texts);
  const refCol = column(cols, 'referee');
  const refLines = refCol ? refereeLinesIn(src.referee, refCol, measure, printFinals.refInset) : [];
  const refAdv = advanceMm(printMatchTable.refPt, printMatchRow.lineHeight);
  const referee = refCol && refLines.length > 0
    ? refLines.map((text, i) => run(text, refCol.x + printFinals.refInset, base - (refLines.length - 1 - i) * refAdv, printMatchTable.refPt, 'normal'))
    : undefined;
  const fieldCol = column(cols, 'field');
  const model: MatchRowModel = {
    matchId: src.matchId,
    number: src.number,
    box: { x: bounds.left, y: top, w: bounds.width, h: height },
    zebra,
    nr: run(String(src.number), nr.x + nr.w / 2, base, printType.nr, 'normal', 'center'),
    time: run(src.time, time.x + printFinals.timeInset, base, printType.time, 'bold', 'left'),
    home: home.side,
    cell: { ...cell, runs: [...cell.runs, ...small.runs] },
    away: away.side,
    lines: [...(home.line ? [home.line] : []), ...lines, ...small.lines, ...(away.line ? [away.line] : [])],
  };
  if (referee) { model.referee = referee; }
  if (fieldCol && src.field !== undefined) {
    model.field = run(src.field, fieldCol.x + fieldCol.w / 2, base, printType.nr, 'normal', 'center');
  }
  return model;
}

/** Halbe Versalhöhe der Ergebnisziffern: so weit liegt ihre Mitte über der Grundlinie. */
function capHalf(): number {
  return centeredBaseline(0, printType.result);
}
