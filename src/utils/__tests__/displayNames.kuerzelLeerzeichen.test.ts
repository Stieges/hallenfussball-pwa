/** @W1-048 / @W1-047, Befund C-GRUPPENKUERZEL-RESTE-PR823 (V2): Leerzeichen am Rand eines eingetragenen Kürzels zählen nicht. */
import { describe, expect, it } from 'vitest';
import { getGroupShortCode } from '../displayNames';

const codes = (groups: { id: string; customName?: string; shortCode?: string }[]) => groups.map((g) => getGroupShortCode(g.id, { groups }));

describe('@W1-047 eingetragenes Kürzel mit Leerzeichen', () => {
  it('„NO “ neben „Gruppe Nord“ ergibt zwei verschiedene sichtbare Kürzel', () => {
    const result = codes([{ id: 'A', customName: 'Gruppe Nord' }, { id: 'B', shortCode: 'NO ' }]);
    expect(result).toEqual(['A', 'NO']);
  });

  it('ein Kürzel nur aus Leerzeichen zählt nicht: es gilt das Kürzel aus dem Namen bzw. der Buchstabe', () => {
    expect(codes([{ id: 'A', customName: 'Gruppe Nord', shortCode: '  ' }, { id: 'B', shortCode: ' ' }])).toEqual(['NO', 'B']);
  });

  it('Gegenbeispiel: ein eingetragenes Kürzel ohne Leerzeichen bleibt, wie es ist (@W1-035)', () => {
    expect(codes([{ id: 'A', customName: 'Gruppe Nord', shortCode: 'Nd' }, { id: 'B' }])).toEqual(['Nd', 'B']);
  });
});
