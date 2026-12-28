/**
 * Finalrunde (@DR-006, @DR-015, @DR-019, @DR-037): K.-o.-Zeilen („K.-o.: bei Gleichstand …“) über der Tabelle, darunter Spaltenkopf und
 * je Runde eine Zeile mit dem Rundennamen (Akzentlinie darüber, außer vor der ersten Runde) und ihre Spiele. Rein, fertig vermessen.
 * Die Zebra-Zeilen zählen über alle Runden durch. Passt die Finalrunde nicht auf eine Seite, bricht sie zwischen zwei Runden um und
 * der Spaltenkopf wiederholt sich.
 */
import { printFinals, printMatchTable, printRule, printZebra } from '../../../design-tokens/print-sheet';
import type { StatefulMatch } from '../tournamentState';
import { finalRounds, roundTitle, smallKindsFor } from './finalRounds';
import { refereeWidthOf, type ModelEnv } from './env';
import { buildFinalsRow, finalsRowMetrics } from './finalsRows';
import { buildHead, layoutColumns, smallBeside } from './matchRows';
import { koBlock, sourceOf } from './finalsSource';
import type { Placeable, Splittable } from './sectionFlow';
import { centeredBaseline, run } from './text';
import { formatTime } from '../../../core/generators/scheduleHelpers';
import type { Block, ColumnKey, FinalsBlock, FinalsRoundModel, TextRun } from './types';

/** Je Spiel, vor dem eine Pause steht (@W4-010), ihr Text: das erste in Druckreihenfolge mit diesem Anstoß, davor ein früheres. */
function restPauseTexts(env: ModelEnv, inOrder: readonly StatefulMatch[]): Map<string, string> {
  const { input, t } = env.source;
  const texts = new Map<string, string>();
  for (const pause of input.schedule.restPauses ?? []) {
    const kickoff = pause.to.getTime();
    const first = inOrder.find(match => match.startTime.getTime() === kickoff);
    if (first && inOrder.some(match => match.startTime.getTime() < kickoff)) {
      texts.set(first.id, t.restPause(formatTime(pause.from), formatTime(pause.to)));
    }
  }
  return texts;
}

