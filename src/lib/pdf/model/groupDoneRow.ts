/**
 * Lage des Inhalts beendeter und ausgefallener Gruppenspiele (@DR-074, @DR-001). Rein. Ohne Schreiblinien steht der Inhalt
 * nicht am Zeilenboden, sondern mittig; offene Spiele bleiben an der Schreiblinie (`contentMid`).
 */
import { printType } from '../../../design-tokens/print';
import { printHourRule, printMatchTable } from '../../../design-tokens/print-sheet';
import type { ContentReach, RowSource } from './matchRows';
import { ascent, centeredBaseline, descent, inkBottom, inkTop } from './text';

/** Platz des Stundentrenners am Kopf der Zeile, mm. */
export const ruleRoom = (hourRule: boolean): number => (hourRule ? printHourRule.inset + printHourRule.stroke : 0);

/**
 * Mindesthöhe einer Zeile mit Kennzeichen, `undefined` ohne: Stundentrenner, Ziffern (mit Name und Zeit auf ihrer Mitte) und
 * darunter das Kennzeichen mit seiner ganzen Schrifthöhe, oben und unten `edgeAir`. Unabhängig vom Polster der Stufe „eng“.
 */
export function markedHeight(src: RowSource, reach: ContentReach, hourRule: boolean): number | undefined {
  if (src.state.kind !== 'final' || src.markText === undefined) { return undefined; }
  const digits = centeredBaseline(0, printType.result);
  const down = digits + printMatchTable.stackGap + ascent(printType.mark) + descent(printType.mark);
  return ruleRoom(hourRule) + Math.max(digits, reach.up) + Math.max(down, reach.down) + 2 * printMatchTable.edgeAir;
}

/**
 * Mitte der Ziffern und Grundlinie eines Kennzeichens (`markY`); `undefined` für offene Spiele. Mit Kennzeichen steht über den
 * Ziffern so viel Luft wie unter seiner Grundlinie (die Unterlängen sind vereinzelt und wirken nicht als Kante), mindestens
 * aber bleibt unter der Tinte `edgeAir`. `under`: Unterlänge des Worts „ausgefallen“, sie zählt zum Block.
 */
export function doneContent(src: RowSource, reach: ContentReach, top: number, height: number, hourRule: boolean, under = 0): { mid: number; markY: number } | undefined {
  if (src.state.kind !== 'final' && src.state.kind !== 'skipped') { return undefined; }
  const rule = ruleRoom(hourRule);
  if (src.state.kind === 'final' && src.markText !== undefined) {
    const digits = centeredBaseline(0, printType.result);
    const up = Math.max(digits, reach.up);
    const drop = digits + printMatchTable.secondGap + inkTop(src.markText, printType.mark);
    const bottom = Math.max(printMatchTable.edgeAir + inkBottom(src.markText, printType.mark), (height - rule - up - drop) / 2);
    const mid = top + height - bottom - drop;
    return { mid, markY: mid + drop };
  }
  // Mehrzeilige Namen reichen weiter nach unten als die Ziffern: dann rückt die Mitte so weit hoch, dass sie passen
  const mid = Math.min(top + rule + (height - rule - under) / 2, top + height - reach.down);
  return { mid, markY: mid };
}
