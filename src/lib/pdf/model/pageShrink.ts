/**
 * Ausgleich, wenn die Gruppenspiele allein wegen der Kennzeichen nicht mehr auf Seite 1 passen (@DR-001). Rein. Beendete
 * Zeilen ohne Kennzeichen haben keine Schreiblinie und geben gleichmäßig Höhe ab, höchstens bis die Ziffern oben und unten noch
 * `edgeAir` haben; offene Zeilen (@DR-034, @DR-037) und die Schrift bleiben, wie sie sind.
 */
import { printType } from '../../../design-tokens/print';
import { printMatchTable } from '../../../design-tokens/print-sheet';
import { ruleRoom } from './groupDoneRow';
import { contentReach, naturalHeight, type RowSource } from './matchRows';
import type { TextMeasure } from './measure';
import type { ColumnModel } from './types';
import { centeredBaseline, descent } from './text';

/** Kleinste Höhe einer Zeile, die abgeben darf; `undefined` für offene Zeilen und Zeilen mit Kennzeichen. */
function shrunkHeight(src: RowSource, cols: ColumnModel[], measure: TextMeasure, hourRule: boolean): number | undefined {
  const done = src.state.kind === 'skipped' || (src.state.kind === 'final' && src.markText === undefined);
  if (!done) { return undefined; }
  // „ausgefallen“ hat Unterlängen, Ziffern haben keine
  const ink = 2 * centeredBaseline(0, printType.result) + (src.state.kind === 'skipped' ? descent(printType.result) : 0);
  const reach = contentReach(src, cols, measure);
  return ruleRoom(hourRule) + Math.max(ink + 2 * printMatchTable.edgeAir, reach.up + reach.down);
}

/**
 * Höhen, mit denen alle Zeilen in `capacity` passen, oder `undefined`: wenn es auch ohne Kennzeichen nicht passte oder die
 * beendeten Zeilen nicht genug abgeben können. `pad` wie bei `heights`.
 */
export function shrinkForMarks(
  sources: RowSource[], heights: number[], capacity: number, cols: ColumnModel[], pad: number, measure: TextMeasure,
  hourStart: (index: number) => boolean,
): number[] | undefined {
  const total = (values: number[]): number => values.reduce((a, b) => a + b, 0);
  const unmarked = sources.map((src, i) => naturalHeight({ ...src, markText: undefined }, cols, pad, measure, hourStart(i)));
  if (total(unmarked) > capacity) { return undefined; }
  const room = sources.map((src, i) => Math.max(0, heights[i] - (shrunkHeight(src, cols, measure, hourStart(i)) ?? heights[i])));
  // Etwas mehr als der Überstand, damit die Summe trotz Rundung sicher passt
  let excess = total(heights) - capacity + 0.001;
  if (total(room) < excess) { return undefined; }
  const result = [...heights];
  // Kleinster Spielraum zuerst: was eine Zeile nicht geben kann, verteilt sich auf die übrigen
  const givers = room.map((r, i) => ({ r, i })).filter(g => g.r > 0).sort((a, b) => a.r - b.r);
  givers.forEach(({ r, i }, position) => {
    const take = Math.min(r, excess / (givers.length - position));
    result[i] -= take;
    excess -= take;
  });
  return result;
}
