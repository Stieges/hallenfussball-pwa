/**
 * @DR-001: Ausgleich auf voller Seite (`pageShrink.ts`). Beendete Zeilen ohne Kennzeichen geben Höhe ab, aber nie so viel,
 * dass Namen oder „ausgefallen“ über die Zeile ragen, und nur, wenn die Seite ohne Kennzeichen gereicht hätte.
 */
import { describe, expect, it } from 'vitest';
import { printType } from '../../../../design-tokens/print';
import { printMatchTable, printRowPad } from '../../../../design-tokens/print-sheet';
import { FAKE_MEASURE } from '../../__tests__/fixtures/fakeMeasure';
import { contentReach, layoutColumns, naturalHeight, type RowSource } from '../matchRows';
import { shrinkForMarks } from '../pageShrink';
import { centeredBaseline, descent } from '../text';

const cols = layoutColumns(15, 180, { field: false, group: false, referee: false, smallPairs: 0 });
const PAD = printRowPad.tight;
const noHour = () => false;

function source(partial: Partial<RowSource> = {}): RowSource {
  const state = { kind: 'final', scoreA: 2, scoreB: 1 } as RowSource['state'];
  return { matchId: 'm', number: 1, time: '10:00', hour: 10, home: 'FC Nord', away: 'SV Süd', state, referee: '', small: [], ...partial };
}
const marked = source({ markText: 'korrigiert 12:00' });
const heightsOf = (sources: RowSource[]): number[] => sources.map(src => naturalHeight(src, cols, PAD, FAKE_MEASURE));
const total = (values: number[]): number => values.reduce((a, b) => a + b, 0);
const shrink = (sources: RowSource[], capacity: number): number[] | undefined =>
  shrinkForMarks(sources, heightsOf(sources), capacity, cols, PAD, FAKE_MEASURE, noHour);

describe('@DR-001 Ausgleich auf voller Seite', () => {
  it('@DR-001 eine Zeile mit mehrzeiligem Namen gibt nicht mehr ab, als die Namen Platz lassen', () => {
    const long = source({ home: 'SG Grabenstätt Chieming Übersee Feldwies Traunwalchen Erlstätt' });
    const sources = [long, source(), source(), marked, marked, marked, marked];
    const before = heightsOf(sources);
    const result = shrink(sources, total(before) - 3.6)!;

    const reach = contentReach(long, cols, FAKE_MEASURE);
    expect(reach.up + reach.down).toBeGreaterThan(before[1]);
    expect(result[0]).toBeGreaterThanOrEqual(reach.up + reach.down - 0.001);
    expect(total(result)).toBeLessThanOrEqual(total(before) - 3.6);
  });

  it('@DR-001 „ausgefallen“ behält für seine Unterlängen mehr Höhe als Ziffern', () => {
    const skipped = source({ state: { kind: 'skipped' } });
    const sources = [skipped, source(), source(), marked, marked, marked, marked];
    const before = heightsOf(sources);
    const result = shrink(sources, total(before) - 4.6)!;

    const ink = 2 * centeredBaseline(0, printType.result) + descent(printType.result);
    expect(result[0]).toBeGreaterThanOrEqual(ink + 2 * printMatchTable.edgeAir - 0.001);
    expect(result[1]).toBeLessThan(result[0]);
    expect(total(result)).toBeLessThanOrEqual(total(before) - 4.6);
  });

  it('@DR-001 passt die Seite auch ohne Kennzeichen nicht, gibt keine Zeile Höhe ab', () => {
    const sources = [...Array.from({ length: 10 }, () => source()), marked];
    const unmarked = heightsOf(sources.map(src => ({ ...src, markText: undefined })));

    expect(shrink(sources, total(unmarked) - 1)).toBeUndefined();
    expect(shrink(sources, total(unmarked))).toBeDefined();
  });
});