/** Finalrunde als Teile; `undefined`, wenn es keine Finalspiele gibt. */
export function finalsParts(env: ModelEnv): Splittable | undefined {
  const { source, measure } = env;
  const { input, t, geo } = source;
  const finals = input.schedule.phases.filter(p => p.name !== 'groupStage').flatMap(p => p.matches) as StatefulMatch[];
  if (finals.length === 0) { return undefined; }
  const roundsOfFinals = finalRounds(finals);
  const pauseTexts = restPauseTexts(env, roundsOfFinals.flatMap(round => round.matches));
  const rounds = roundsOfFinals.map(round => ({
    key: round.key,
    pauses: round.matches.map(match => pauseTexts.get(match.id)),
    sources: round.matches.map(match => sourceOf(env, match, smallKindsFor(round.key, env.rules.finalsConfig))),
  }));
  const all = rounds.flatMap(round => round.sources);
  const refereeWidth = refereeWidthOf(all.map(src => src.referee), t.referee, measure, printFinals.refInset);
  const flags = {
    finals: true,
    field: input.schedule.numberOfFields > 1,
    group: false,
    referee: all.some(src => src.referee !== ''),
    smallPairs: 1,
    ...(refereeWidth === undefined ? {} : { refereeWidth }),
  };
  // Reicht der Platz neben dem Ergebnis nicht für eine Namenslinie von 50 mm (Spalte „SR“ oder „Feld“), stehen die kleinen Linien darunter (@DR-037)
  const cols = layoutColumns(geo.left, geo.contentWidth, { ...flags, smallBelow: !smallBeside(geo.contentWidth, flags) });
  const labels: Partial<Record<ColumnKey, string>> = { nr: t.nr, time: t.timeHeader, field: t.field, home: t.home, result: t.result, away: t.away, referee: t.referee };
  // Eine Pausenzeile ist so hoch wie eine Rundenzeile; sie gehört zur Runde und bleibt so beim folgenden Spiel
  const heights = rounds.map(round => printFinals.roundHeight * (1 + round.pauses.filter(Boolean).length)
    + round.sources.reduce((sum, src) => sum + finalsRowMetrics(src, cols, measure).height, 0));
  const koHeight = koBlock(env, 0).height;
  const koTotal = koHeight > 0 ? koHeight + printFinals.koGap : 0;
  const headH = printMatchTable.headHeight;
  const upper = (text: string): string => text.toLocaleUpperCase(input.locale);
  const phasePause = input.schedule.phasePause;
  // @W4-026: die Pause vor der Finalrunde, nur im ersten Teil, über dem Spaltenkopf
  const aboveH = phasePause ? printFinals.roundHeight : 0;

  const chunk = (from: number, to: number, withKo: boolean): Placeable => ({
    height: (withKo ? koTotal : 0) + (from === 0 ? aboveH : 0) + headH + heights.slice(from, to).reduce((sum, h) => sum + h, 0),
    build: (top): Block[] => {
      const blocks: Block[] = [];
      let y = top;
      if (withKo && koHeight > 0) {
        blocks.push(koBlock(env, y).block);
        y += koTotal;
      }
      const blockTop = y;
      let pauseAbove: TextRun[] | undefined;
      if (from === 0 && phasePause) {
        const line = centeredBaseline(y + aboveH / 2, printMatchTable.headPt);
        const text = t.restPause(formatTime(phasePause.from), formatTime(phasePause.to));
        pauseAbove = [run(text, geo.left + geo.contentWidth / 2, line, printMatchTable.headPt, 'normal', 'center')];
        y += aboveH;
      }
      const head = buildHead(cols, y, labels);
      let cursor = y + headH;
      const pauseRun = (text: string): TextRun[] => {
        const line = centeredBaseline(cursor + printFinals.roundHeight / 2, printMatchTable.headPt);
        cursor += printFinals.roundHeight;
        return [run(text, geo.left + geo.contentWidth / 2, line, printMatchTable.headPt, 'normal', 'center')];
      };
      const models: FinalsRoundModel[] = rounds.slice(from, to).map((round, index) => {
        const pauseBefore = round.pauses[0] === undefined ? undefined : pauseRun(round.pauses[0]);
        const rowPauses: Record<number, TextRun[]> = {};
        const roundTop = cursor;
        const base = centeredBaseline(roundTop + printFinals.roundHeight / 2 + printRule.round, printMatchTable.headPt);
        const title = [run(upper(roundTitle(round.key, t)), geo.left + printMatchTable.nameInner, base, printMatchTable.headPt, 'bold')];
        cursor += printFinals.roundHeight;
        const before = rounds.slice(0, from + index).reduce((sum, r) => sum + r.sources.length, 0);
        const rows = round.sources.map((src, i) => {
          const pause = round.pauses[i];
          if (i > 0 && pause !== undefined) { rowPauses[i] = pauseRun(pause); }
          const row = buildFinalsRow(src, cols, cursor, (before + i) % 2 === (printZebra.firstRowTinted ? 0 : 1), env.rowTexts, measure, { left: geo.left, width: geo.contentWidth });
          cursor += row.box.h;
          return row;
        });
        const model: FinalsRoundModel = { title, rows, ...(pauseBefore ? { pauseBefore } : {}), ...(Object.keys(rowPauses).length > 0 ? { rowPauses } : {}) };
        if (from + index > 0) { model.rule = { kind: 'round', x1: geo.left, x2: geo.left + geo.contentWidth, y: roundTop + printRule.round / 2 }; }
        return model;
      });
      const block: FinalsBlock = { kind: 'finals', top: blockTop, height: cursor - blockTop, head, rounds: models, ...(pauseAbove ? { pauseAbove } : {}) };
      return [...blocks, block];
    },
  });

  return {
    height: chunk(0, rounds.length, true).height,
    chunks: capacity => {
      const parts: Placeable[] = [];
      let from = 0;
      let used = koTotal + aboveH + headH;
      rounds.forEach((_, i) => {
        if (i > from && used + heights[i] > capacity) {
          parts.push(chunk(from, i, from === 0));
          from = i;
          used = headH;
        }
        used += heights[i];
      });
      parts.push(chunk(from, rounds.length, from === 0));
      return parts;
    },
  };
}

